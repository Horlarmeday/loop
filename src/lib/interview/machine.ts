import { z } from 'zod';
import { sessionConfigSchema } from '@/lib/session/config';
import type { SessionConfig } from '@/lib/session/types';
import type { SeedQuestion } from './questions';

export type InterviewPhase = 'ASKING' | 'ANSWERED' | 'PROBING' | 'SCORING';

export type CompletionReason =
  'QUESTIONS_EXHAUSTED' | 'TURN_CAP_REACHED' | 'MANUAL_END' | 'ABANDONED';

export const interviewPhaseSchema = z.enum([
  'ASKING',
  'ANSWERED',
  'PROBING',
  'SCORING',
]);

export const completionReasonSchema = z.enum([
  'QUESTIONS_EXHAUSTED',
  'TURN_CAP_REACHED',
  'MANUAL_END',
  'ABANDONED',
]);

export const seedQuestionSchema = z.object({
  id: z.string(),
  topicId: z.string().optional(),
  conceptId: z.string(),
  prompt: z.string(),
  focalPoints: z.array(z.string()).default([]),
  modelAnswer: z.string().optional(),
  approved: z.boolean().optional(),
});

export const interviewStateSchema = z.object({
  phase: interviewPhaseSchema,
  config: sessionConfigSchema,
  currentQuestion: seedQuestionSchema,
  questionIndex: z.number().int().min(0),
  probesCount: z.number().int().min(0),
  turnCount: z.number().int().min(1),
  askedQuestionIds: z.array(z.string()),
  isCompleted: z.boolean(),
  completionReason: completionReasonSchema.optional(),
  // ! Part of the schema because Zod strips unknown keys: written but absent
  // ! here, it round-trips to undefined and the Evaluator's threshold never
  // ! fires ([[adr-0010]]).
  answerCount: z.number().int().min(0).optional(),
});

export interface InterviewState {
  phase: InterviewPhase;
  config: SessionConfig;
  currentQuestion: SeedQuestion;
  questionIndex: number;
  probesCount: number;
  turnCount: number;
  askedQuestionIds: string[];
  isCompleted: boolean;
  completionReason?: CompletionReason;
  answerCount?: number;
}

export type InterviewEvent =
  | { type: 'CANDIDATE_ANSWER'; content: string }
  | { type: 'INTERVIEWER_PROBE'; content: string }
  | { type: 'NEXT_QUESTION'; question: SeedQuestion }
  | { type: 'FINISH'; reason?: CompletionReason }
  | { type: 'ABANDON' };

export class StateMachineError extends Error {
  readonly code: 'INVALID_TRANSITION' | 'LIMIT_EXCEEDED';

  constructor(
    message: string,
    options: { code: 'INVALID_TRANSITION' | 'LIMIT_EXCEEDED' },
  ) {
    super(message);
    this.name = 'StateMachineError';
    this.code = options.code;
  }
}

/**
 * Parses and validates raw session state JSON from Postgres.
 * Returns valid InterviewState or null if invalid/corrupted.
 */
export function parseInterviewState(raw: unknown): InterviewState | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const result = interviewStateSchema.safeParse(raw);
  return result.success ? (result.data as InterviewState) : null;
}

/**
 * Initializes a new interview state with the opening question.
 * The opening question counts as the first turn (turn 1) in the session.
 */
export function initInterviewState(opts: {
  config: SessionConfig;
  initialQuestion: SeedQuestion;
}): InterviewState {
  return {
    phase: 'ASKING',
    config: opts.config,
    currentQuestion: opts.initialQuestion,
    questionIndex: 0,
    probesCount: 0,
    turnCount: 1,
    askedQuestionIds: [opts.initialQuestion.id],
    isCompleted: false,
  };
}

/**
 * Checks whether the state machine should generate another probe for the current question.
 * Must leave room for both the probe turn and a candidate answer before turnCap.
 */
export function shouldProbe(state: InterviewState): boolean {
  if (state.isCompleted || state.phase === 'SCORING') {
    return false;
  }
  if (state.turnCount + 1 >= state.config.turnCap) {
    return false;
  }
  return state.probesCount < state.config.probeBudget;
}

