import type { Message, Session } from '@prisma/client';
import { prisma } from '@/lib/db';
import { getModel } from '@/lib/model';
import { calculateCostUsd } from '@/lib/model/pricing';
import {
  ModelResponseError,
  ModelUnavailableError,
  type ChatMessage,
} from '@/lib/model/types';
import {
  createSessionConfig,
  parseSessionConfig,
  SessionError,
  type SessionConfig,
  type SessionConfigInput,
} from '@/lib/session';
import {
  initInterviewState,
  next,
  parseInterviewState,
  rehydrateInterviewState,
  shouldProbe,
  type InterviewState,
} from './machine';
import { assembleInterviewerPrompt } from './prompt';
import {
  SEED_QUESTIONS,
  toInterviewQuestion,
  type SeedQuestion,
} from './questions';
import {
  getAvailableQuestionForActiveTopics,
  getAvailableQuestionForTopic,
  recordQuestionExposure,
} from '@/lib/questions';
import { getDerivedDifficultyForTopic } from '@/lib/proficiency';

const MODEL_TIMEOUT_MS = 30_000;

export interface CreateInterviewSessionResult {
  session: {
    id: string;
    userId: string;
    type: string;
    status: string;
    mode: string;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    practice: boolean;
    baseline: boolean;
    config: SessionConfig;
    state?: InterviewState | null;
  };
  question: SeedQuestion;
  message: {
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    provider: string | null;
    model: string | null;
    tokensIn: number | null;
    tokensOut: number | null;
  };
}

export interface AdvanceInterviewSessionResult {
  session: {
    id: string;
    userId: string;
    type: string;
    status: string;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    practice: boolean;
    baseline: boolean;
    config: SessionConfig;
    state: InterviewState;
  };
  userMessage: {
    id: string;
    role: string;
    content: string;
    conceptId?: string | null;
    createdAt: Date;
  };
  interviewerMessage: {
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    tokensIn: number | null;
    tokensOut: number | null;
    createdAt: Date;
  } | null;
  state: InterviewState;
  isCompleted: boolean;
}

/**
 * Creates an interview Session with validated config and runs the opening interviewer turn.
 * Difficulty is system-owned ([[adr-0009]]) and defaulted to 3.
 * Concept binding is established on the first generated question.
 * State machine is initialized in ASKING phase.
 * Tokens accumulate on the Session.
 */
