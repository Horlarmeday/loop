import { describe, expect, it } from 'vitest';
import { toRoomView } from './session-view';
import type { SessionConfig } from '@/lib/session/types';

const config: SessionConfig = {
  topic: 'system-design',
  style: 'startup',
  length: 'quick',
  difficulty: 3,
  practice: false,
  probeBudget: 1,
  turnCap: 8,
};

const session = {
  id: 'session-1',
  status: 'ACTIVE',
  practice: false,
  endedAt: null,
  config,
  messages: [
    { id: 'm1', role: 'ASSISTANT', content: 'Design cache invalidation.' },
    { id: 'm2', role: 'USER', content: 'Write-through.' },
    { id: 'm3', role: 'ASSISTANT', content: 'What breaks first?' },
  ],
};

describe('toRoomView', () => {
  it('never carries a counter the room must not infer', () => {
    const serialised = JSON.stringify(toRoomView(session));

    // Reaches the browser either as route JSON or inside the RSC payload.
    for (const forbidden of [
      'turnCap',
      'probeBudget',
      'turnCount',
      'probesCount',
      'questionIndex',
      'difficulty',
    ]) {
      expect(serialised).not.toContain(forbidden);
    }
  });

  it('returns what the user chose, as context', () => {
    const view = toRoomView(session);
    expect(view.context).toEqual({
      topic: 'system-design',
      style: 'startup',
      length: 'quick',
    });
  });

  it('treats the latest interviewer utterance as the live prompt', () => {
    expect(toRoomView(session).prompt).toEqual({
      id: 'm3',
      content: 'What breaks first?',
    });
  });

  it('labels turns by speaker rather than by storage role', () => {
    expect(toRoomView(session).transcript).toEqual([
      { id: 'm1', role: 'INTERVIEWER', content: 'Design cache invalidation.' },
      { id: 'm2', role: 'YOU', content: 'Write-through.' },
      { id: 'm3', role: 'INTERVIEWER', content: 'What breaks first?' },
    ]);
  });

  it('drops SYSTEM messages, which are not part of the conversation', () => {
    const view = toRoomView({
      ...session,
      messages: [
        { id: 's1', role: 'SYSTEM', content: 'You are an interviewer.' },
        ...session.messages,
      ],
    });

    expect(view.transcript).toHaveLength(3);
    expect(JSON.stringify(view)).not.toContain('You are an interviewer');
  });

  it('has no prompt before the interviewer has spoken', () => {
    expect(toRoomView({ ...session, messages: [] }).prompt).toBeNull();
  });

  it('reads a completed session as complete and a dead one as expired', () => {
    expect(toRoomView({ ...session, status: 'COMPLETED' }).status).toBe(
      'COMPLETED',
    );
    expect(toRoomView({ ...session, status: 'FAILED' }).status).toBe('EXPIRED');
  });

  it('carries the practice flag through, since the room marks it while it runs', () => {
    const practice = toRoomView({
      ...session,
      practice: true,
      config: { ...config, practice: true, difficulty: 2 },
    });

    expect(practice.practice).toBe(true);
    expect(JSON.stringify(practice)).not.toContain('difficulty');
  });
});
