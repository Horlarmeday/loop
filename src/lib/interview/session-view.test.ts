import { describe, expect, it } from 'vitest';
import { toRoomView, toTurnView } from './session-view';
import type { SessionConfig } from '@/lib/session/types';

const config: SessionConfig = {
  topic: 'system-design',
  style: 'startup',
  length: 'quick',
  difficulty: 3,
  practice: false,
  probeBudget: 1,
  turnCap: 8,
  baseline: false,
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

describe('toTurnView', () => {
  const result = {
    state: { phase: 'PROBING' },
    isCompleted: false,
    interviewerMessage: { content: 'What breaks first?' },
    // Everything the turn response used to carry, and must not any more.
    session: { tokensIn: 130, tokensOut: 40, costUsd: 0.000045 },
    userMessage: { id: 'm2', content: 'Write-through.' },
  };

  it('carries neither the phase nor the running spend into the room', () => {
    const serialised = JSON.stringify(toTurnView(result));

    // `phase` is the value isFollowUp exists to reduce to a boolean; tokens and
    // cost are a spend readout with no place in the room ([[adr-0005]]).
    for (const forbidden of [
      'phase',
      'PROBING',
      'tokensIn',
      'tokensOut',
      'costUsd',
      'conceptId',
    ]) {
      expect(serialised).not.toContain(forbidden);
    }
  });

  it('marks a probe as a follow-up and a fresh question as not', () => {
    expect(toTurnView(result).prompt).toEqual({
      content: 'What breaks first?',
      isFollowUp: true,
    });

    expect(
      toTurnView({ ...result, state: { phase: 'ASKING' } }).prompt?.isFollowUp,
    ).toBe(false);
  });

  it('has no prompt when the interview ended on this turn', () => {
    const ended = toTurnView({
      ...result,
      isCompleted: true,
      interviewerMessage: null,
    });

    expect(ended.prompt).toBeNull();
    expect(ended.isCompleted).toBe(true);
  });
});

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
      isFollowUp: false,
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

  describe('follow-up marking', () => {
    const state = {
      phase: 'PROBING',
      config,
      currentQuestion: {
        id: 'seed-sys-cache-inv',
        topicId: 'system-design',
        conceptId: 'cache-invalidation',
        prompt: 'Design cache invalidation.',
        focalPoints: [],
      },
      questionIndex: 0,
      probesCount: 1,
      turnCount: 3,
      askedQuestionIds: ['seed-sys-cache-inv'],
      isCompleted: false,
    };

    it('marks a probe as a follow-up, so the marker survives a reload', () => {
      expect(toRoomView({ ...session, state }).prompt?.isFollowUp).toBe(true);
    });

    it('does not mark a fresh question as a follow-up', () => {
      expect(
        toRoomView({ ...session, state: { ...state, phase: 'ASKING' } }).prompt
          ?.isFollowUp,
      ).toBe(false);
    });

    it('falls back to not-a-follow-up when state is absent or corrupt', () => {
      expect(
        toRoomView({ ...session, state: undefined }).prompt?.isFollowUp,
      ).toBe(false);
      expect(
        toRoomView({ ...session, state: { phase: 'NONSENSE' } }).prompt
          ?.isFollowUp,
      ).toBe(false);
    });

    it('reads the phase without letting the counts behind it escape', () => {
      // The projection now receives the object carrying probesCount and
      // turnCount. A boolean may come out of it; the numbers may not.
      const serialised = JSON.stringify(toRoomView({ ...session, state }));

      expect(serialised).toContain('isFollowUp');
      for (const forbidden of [
        'probesCount',
        'turnCount',
        'questionIndex',
        'turnCap',
        'probeBudget',
        'difficulty',
        'askedQuestionIds',
      ]) {
        expect(serialised).not.toContain(forbidden);
      }
    });
  });

  it('reads a completed session as complete and a dead one as failed', () => {
    expect(toRoomView({ ...session, status: 'COMPLETED' }).status).toBe(
      'COMPLETED',
    );
    // Never EXPIRED for FAILED: folding FAILED into it told the user their interview timed out
    expect(toRoomView({ ...session, status: 'FAILED' }).status).toBe('FAILED');
    // ABANDONED maps to EXPIRED: timeout/abandonment mechanism is now real
    expect(toRoomView({ ...session, status: 'ABANDONED' }).status).toBe('EXPIRED');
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