export async function createInterviewSession(opts: {
  userId: string;
  input: SessionConfigInput;
  mode?: 'TEXT' | 'VOICE';
  signal?: AbortSignal;
}): Promise<CreateInterviewSessionResult> {
  let systemDifficulty: number | undefined;
  if (
    !opts.input.baseline &&
    opts.input.topic &&
    opts.input.topic !== 'baseline'
  ) {
    const derived = await getDerivedDifficultyForTopic(
      opts.userId,
      opts.input.topic,
    );
    systemDifficulty = derived.systemDifficulty;
  }

  const config = createSessionConfig(opts.input, { systemDifficulty });
  const mode = opts.mode ?? 'TEXT';
  const timeout = AbortSignal.timeout(MODEL_TIMEOUT_MS);
  const signal = opts.signal
    ? AbortSignal.any([opts.signal, timeout])
    : timeout;

  let question: SeedQuestion;
  if (
    config.baseline &&
    config.activeTopics &&
    config.activeTopics.length > 0
  ) {
    const { question: dbQ, topicId: resolvedTopic } =
      await getAvailableQuestionForActiveTopics(config.activeTopics, {
        userId: opts.userId,
        kind: 'INTERVIEW',
        signal,
      });
    question = toInterviewQuestion(dbQ, resolvedTopic);
  } else {
    const dbQuestion = await getAvailableQuestionForTopic(config.topic, {
      userId: opts.userId,
      kind: 'INTERVIEW',
      signal,
    });
    question = toInterviewQuestion(dbQuestion, config.topic);
  }

  const initialState = initInterviewState({
    config,
    initialQuestion: question,
  });

  const session = await prisma.session.create({
    data: {
      userId: opts.userId,
      type: 'INTERVIEW',
      status: 'ACTIVE',
      mode,
      config: config as object,
      state: initialState as object,
      practice: config.practice,
      baseline: config.baseline,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
    },
  });

  const model = getModel('interviewer');
  const { system, messages } = assembleInterviewerPrompt({
    config,
    question,
    transcript: [],
  });

  try {
    const { text, usage } = await model.generate({
      system,
      messages,
      temperature: 0.7,
      signal,
    });

    const tokensIn = usage?.tokensIn ?? 0;
    const tokensOut = usage?.tokensOut ?? 0;
    const cost = calculateCostUsd(model, usage);

    // ! One transaction: the turn is billed the moment the model answers, and
    // ! exposure is recorded atomically at the point of serving ([[adr-0001]]).
    const [message, updatedSession] = await prisma.$transaction([
      prisma.message.create({
        data: {
          sessionId: session.id,
          userId: opts.userId,
          role: 'ASSISTANT',
          content: text,
          conceptId: question.conceptId,
          provider: model.provider,
          model: model.model,
          tokensIn,
          tokensOut,
        },
      }),
      prisma.session.update({
        where: { id: session.id },
        data: {
          tokensIn: { increment: tokensIn },
          tokensOut: { increment: tokensOut },
          costUsd: { increment: cost },
        },
      }),
      recordQuestionExposure({
        userId: opts.userId,
        questionId: question.id,
      }),
    ]);

    return {
      session: {
        ...updatedSession,
        config: parseSessionConfig(updatedSession.config),
        state: initialState,
      },
      question,
      message,
    };
  } catch (error) {
    // ! A blocked or truncated response is still billed, so record whatever
    // ! usage the seam carried out on the error before failing the session.
    const failedUsage =
      error instanceof ModelResponseError ? error.usage : null;

    await prisma.session
      .update({
        where: { id: session.id },
        data: {
          status: 'FAILED',
          endedAt: new Date(),
          ...(failedUsage
            ? {
                tokensIn: { increment: failedUsage.tokensIn },
                tokensOut: { increment: failedUsage.tokensOut },
                costUsd: { increment: calculateCostUsd(model, failedUsage) },
              }
            : {}),
        },
      })
      .catch(() => undefined);

    throw error;
  }
}

async function resolveRehydrationQuestionPool(
  topicId: string,
  messages: Array<{ conceptId?: string | null }>,
): Promise<SeedQuestion[]> {
  const conceptIds = messages
    .map((m) => m.conceptId)
    .filter((id): id is string => Boolean(id));

  let dbQuestions: Array<{
    id: string;
    conceptId: string;
    prompt: string;
    modelAnswer: string;
    approved: boolean;
  }> = [];

  if (conceptIds.length > 0) {
    try {
      dbQuestions = await prisma.question.findMany({
        where: { conceptId: { in: conceptIds } },
      });
    } catch {
      // Fallback to static seed questions if DB lookup fails
    }
  }

  const dynamicSeedQuestions = dbQuestions.map((q) =>
    toInterviewQuestion(q, topicId),
  );

  const poolMap = new Map<string, SeedQuestion>();
  for (const q of SEED_QUESTIONS) {
    poolMap.set(q.id, q);
  }
  for (const q of dynamicSeedQuestions) {
    poolMap.set(q.id, q);
  }

  return Array.from(poolMap.values());
}

/**
 * Advances an interview session by recording the candidate's answer, advancing the
 * state machine (ASKING -> ANSWERED -> PROBING* -> SCORING), and executing the interviewer
 * follow-up turn if not completed.
 */
