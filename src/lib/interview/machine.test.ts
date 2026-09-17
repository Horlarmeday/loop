import { describe, expect, it } from 'vitest';
import type { SessionConfig } from '@/lib/session/types';
import {
  initInterviewState,
  next,
  parseInterviewState,
  rehydrateInterviewState,
  shouldProbe,
  StateMachineError,
} from './machine';
import type { SeedQuestion } from './questions';

const mockConfig: SessionConfig = {
  topic: 'system-design',
  style: 'startup',
  length: 'quick',
  difficulty: 3,
  systemDifficulty: 3,
  practice: false,
  baseline: false,
  probeBudget: 2,
  turnCap: 6,
};

const q1: SeedQuestion = {
  id: 'seed-sys-cache-inv',
  topicId: 'system-design',
  conceptId: 'cache-invalidation',
  prompt: 'Design cache invalidation across regions.',
  focalPoints: ['Tradeoffs', 'Stampedes'],
};

const q2: SeedQuestion = {
  id: 'seed-sys-scaling-reads',
  topicId: 'system-design',
  conceptId: 'scaling-reads',
  prompt: 'Scale database reads under replica lag.',
  focalPoints: ['Replica topologies', 'Session consistency'],
};

describe('Interview State Machine (Pure Reducer)', () => {
  describe('initInterviewState', () => {
    it('initializes state in ASKING phase with question 1 as first turn', () => {
      const state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      expect(state.phase).toBe('ASKING');
      expect(state.currentQuestion).toEqual(q1);
      expect(state.questionIndex).toBe(0);
      expect(state.probesCount).toBe(0);
      expect(state.turnCount).toBe(1);
      expect(state.askedQuestionIds).toEqual([q1.id]);
      expect(state.isCompleted).toBe(false);
      expect(state.completionReason).toBeUndefined();
    });
  });

  describe('Core Transitions (ASKING -> ANSWERED -> PROBING* -> SCORING)', () => {
    it('transitions from ASKING to ANSWERED when candidate submits an answer', () => {
      const initial = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      const state = next(initial, {
        type: 'CANDIDATE_ANSWER',
        content: 'I would use write-through caching with Redis.',
      });

      expect(state.phase).toBe('ANSWERED');
      expect(state.turnCount).toBe(2);
      expect(state.probesCount).toBe(0);
      expect(state.isCompleted).toBe(false);
    });

    it('transitions from ANSWERED to PROBING when interviewer probes', () => {
      let state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'I would use write-through caching with Redis.',
      });

      expect(shouldProbe(state)).toBe(true);

      state = next(state, {
        type: 'INTERVIEWER_PROBE',
        content: 'What happens during a cache stampede if the key expires?',
      });

      expect(state.phase).toBe('PROBING');
      expect(state.probesCount).toBe(1);
      expect(state.turnCount).toBe(3);
    });

    it('allows candidate to answer probe and stays in PROBING', () => {
      let state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'I would use write-through caching with Redis.',
      });

      state = next(state, {
        type: 'INTERVIEWER_PROBE',
        content: 'What happens during a cache stampede if the key expires?',
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content:
          'We can use probabilistic early expiration or distributed locks.',
      });

      expect(state.phase).toBe('PROBING');
      expect(state.probesCount).toBe(1);
      expect(state.turnCount).toBe(4);
      expect(shouldProbe(state)).toBe(true); // Budget is 2, probesCount is 1
    });

    it('respects probe budget per topic question and forbids extra probes', () => {
      let state = initInterviewState({
        config: mockConfig, // probeBudget: 2
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Initial answer.',
      });

      // Probe 1
      state = next(state, {
        type: 'INTERVIEWER_PROBE',
        content: 'Probe 1',
      });
      expect(state.probesCount).toBe(1);

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Answer 1',
      });

      // Probe 2
      state = next(state, {
        type: 'INTERVIEWER_PROBE',
        content: 'Probe 2',
      });
      expect(state.probesCount).toBe(2);

      // Probe budget is now 2/2 exhausted
      expect(shouldProbe(state)).toBe(false);

      // Attempting a 3rd probe throws LIMIT_EXCEEDED
      expect(() =>
        next(state, {
          type: 'INTERVIEWER_PROBE',
          content: 'Probe 3',
        }),
      ).toThrowError(StateMachineError);
    });

    it('advances to next question resetting probe budget and transitioning back to ASKING', () => {
      let state = initInterviewState({
        config: { ...mockConfig, turnCap: 20 },
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Initial answer',
      });

      state = next(state, {
        type: 'INTERVIEWER_PROBE',
        content: 'Probe 1',
      });

      state = next(state, {
        type: 'NEXT_QUESTION',
        question: q2,
      });

      expect(state.phase).toBe('ASKING');
      expect(state.currentQuestion).toEqual(q2);
      expect(state.questionIndex).toBe(1);
      expect(state.probesCount).toBe(0);
      expect(state.askedQuestionIds).toEqual([q1.id, q2.id]);
    });
  });

  describe('Turn Cap & Completion Enforcement', () => {
    it('forces transition to SCORING when candidate answer reaches turnCap', () => {
      const tightConfig: SessionConfig = {
        ...mockConfig,
        turnCap: 2, // 1 for Q1, 2 for A1
      };

      const state = initInterviewState({
        config: tightConfig,
        initialQuestion: q1,
      });
      expect(state.turnCount).toBe(1);

      const completed = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Answer hits the turn cap!',
      });

      expect(completed.phase).toBe('SCORING');
      expect(completed.turnCount).toBe(2);
      expect(completed.isCompleted).toBe(true);
      expect(completed.completionReason).toBe('TURN_CAP_REACHED');
    });

    it('forces transition to SCORING when interviewer probe reaches turnCap', () => {
      const tightConfig: SessionConfig = {
        ...mockConfig,
        turnCap: 3,
      };

      let state = initInterviewState({
        config: tightConfig,
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Answer',
      });
      expect(state.turnCount).toBe(2);

      const completed = next(state, {
        type: 'INTERVIEWER_PROBE',
        content: 'Probe hitting turn cap',
      });

      expect(completed.phase).toBe('SCORING');
      expect(completed.turnCount).toBe(3);
      expect(completed.isCompleted).toBe(true);
      expect(completed.completionReason).toBe('TURN_CAP_REACHED');
    });

    it('manual FINISH event moves interview to SCORING', () => {
      const state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      const finished = next(state, {
        type: 'FINISH',
        reason: 'QUESTIONS_EXHAUSTED',
      });

      expect(finished.phase).toBe('SCORING');
      expect(finished.isCompleted).toBe(true);
      expect(finished.completionReason).toBe('QUESTIONS_EXHAUSTED');
    });

    it('rejects further events once interview is in SCORING phase', () => {
      const state = initInterviewState({
        config: { ...mockConfig, turnCap: 2 },
        initialQuestion: q1,
      });

      const completed = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Last answer',
      });

      expect(completed.phase).toBe('SCORING');

      expect(() =>
        next(completed, {
          type: 'CANDIDATE_ANSWER',
          content: 'Late answer',
        }),
      ).toThrowError(StateMachineError);
    });
  });

  describe('Invalid Transitions & Input Guardrails', () => {
    it('rejects empty or whitespace candidate answer', () => {
      const state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      expect(() =>
        next(state, {
          type: 'CANDIDATE_ANSWER',
          content: '   ',
        }),
      ).toThrowError(StateMachineError);
    });

    it('forbids probing while still in ASKING phase', () => {
      const state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      expect(() =>
        next(state, {
          type: 'INTERVIEWER_PROBE',
          content: 'Probe too early',
        }),
      ).toThrowError(StateMachineError);
    });

    it('forbids advancing to next question while current question is unanswered', () => {
      const state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      expect(() =>
        next(state, {
          type: 'NEXT_QUESTION',
          question: q2,
        }),
      ).toThrowError(StateMachineError);
    });
  });

  describe('Deterministic State Rehydration', () => {
    it('rehydrates state deterministically from message transcript', () => {
      const messages = [
        {
          role: 'ASSISTANT' as const,
          content: 'Opening question',
          conceptId: q1.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Candidate initial answer',
        },
        {
          role: 'ASSISTANT' as const,
          content: 'First probe',
          conceptId: q1.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Candidate probe answer',
        },
      ];

      const rehydrated = rehydrateInterviewState({
        config: { ...mockConfig, turnCap: 10 },
        messages,
        seedQuestions: [q1, q2],
      });

      expect(rehydrated.phase).toBe('PROBING');
      expect(rehydrated.probesCount).toBe(1);
      expect(rehydrated.turnCount).toBe(4);
      expect(rehydrated.currentQuestion).toEqual(q1);
    });

    it('rehydrates across multiple questions', () => {
      const messages = [
        {
          role: 'ASSISTANT' as const,
          content: 'Opening question 1',
          conceptId: q1.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Answer 1',
        },
        {
          role: 'ASSISTANT' as const,
          content: 'Opening question 2',
          conceptId: q2.conceptId,
        },
      ];

      const rehydrated = rehydrateInterviewState({
        config: { ...mockConfig, turnCap: 10 },
        messages,
        seedQuestions: [q1, q2],
      });

      expect(rehydrated.phase).toBe('ASKING');
      expect(rehydrated.currentQuestion).toEqual(q2);
      expect(rehydrated.questionIndex).toBe(1);
      expect(rehydrated.probesCount).toBe(0);
      expect(rehydrated.turnCount).toBe(3);
    });

    it('rehydrates into SCORING when questions are exhausted', () => {
      const messages = [
        {
          role: 'ASSISTANT' as const,
          content: 'Opening question 1',
          conceptId: q1.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Answer 1',
        },
        {
          role: 'ASSISTANT' as const,
          content: 'Probe 1',
          conceptId: q1.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Probe answer 1',
        },
      ];

      // q1 is the ONLY seed question for system-design in this test
      const rehydrated = rehydrateInterviewState({
        config: { ...mockConfig, probeBudget: 1 },
        messages,
        seedQuestions: [q1],
      });

      expect(rehydrated.phase).toBe('SCORING');
      expect(rehydrated.isCompleted).toBe(true);
      expect(rehydrated.completionReason).toBe('QUESTIONS_EXHAUSTED');
    });

    it('rehydrates into SCORING when sessionStatus is COMPLETED', () => {
      const messages = [
        {
          role: 'ASSISTANT' as const,
          content: 'Opening question 1',
          conceptId: q1.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Answer 1',
        },
      ];

      const rehydrated = rehydrateInterviewState({
        config: mockConfig,
        messages,
        seedQuestions: [q1, q2],
        sessionStatus: 'COMPLETED',
      });

      expect(rehydrated.phase).toBe('SCORING');
      expect(rehydrated.isCompleted).toBe(true);
    });

    it('preserves active baseline session across active topics after probe is answered', () => {
      const qTopicA: SeedQuestion = {
        id: 'q-topic-a',
        topicId: 'system-design',
        conceptId: 'cache-invalidation',
        prompt: 'Prompt A',
      };
      const qTopicB: SeedQuestion = {
        id: 'q-topic-b',
        topicId: 'postgres',
        conceptId: 'b-tree-indexes',
        prompt: 'Prompt B',
      };

      const baselineConfig: SessionConfig = {
        topic: 'baseline',
        style: 'big tech',
        length: 'quick',
        difficulty: 3,
        practice: false,
        baseline: true,
        activeTopics: ['system-design', 'postgres'],
        probeBudget: 1,
        turnCap: 16,
      };

      // Q1 asked, answered, probed, probe answered -> 4 turns
      const messages = [
        {
          role: 'ASSISTANT' as const,
          content: 'Opening question on topic A',
          conceptId: qTopicA.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Answer to Q1',
        },
        {
          role: 'ASSISTANT' as const,
          content: 'Follow-up probe on topic A',
          conceptId: qTopicA.conceptId,
        },
        {
          role: 'USER' as const,
          content: 'Answer to probe 1',
        },
      ];

      const rehydrated = rehydrateInterviewState({
        config: baselineConfig,
        messages,
        seedQuestions: [qTopicA, qTopicB],
        sessionStatus: 'ACTIVE',
      });

      // Target count is 2 (2 active topics). 1 question completed, topic B remains unasked.
      // The session must NOT be completed.
      expect(rehydrated.isCompleted).toBe(false);
      expect(rehydrated.phase).toBe('PROBING');
      expect(rehydrated.turnCount).toBe(4);
      expect(rehydrated.probesCount).toBe(1);
    });
  });

  describe('shouldProbe & Turn Cap Budget', () => {
    it('returns false when turnCount + 1 equals or exceeds turnCap', () => {
      const state = {
        ...initInterviewState({ config: mockConfig, initialQuestion: q1 }),
        turnCount: 5, // turnCap is 6, so turnCount + 1 = 6 >= 6
        phase: 'ANSWERED' as const,
      };

      expect(shouldProbe(state)).toBe(false);
    });
  });

  describe('parseInterviewState', () => {
    it('parses valid raw state successfully', () => {
      const valid = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });
      const parsed = parseInterviewState(valid);
      expect(parsed).toEqual(valid);
    });

    it('returns null on invalid or corrupted state JSON', () => {
      expect(parseInterviewState(null)).toBeNull();
      expect(parseInterviewState({})).toBeNull();
      expect(parseInterviewState({ phase: 'INVALID' })).toBeNull();
      expect(
        parseInterviewState({
          phase: 'ASKING',
          // missing required fields
        }),
      ).toBeNull();
    });

    it('round-trips answerCount, which the Evaluator reads back off state', () => {
      const written = {
        ...initInterviewState({ config: mockConfig, initialQuestion: q1 }),
        answerCount: 4,
      };

      // Zod strips unknown keys, so a field written but absent from the schema
      // comes back undefined and the partial-evaluation threshold never fires.
      expect(parseInterviewState(written)?.answerCount).toBe(4);
    });

    it('leaves answerCount absent when it was never written', () => {
      const valid = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });
      expect(parseInterviewState(valid)?.answerCount).toBeUndefined();
    });
  });

  describe('ABANDON event', () => {
    it('ABANDON from ASKING → SCORING with completionReason ABANDONED', () => {
      const state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      const abandoned = next(state, { type: 'ABANDON' });

      expect(abandoned.phase).toBe('SCORING');
      expect(abandoned.isCompleted).toBe(true);
      expect(abandoned.completionReason).toBe('ABANDONED');
    });

    it('ABANDON from ANSWERED → SCORING with completionReason ABANDONED', () => {
      let state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Answer',
      });

      const abandoned = next(state, { type: 'ABANDON' });

      expect(abandoned.phase).toBe('SCORING');
      expect(abandoned.isCompleted).toBe(true);
      expect(abandoned.completionReason).toBe('ABANDONED');
    });

    it('ABANDON from PROBING → SCORING with completionReason ABANDONED', () => {
      let state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Answer',
      });

      state = next(state, {
        type: 'INTERVIEWER_PROBE',
        content: 'Probe',
      });

      const abandoned = next(state, { type: 'ABANDON' });

      expect(abandoned.phase).toBe('SCORING');
      expect(abandoned.isCompleted).toBe(true);
      expect(abandoned.completionReason).toBe('ABANDONED');
    });

    it('ABANDON on already-completed state → returns same state (idempotent)', () => {
      const state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      const finished = next(state, { type: 'FINISH', reason: 'MANUAL_END' });
      const abandoned = next(finished, { type: 'ABANDON' });

      expect(abandoned).toEqual(finished);
    });

    it('ABANDON preserves turnCount and other state fields', () => {
      let state = initInterviewState({
        config: mockConfig,
        initialQuestion: q1,
      });

      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: 'Answer',
      });

      const abandoned = next(state, { type: 'ABANDON' });

      expect(abandoned.turnCount).toBe(state.turnCount);
      expect(abandoned.probesCount).toBe(state.probesCount);
      expect(abandoned.questionIndex).toBe(state.questionIndex);
      expect(abandoned.currentQuestion).toEqual(state.currentQuestion);
    });
  });
});