/**
 * Pure reducer for the interview state machine.
 * Enforces: ASKING -> ANSWERED -> PROBING* -> SCORING
 * Respects probe budget per topic question and forces completion on turn cap.
 * Zero I/O, deterministic, Tier-1 testable without model calls.
 */
export function next(
  state: InterviewState,
  event: InterviewEvent,
): InterviewState {
  if (state.isCompleted || state.phase === 'SCORING') {
    if (event.type === 'FINISH' || event.type === 'ABANDON') {
      return state;
    }
    throw new StateMachineError(
      `Invalid transition: cannot process event '${event.type}' on completed interview in SCORING phase`,
      { code: 'INVALID_TRANSITION' },
    );
  }

  switch (event.type) {
    case 'CANDIDATE_ANSWER': {
      const trimmed = event.content.trim();
      if (!trimmed) {
        throw new StateMachineError('Candidate answer cannot be empty', {
          code: 'INVALID_TRANSITION',
        });
      }

      if (
        state.phase !== 'ASKING' &&
        state.phase !== 'PROBING' &&
        state.phase !== 'ANSWERED'
      ) {
        throw new StateMachineError(
          `Invalid transition: candidate cannot answer during phase '${state.phase}'`,
          { code: 'INVALID_TRANSITION' },
        );
      }

      const nextTurnCount = state.turnCount + 1;
      if (nextTurnCount >= state.config.turnCap) {
        return {
          ...state,
          phase: 'SCORING',
          turnCount: nextTurnCount,
          isCompleted: true,
          completionReason: 'TURN_CAP_REACHED',
        };
      }

      if (state.phase === 'ASKING') {
        return {
          ...state,
          phase: 'ANSWERED',
          turnCount: nextTurnCount,
        };
      }

      // If already in PROBING or answering further in ANSWERED, remain in PROBING
      return {
        ...state,
        phase: 'PROBING',
        turnCount: nextTurnCount,
      };
    }

    case 'INTERVIEWER_PROBE': {
      if (state.phase !== 'ANSWERED' && state.phase !== 'PROBING') {
        throw new StateMachineError(
          `Invalid transition: interviewer cannot probe during phase '${state.phase}' before candidate has answered`,
          { code: 'INVALID_TRANSITION' },
        );
      }

      if (state.probesCount >= state.config.probeBudget) {
        throw new StateMachineError(
          `Probe budget of ${state.config.probeBudget} exceeded for question '${state.currentQuestion.id}'`,
          { code: 'LIMIT_EXCEEDED' },
        );
      }

      const nextTurnCount = state.turnCount + 1;
      const nextProbesCount = state.probesCount + 1;

      if (nextTurnCount >= state.config.turnCap) {
        return {
          ...state,
          phase: 'SCORING',
          probesCount: nextProbesCount,
          turnCount: nextTurnCount,
          isCompleted: true,
          completionReason: 'TURN_CAP_REACHED',
        };
      }

      return {
        ...state,
        phase: 'PROBING',
        probesCount: nextProbesCount,
        turnCount: nextTurnCount,
      };
    }

    case 'NEXT_QUESTION': {
      if (state.phase === 'ASKING') {
        throw new StateMachineError(
          'Invalid transition: cannot advance to next question while current question is unanswered',
          { code: 'INVALID_TRANSITION' },
        );
      }

      const nextTurnCount = state.turnCount + 1;
      if (nextTurnCount >= state.config.turnCap) {
        return {
          ...state,
          phase: 'SCORING',
          turnCount: nextTurnCount,
          isCompleted: true,
          completionReason: 'TURN_CAP_REACHED',
        };
      }

      return {
        ...state,
        phase: 'ASKING',
        currentQuestion: event.question,
        questionIndex: state.questionIndex + 1,
        probesCount: 0,
        turnCount: nextTurnCount,
        askedQuestionIds: [...state.askedQuestionIds, event.question.id],
      };
    }

    case 'FINISH': {
      return {
        ...state,
        phase: 'SCORING',
        isCompleted: true,
        completionReason: event.reason ?? 'MANUAL_END',
      };
    }

    case 'ABANDON': {
      return {
        ...state,
        phase: 'SCORING',
        isCompleted: true,
        completionReason: 'ABANDONED',
      };
    }
  }
}