export async function advanceInterviewSession(opts: {
  sessionId: string;
  userId: string;
  content: string;
  signal?: AbortSignal;
}): Promise<AdvanceInterviewSessionResult> {
  const content = opts.content.trim();
  if (!content) {
    throw new SessionError('EMPTY_CONTENT', 'Answer content cannot be empty');
  }

  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  if (session.status !== 'ACTIVE') {
    throw new SessionError(
      'NOT_ACTIVE',
      `Cannot record answer on ${session.status} session`,
    );
  }

  const config = parseSessionConfig(session.config);

  // Load existing state snapshot or rehydrate from message history
  let state: InterviewState;
  const parsedState = parseInterviewState(session.state);
  if (parsedState) {
    state = parsedState;
  } else {
    const questionPool = await resolveRehydrationQuestionPool(
      config.topic,
      session.messages,
    );
    state = rehydrateInterviewState({
      config,
      messages: session.messages,
      seedQuestions: questionPool,
      sessionStatus: session.status,
    });
  }

  const answeredConceptId = state.currentQuestion.conceptId;

  // 1. Dispatch candidate answer
  state = next(state, { type: 'CANDIDATE_ANSWER', content });

  // 2. If turn cap was reached on candidate answer or no budget remains for a candidate answer
  if (
    state.isCompleted ||
    state.phase === 'SCORING' ||
    state.turnCount + 1 >= state.config.turnCap
  ) {
    if (!state.isCompleted) {
      state = next(state, { type: 'FINISH', reason: 'TURN_CAP_REACHED' });
    }

    const [userMsg, updatedSession] = await prisma.$transaction([
      prisma.message.create({
        data: {
          sessionId: session.id,
          userId: opts.userId,
          role: 'USER',
          content,
          conceptId: answeredConceptId,
          tokensIn: 0,
          tokensOut: 0,
        },
      }),
      prisma.session.update({
        where: { id: session.id, status: 'ACTIVE' },
        data: {
          status: 'COMPLETED',
          endedAt: new Date(),
          state: {
            ...state,
            answerCount: countAnswers(session.messages, 1),
          } as object,
        },
      }),
    ]);

    return {
      session: {
        ...updatedSession,
        config,
        state,
      },
      userMessage: userMsg,
      interviewerMessage: null,
      state,
      isCompleted: true,
    };
  }

  // 3. Interview continues: determine if we should probe or advance question
  const model = getModel('interviewer');
  let targetQuestion = state.currentQuestion;
  const isProbeTurn = shouldProbe(state);

  const timeout = AbortSignal.timeout(MODEL_TIMEOUT_MS);
  const signal = opts.signal
    ? AbortSignal.any([opts.signal, timeout])
    : timeout;

  if (!isProbeTurn) {
    let nextQ: SeedQuestion | null = null;
    if (
      config.baseline &&
      config.activeTopics &&
      config.activeTopics.length > 0
    ) {
      const targetCount =
        config.activeTopics.length <= 1
          ? 2
          : Math.min(config.activeTopics.length, 4);

      if (state.questionIndex + 1 >= targetCount) {
        nextQ = null;
      } else {
        const askedQuestions = await prisma.question.findMany({
          where: { id: { in: state.askedQuestionIds } },
          include: { concept: { select: { topicId: true } } },
        });
        const askedTopicIds = new Set(
          askedQuestions.map((q) => q.concept.topicId),
        );

        const unaskedTopics = config.activeTopics.filter(
          (t) => !askedTopicIds.has(t),
        );
        const candidateTopics =
          unaskedTopics.length > 0 ? unaskedTopics : config.activeTopics;

        const { question: dbNextQ, topicId: resolvedTopic } =
          await getAvailableQuestionForActiveTopics(candidateTopics, {
            userId: opts.userId,
            kind: 'INTERVIEW',
            excludeQuestionIds: state.askedQuestionIds,
            signal,
          });
        if (dbNextQ) {
          nextQ = toInterviewQuestion(dbNextQ, resolvedTopic);
        }
      }
    } else {
      // Probe budget exhausted: try to pick next unasked question for this topic
      const dbNextQ = await getAvailableQuestionForTopic(config.topic, {
        userId: opts.userId,
        kind: 'INTERVIEW',
        excludeQuestionIds: state.askedQuestionIds,
        signal,
      });
      if (dbNextQ) {
        nextQ = toInterviewQuestion(dbNextQ, config.topic);
      }
    }

    if (!nextQ) {
      // Questions exhausted or target count reached -> finish gracefully
      state = next(state, {
        type: 'FINISH',
        reason: config.baseline ? 'TURN_CAP_REACHED' : 'QUESTIONS_EXHAUSTED',
      });

      const [userMsg, updatedSession] = await prisma.$transaction([
        prisma.message.create({
          data: {
            sessionId: session.id,
            userId: opts.userId,
            role: 'USER',
            content,
            conceptId: answeredConceptId,
            tokensIn: 0,
            tokensOut: 0,
          },
        }),
        prisma.session.update({
          where: { id: session.id, status: 'ACTIVE' },
          data: {
            status: 'COMPLETED',
            endedAt: new Date(),
            state: {
              ...state,
              answerCount: countAnswers(session.messages, 1),
            } as object,
          },
        }),
      ]);

      return {
        session: {
          ...updatedSession,
          config,
          state,
        },
        userMessage: userMsg,
        interviewerMessage: null,
        state,
        isCompleted: true,
      };
    }

    targetQuestion = nextQ;
  }

  // 4. Assemble transcript for model
  const transcript: ChatMessage[] = [
    ...session.messages.map((m) => ({
      role: m.role.toLowerCase() as 'assistant' | 'user',
      content: m.content,
    })),
    { role: 'user', content },
  ];

  const { system, messages } = assembleInterviewerPrompt({
    config,
    question: targetQuestion,
    transcript,
  });

  try {
    const { text, usage } = await model.generate({
      system,
      messages,
      temperature: 0.7,
      signal,
    });

    const tokensIn = usage?.tokensIn ?? 0;
    const tokensOut = usage?.tokensOut ?? 0;
    const cost = calculateCostUsd(model, usage);

    // Step state machine with interviewer response
    if (isProbeTurn) {
      state = next(state, { type: 'INTERVIEWER_PROBE', content: text });
    } else {
      state = next(state, { type: 'NEXT_QUESTION', question: targetQuestion });
    }

    const isNowCompleted = state.isCompleted || state.phase === 'SCORING';

    const [userMsg, interviewerMsg, updatedSession] = await prisma.$transaction(
      [
        prisma.message.create({
          data: {
            sessionId: session.id,
            userId: opts.userId,
            role: 'USER',
            content,
            conceptId: answeredConceptId,
            tokensIn: 0,
            tokensOut: 0,
          },
        }),
        prisma.message.create({
          data: {
            sessionId: session.id,
            userId: opts.userId,
            role: 'ASSISTANT',
            content: text,
            conceptId: targetQuestion.conceptId,
            provider: model.provider,
            model: model.model,
            tokensIn,
            tokensOut,
          },
        }),
        prisma.session.update({
          where: { id: session.id, status: 'ACTIVE' },
          data: {
            tokensIn: { increment: tokensIn },
            tokensOut: { increment: tokensOut },
            costUsd: { increment: cost },
            // ! answerCount only on the write that actually ends the session:
            // ! stamping a running session would leave a stale count behind
            // ! whenever the interview continues past this turn.
            state: (isNowCompleted
              ? { ...state, answerCount: countAnswers(session.messages, 1) }
              : state) as object,
            ...(isNowCompleted
              ? { status: 'COMPLETED', endedAt: new Date() }
              : {}),
          },
        }),
        ...(isProbeTurn
          ? []
          : [
              recordQuestionExposure({
                userId: opts.userId,
                questionId: targetQuestion.id,
              }),
            ]),
      ],
    );

    return {
      session: {
        ...updatedSession,
        config,
        state,
      },
      userMessage: userMsg,
      interviewerMessage: interviewerMsg,
      state,
      isCompleted: isNowCompleted,
    };
  } catch (error) {
    if (error instanceof ModelUnavailableError) {
      // ! Transient provider error (quota 429, overload 503, transport):
      // ! Do NOT fail the session or persist unresponded candidate turns.
      // ! Rethrow so the route handler can return 429/503 with Retry-After.
      throw error;
    }

    if (error instanceof ModelResponseError) {
      // ! An unusable response is retryable from the room, so the session stays
      // ! ACTIVE and the unresponded turn is NOT persisted — a FAILED session
      // ! rejects the next answer with NOT_ACTIVE and strands the user on a
      // ! Retry button that cannot work. Usage is still recorded: a blocked or
      // ! truncated response is billed even though it produced nothing.
      if (error.usage) {
        await prisma.session
          .update({
            where: { id: session.id, status: 'ACTIVE' },
            data: {
              tokensIn: { increment: error.usage.tokensIn },
              tokensOut: { increment: error.usage.tokensOut },
              costUsd: { increment: calculateCostUsd(model, error.usage) },
            },
          })
          .catch(() => undefined);
      }

      throw error;
    }

    // Persist candidate message and mark session failed on an unrecognised fault
    await prisma
      .$transaction([
        prisma.message.create({
          data: {
            sessionId: session.id,
            userId: opts.userId,
            role: 'USER',
            content,
            conceptId: answeredConceptId,
            tokensIn: 0,
            tokensOut: 0,
          },
        }),
        prisma.session.update({
          where: { id: session.id, status: 'ACTIVE' },
          data: {
            status: 'FAILED',
            endedAt: new Date(),
            // ! The path that needs this most: a session that died mid-turn is
            // ! exactly the abandoned shape the sweeper evaluates as partial,
            // ! and the room already promises the user as much.
            state: {
              ...state,
              answerCount: countAnswers(session.messages, 1),
            } as object,
          },
        }),
      ])
      .catch(() => undefined);

    throw error;
  }
}

