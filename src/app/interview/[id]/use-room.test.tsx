import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { toFailure, useRoom } from './use-room';
import type { RoomView } from '@/lib/interview/session-view';

const view: RoomView = {
  sessionId: 'session-1',
  status: 'ACTIVE',
  practice: false,
  context: { topic: 'system-design', style: 'startup', length: 'quick' },
  prompt: {
    id: 'm1',
    content: 'Design cache invalidation.',
    isFollowUp: false,
  },
  transcript: [
    { id: 'm1', role: 'INTERVIEWER', content: 'Design cache invalidation.' },
  ],
};

describe('useRoom', () => {
  it('opens closed: the transcript is never restored on load', () => {
    const { result } = renderHook(() => useRoom(view));
    expect(result.current.state.transcriptOpen).toBe(false);
  });

  it('moves between idle and answering as the draft fills and empties', () => {
    const { result } = renderHook(() => useRoom(view));
    expect(result.current.state.phase).toBe('idle');

    act(() => result.current.setDraft('Write-through caching.'));
    expect(result.current.state.phase).toBe('answering');

    act(() => result.current.setDraft(''));
    expect(result.current.state.phase).toBe('idle');
  });

  it('keeps practice orthogonal to phase, so it survives typing and waiting', () => {
    const { result } = renderHook(() => useRoom({ ...view, practice: true }));

    act(() => result.current.setDraft('An answer.'));
    expect(result.current.state.practice).toBe(true);
    expect(result.current.state.phase).toBe('answering');

    act(() => result.current.beginTurn());
    expect(result.current.state.practice).toBe(true);
    expect(result.current.state.phase).toBe('waiting');
  });

  it('preserves the typed answer through every failure', () => {
    const draft = 'Write-through with a short TTL.';

    for (const status of [503, 429, 502]) {
      const { result } = renderHook(() => useRoom(view));

      act(() => result.current.setDraft(draft));
      act(() => result.current.beginTurn());
      act(() => result.current.failTurn(toFailure(status)!));

      // Losing it is the failure that makes the user close the tab.
      expect(result.current.state.draft).toBe(draft);
      expect(result.current.state.failure?.kind).toBe(toFailure(status)!.kind);
      // A banner over a live room, not a replacement screen: the prompt stays.
      expect(result.current.state.prompt?.content).toBe(
        'Design cache invalidation.',
      );
      expect(result.current.state.phase).toBe('answering');
    }
  });

  it('offers retry on a transient failure but not on an exhausted quota', () => {
    expect(toFailure(503)?.retryable).toBe(true);
    expect(toFailure(502)?.retryable).toBe(true);
    expect(toFailure(429)?.retryable).toBe(false);
    expect(toFailure(200)).toBeNull();
  });

  it('clears the failure when the turn is retried', () => {
    const { result } = renderHook(() => useRoom(view));

    act(() => result.current.setDraft('An answer.'));
    act(() => result.current.failTurn(toFailure(503)!));
    expect(result.current.state.failure).not.toBeNull();

    act(() => result.current.beginTurn());
    expect(result.current.state.failure).toBeNull();
  });

  it('replaces the prompt on a completed turn and clears the draft', () => {
    const { result } = renderHook(() => useRoom(view));

    act(() => result.current.setDraft('Write-through.'));
    act(() => result.current.beginTurn());
    act(() =>
      result.current.completeTurn({
        prompt: { content: 'What breaks first?', isFollowUp: true },
        isCompleted: false,
      }),
    );

    expect(result.current.state.prompt).toEqual({
      content: 'What breaks first?',
      isFollowUp: true,
    });
    expect(result.current.state.draft).toBe('');
    expect(result.current.state.phase).toBe('idle');
  });

  it('records both turns in the transcript even while it stays closed', () => {
    const { result } = renderHook(() => useRoom(view));

    act(() => result.current.setDraft('Write-through.'));
    act(() => result.current.beginTurn());
    act(() =>
      result.current.completeTurn({
        prompt: { content: 'What breaks first?', isFollowUp: true },
        isCompleted: false,
      }),
    );

    expect(result.current.state.transcript.map((t) => t.role)).toEqual([
      'INTERVIEWER',
      'YOU',
      'INTERVIEWER',
    ]);
    expect(result.current.state.transcriptOpen).toBe(false);
  });

  it('completes when the turn ends the interview, emptying the composer', () => {
    const { result } = renderHook(() => useRoom(view));

    act(() => result.current.setDraft('Final answer.'));
    act(() => result.current.beginTurn());
    act(() => result.current.completeTurn({ prompt: null, isCompleted: true }));

    expect(result.current.state.phase).toBe('complete');
    // The answer is already in the transcript; leaving it in the draft would
    // show it still typed in on the terminal screen, as though unsent.
    expect(result.current.state.draft).toBe('');
    expect(result.current.state.transcript.at(-1)).toMatchObject({
      role: 'YOU',
      content: 'Final answer.',
    });
  });

  it('keeps the finished question on screen, so terminal state keys off phase', () => {
    const { result } = renderHook(() => useRoom(view));

    act(() => result.current.setDraft('Final answer.'));
    act(() => result.current.completeTurn({ prompt: null, isCompleted: true }));

    // prompt stays non-null once complete: `prompt === null` is not the signal.
    expect(result.current.state.prompt?.content).toBe(
      'Design cache invalidation.',
    );
    expect(result.current.state.phase).toBe('complete');
  });

  it('completes on ending the session, dismissing the dialog', () => {
    const { result } = renderHook(() => useRoom(view));

    act(() => result.current.setEndDialogOpen(true));
    expect(result.current.state.endDialogOpen).toBe(true);

    act(() => result.current.endSession());
    expect(result.current.state.phase).toBe('complete');
    expect(result.current.state.endDialogOpen).toBe(false);
  });

  it('opens a finished session as complete and a dead one as expired', () => {
    const done = renderHook(() => useRoom({ ...view, status: 'COMPLETED' }));
    expect(done.result.current.state.phase).toBe('complete');

    const dead = renderHook(() => useRoom({ ...view, status: 'EXPIRED' }));
    expect(dead.result.current.state.phase).toBe('expired');
  });
});