/**
 * Pure rehydration function: deterministically reconstructs InterviewState
 * from raw session messages and seed question pool.
 */
export function rehydrateInterviewState(opts: {
  config: SessionConfig;
  messages: Array<{
    role: 'SYSTEM' | 'USER' | 'ASSISTANT';
    content: string;
    conceptId?: string | null;
  }>;
  seedQuestions: SeedQuestion[];
  sessionStatus?: string;
}): InterviewState {
  const { config, messages, seedQuestions, sessionStatus } = opts;

  const firstAssistantMsg = messages.find((m) => m.role === 'ASSISTANT');
  const initialQuestion =
    seedQuestions.find((q) => q.conceptId === firstAssistantMsg?.conceptId) ??
    (config.baseline && config.activeTopics && config.activeTopics.length > 0
      ? seedQuestions.find((q) =>
          config.activeTopics!.includes(q.topicId ?? ''),
        )
      : seedQuestions.find((q) => q.topicId === config.topic)) ??
    seedQuestions[0];

  if (!initialQuestion) {
    throw new StateMachineError(
      `Cannot rehydrate interview state: no seed question found for topic '${config.topic}'`,
      { code: 'INVALID_TRANSITION' },
    );
  }

  let state = initInterviewState({ config, initialQuestion });

  // Replay subsequent messages
  const firstIndex = messages.indexOf(firstAssistantMsg!);
  const relevantMessages =
    firstIndex >= 0 ? messages.slice(firstIndex + 1) : messages;

  for (const msg of relevantMessages) {
    if (state.isCompleted) {
      break;
    }

    if (msg.role === 'USER') {
      state = next(state, {
        type: 'CANDIDATE_ANSWER',
        content: msg.content,
      });
    } else if (msg.role === 'ASSISTANT') {
      if (msg.conceptId && msg.conceptId !== state.currentQuestion.conceptId) {
        const nextQ = seedQuestions.find((q) => q.conceptId === msg.conceptId);
        if (nextQ) {
          state = next(state, {
            type: 'NEXT_QUESTION',
            question: nextQ,
          });
        } else {
          // If conceptId unrecognized, treat as probe if budget allows, else finish
          if (shouldProbe(state)) {
            state = next(state, {
              type: 'INTERVIEWER_PROBE',
              content: msg.content,
            });
          } else {
            state = next(state, {
              type: 'FINISH',
              reason: 'QUESTIONS_EXHAUSTED',
            });
          }
        }
      } else {
        // Same question/concept -> probe
        if (shouldProbe(state)) {
          state = next(state, {
            type: 'INTERVIEWER_PROBE',
            content: msg.content,
          });
        } else {
          state = next(state, {
            type: 'FINISH',
            reason: 'QUESTIONS_EXHAUSTED',
          });
        }
      }
    }
  }

  // If session was completed or probe budget is exhausted and no further seed questions exist
  if (!state.isCompleted) {
    if (sessionStatus === 'COMPLETED') {
      state = next(state, {
        type: 'FINISH',
        reason:
          state.turnCount >= state.config.turnCap
            ? 'TURN_CAP_REACHED'
            : 'QUESTIONS_EXHAUSTED',
      });
    } else if (!shouldProbe(state)) {
      const isBaseline = Boolean(
        config.baseline &&
        config.activeTopics &&
        config.activeTopics.length > 0,
      );

      const remaining = seedQuestions.filter(
        (q) =>
          (isBaseline
            ? config.activeTopics!.includes(q.topicId ?? '')
            : q.topicId === config.topic) &&
          !state.askedQuestionIds.includes(q.id),
      );

      const baselineTargetReached =
        isBaseline &&
        (() => {
          const targetCount =
            config.activeTopics!.length <= 1
              ? 2
              : Math.min(config.activeTopics!.length, 4);
          return state.questionIndex + 1 >= targetCount;
        })();

      if (remaining.length === 0 || baselineTargetReached) {
        state = next(state, {
          type: 'FINISH',
          reason: isBaseline ? 'TURN_CAP_REACHED' : 'QUESTIONS_EXHAUSTED',
        });
      }
    }
  }

  return state;
}