/**
 * Ends an active interview session at the user's request ([[adr-0010]]).
 * Dispatches FINISH{MANUAL_END} and marks the session COMPLETED.
 *
 * Records how many substantive answers the session collected so the Evaluator
 * can later apply the partial-evaluation threshold. Nothing is evaluated here.
 */
export async function endInterviewSession(opts: {
  sessionId: string;
  userId: string;
}): Promise<{
  session: { id: string; status: string; endedAt: Date | null };
  state: InterviewState;
  answerCount: number;
}> {
  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  if (session.status !== 'ACTIVE') {
    throw new SessionError(
      'NOT_ACTIVE',
      `Cannot end a ${session.status} session`,
    );
  }

  const config = parseSessionConfig(session.config);
  const parsedState = parseInterviewState(session.state);
  const currentState =
    parsedState ??
    rehydrateInterviewState({
      config,
      messages: session.messages,
      seedQuestions: await resolveRehydrationQuestionPool(
        config.topic,
        session.messages,
      ),
      sessionStatus: session.status,
    });

  const state = next(currentState, { type: 'FINISH', reason: 'MANUAL_END' });
  const answerCount = countAnswers(session.messages);

  let updated;
  try {
    updated = await prisma.session.update({
      where: { id: session.id, status: 'ACTIVE' },
      data: {
        status: 'COMPLETED',
        endedAt: new Date(),
        state: { ...state, answerCount } as object,
      },
    });
  } catch (error) {
    // ! Losing the status guard race is the same situation as the pre-read
    // ! NOT_ACTIVE check, so it must reach the client as the same 409. Left
    // ! unmapped, Prisma's P2025 falls through to a generic 500 and the answer
    // ! depends on whether the concurrent end landed before or after the read.
    if (isRecordNotFound(error)) {
      throw new SessionError(
        'NOT_ACTIVE',
        'Session was already ended concurrently',
      );
    }
    throw error;
  }

  return { session: updated, state, answerCount };
}

// ! Every terminal write carries this, not just the manual end. Absent, it
// ! round-trips to undefined and the Evaluator's partial threshold never fires
// ! ([[adr-0010]]) — so a session that died after eight good answers looks like
// ! one with no evidence at all. `pending` covers the answer being persisted in
// ! the same transaction, which is not yet in the loaded messages.
function countAnswers(
  messages: Array<{ role: string }>,
  pending: number = 0,
): number {
  return messages.filter((m) => m.role === 'USER').length + pending;
}

// ! Narrowed structurally rather than with instanceof: the tests mock @/lib/db
// ! wholesale, so a Prisma error class imported here would never match what the
// ! mock throws, and the guard would pass while testing nothing.
function isRecordNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2025'
  );
}

/**
 * Records candidate answer against an active interview session.
 * Enforces parseSessionConfig on read to ensure configuration integrity.
 */
export async function recordCandidateAnswer(opts: {
  sessionId: string;
  userId: string;
  content: string;
}) {
  const content = opts.content.trim();
  if (!content) {
    throw new SessionError('EMPTY_CONTENT', 'Answer content cannot be empty');
  }

  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  if (session.status !== 'ACTIVE') {
    throw new SessionError(
      'NOT_ACTIVE',
      `Cannot record answer on ${session.status} session`,
    );
  }

  // Parse config on read to guarantee boundary integrity
  const config = parseSessionConfig(session.config);

  const message = await prisma.message.create({
    data: {
      sessionId: session.id,
      userId: opts.userId,
      role: 'USER',
      content,
      tokensIn: 0,
      tokensOut: 0,
    },
  });

  return {
    message,
    session,
    config,
  };
}

/**
 * Fetches an interview session with its messages and parsed config.
 */
export async function getSessionWithConfig(sessionId: string, userId: string) {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError('NOT_FOUND', `Session '${sessionId}' not found`);
  }

  if (session.userId !== userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  const parsedConfig = parseSessionConfig(session.config);

  return {
    ...session,
    config: parsedConfig,
  };
}

export interface RecordSpokenTurnOpts {
  sessionId: string;
  userId: string;
  userContent?: string;
  interviewerContent?: string;
}

export interface RecordSpokenTurnResult {
  isCompleted: boolean;
  userMessage: Message | null;
  interviewerMessage: Message | null;
  session: Session;
}

/**
 * Persists an already-completed spoken turn from Gemini Live to Postgres.
 * Advances state and message history without invoking the text interviewer LLM.
 */
export async function recordSpokenTurn(
  opts: RecordSpokenTurnOpts,
): Promise<RecordSpokenTurnResult> {
  const userContent = opts.userContent?.trim() || '';
  const interviewerContent = opts.interviewerContent?.trim() || '';

  if (!userContent && !interviewerContent) {
    throw new SessionError('EMPTY_CONTENT', 'Turn content cannot be empty');
  }

  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  if (session.status !== 'ACTIVE') {
    throw new SessionError(
      'NOT_ACTIVE',
      `Cannot record turn on ${session.status} session`,
    );
  }

  const config = parseSessionConfig(session.config);

  let state: InterviewState;
  const parsedState = parseInterviewState(session.state);
  if (parsedState) {
    state = parsedState;
  } else {
    const questionPool = await resolveRehydrationQuestionPool(
      config.topic,
      session.messages,
    );
    state = rehydrateInterviewState({
      config,
      messages: session.messages,
      seedQuestions: questionPool,
      sessionStatus: session.status,
    });
  }

  const answeredConceptId = state.currentQuestion.conceptId;

  if (userContent) {
    state = next(state, { type: 'CANDIDATE_ANSWER', content: userContent });
  }

  if (interviewerContent && !state.isCompleted) {
    state = next(state, {
      type: 'INTERVIEWER_PROBE',
      content: interviewerContent,
    });
  }

  const isCompleted =
    state.isCompleted ||
    state.phase === 'SCORING' ||
    state.turnCount >= state.config.turnCap;

  if (isCompleted && !state.isCompleted) {
    state = next(state, { type: 'FINISH', reason: 'TURN_CAP_REACHED' });
  }

  const txWrites = [];

  if (userContent) {
    txWrites.push(
      prisma.message.create({
        data: {
          sessionId: session.id,
          userId: opts.userId,
          role: 'USER',
          content: userContent,
          conceptId: answeredConceptId,
          tokensIn: 0,
          tokensOut: 0,
        },
      }),
    );
  }

  if (interviewerContent) {
    txWrites.push(
      prisma.message.create({
        data: {
          sessionId: session.id,
          userId: opts.userId,
          role: 'ASSISTANT',
          content: interviewerContent,
          conceptId: answeredConceptId,
          provider: 'gemini',
          model: 'gemini-3.8-live',
          tokensIn: 0,
          tokensOut: 0,
        },
      }),
    );
  }

  txWrites.push(
    prisma.session.update({
      where: { id: session.id, status: 'ACTIVE' },
      data: {
        status: isCompleted ? 'COMPLETED' : 'ACTIVE',
        transportLostAt: null,
        endedAt: isCompleted ? new Date() : null,
        state: {
          ...state,
          ...(isCompleted
            ? {
                answerCount: countAnswers(
                  session.messages,
                  userContent ? 1 : 0,
                ),
              }
            : {}),
        } as object,
      },
    }),
  );

  const results = await prisma.$transaction(txWrites);
  let idx = 0;
  const userMsg = userContent ? (results[idx++] as Message) : null;
  const interviewerMsg = interviewerContent
    ? (results[idx++] as Message)
    : null;
  const updatedSession = results[idx] as Session;

  return {
    isCompleted,
    userMessage: userMsg,
    interviewerMessage: interviewerMsg,
    session: updatedSession,
  };
}

/**
 * Ensures an active session has mode stamped as VOICE and clears any transportLostAt.
 * Used when a client connects to the voice room.
 */
export async function ensureVoiceSession(opts: {
  sessionId: string;
  userId: string;
}): Promise<Session> {
  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  if (session.status !== 'ACTIVE') {
    throw new SessionError('NOT_ACTIVE', 'Session is not active');
  }

  return prisma.session.update({
    where: { id: session.id },
    data: {
      mode: 'VOICE',
      transportLostAt: null,
    },
  });
}

/**
 * Records transport loss timestamp for an active voice interview session.
 * Called by the voice client when WebSocket connection drops.
 * Idempotent: updates transportLostAt to the provided/current time.
 */
export async function recordTransportLoss(opts: {
  sessionId: string;
  userId: string;
  lostAt?: Date;
}): Promise<{ sessionId: string; transportLostAt: Date }> {
  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  if (session.mode !== 'VOICE') {
    throw new SessionError(
      'INVALID_MODE',
      `Cannot record transport loss for ${session.mode} session`,
    );
  }

  if (session.status !== 'ACTIVE') {
    throw new SessionError(
      'NOT_ACTIVE',
      `Cannot record transport loss on ${session.status} session`,
    );
  }

  const lostAt = opts.lostAt ?? new Date();

  await prisma.session.update({
    where: { id: session.id },
    data: { transportLostAt: lostAt },
  });

  return { sessionId: session.id, transportLostAt: lostAt };
}

export interface ResumeInterviewSessionResult {
  session: {
    id: string;
    userId: string;
    type: string;
    status: string;
    mode: string;
    resumable: boolean;
    config: SessionConfig;
    state: InterviewState;
  };
  messages: Array<{
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    createdAt: Date;
  }>;
}

/**
 * Resumes an abandoned voice interview session ([[adr-0010]]).
 *
 * Validates:
 * - Session must exist and belong to user
 * - Session status must be ABANDONED and resumable must be true
 *
 * Action:
 * - Flips status to ACTIVE, clears transportLostAt, sets resumable to false
 * - Rehydrates interview state from session.state or messages
 * - Clears any pending/completed ReportJob and partial Report so session can complete cleanly
 * - Returns the active session state and existing transcript
 */
export async function resumeInterviewSession(opts: {
  sessionId: string;
  userId: string;
}): Promise<ResumeInterviewSessionResult> {
  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!session || session.type === 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  if (session.status !== 'ABANDONED' || !session.resumable) {
    throw new SessionError(
      'NOT_RESUMABLE',
      `Session '${opts.sessionId}' cannot be resumed (status: ${session.status}, resumable: ${session.resumable})`,
    );
  }

  const config = parseSessionConfig(session.config);
  const parsedState = parseInterviewState(session.state);
  // Reconstruct active state: if stored state was marked completed (e.g. by ABANDON),
  // rehydrate from transcript messages to preserve the exact mid-interview phase (ASKING, PROBING, etc.)
  const activeState =
    parsedState && !parsedState.isCompleted && parsedState.phase !== 'SCORING'
      ? parsedState
      : rehydrateInterviewState({
          config,
          messages: session.messages,
          seedQuestions: await resolveRehydrationQuestionPool(
            config.topic,
            session.messages,
          ),
          sessionStatus: 'ACTIVE',
        });

  const [updatedSession] = await prisma.$transaction([
    prisma.session.update({
      where: { id: session.id },
      data: {
        status: 'ACTIVE',
        transportLostAt: null,
        resumable: false,
        endedAt: null,
        state: activeState as object,
      },
    }),
    prisma.reportJob.deleteMany({
      where: { sessionId: session.id },
    }),
    prisma.report.deleteMany({
      where: { sessionId: session.id },
    }),
  ]);

  return {
    session: {
      id: updatedSession.id,
      userId: updatedSession.userId,
      type: updatedSession.type,
      status: updatedSession.status,
      mode: updatedSession.mode,
      resumable: updatedSession.resumable,
      config,
      state: activeState,
    },
    messages: session.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      conceptId: m.conceptId,
      createdAt: m.createdAt,
    })),
  };
}
