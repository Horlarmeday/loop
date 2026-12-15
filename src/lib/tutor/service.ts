import type { Concept, Prisma } from '@prisma/client';
import {
  getConcept,
  getConceptsByTopic,
  getFallbackRootPath,
  getLessonPath,
} from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import { getModel } from '@/lib/model';
import { calculateCostUsd } from '@/lib/model/pricing';
import {
  createModelTimeoutSignal,
  isTimeoutError,
  ModelResponseError,
  ModelUnavailableError,
  type ChatMessage,
  type LanguageModel,
  type TokenUsage,
} from '@/lib/model/types';
import {
  buildTutorProficiencyUpsert,
  getUserProficiencies,
} from '@/lib/proficiency';
import {
  getAvailableQuestionForConcept,
  recordQuestionExposure,
} from '@/lib/questions';
import { SessionError } from '@/lib/session/errors';
import { gradeArticulation, gradeQuizAnswer, TutorGraderError } from './grader';
import {
  initLessonState,
  parseLessonState,
  selectStartingMode,
  stepLesson,
  willAdvanceToNextConcept,
} from './machine';
import { assembleTutorPrompt } from './prompt';
import {
  DEFAULT_LESSON_MAX_CONCEPTS,
  DEFAULT_LESSON_TURN_CAP,
  TutorStateError,
  lessonConfigInputSchema,
  lessonConfigSchema,
  type ArticulationGrade,
  type LessonConfig,
  type LessonConfigInput,
  type LessonPathItem,
  type LessonQuestion,
  type LessonRecap,
  type LessonState,
  type QuizGrade,
} from './types';

export type GradedTurnPayload =
  | { kind: 'articulation'; result: ArticulationGrade }
  | { kind: 'quiz'; result: QuizGrade };

export interface CreateLessonSessionResult {
  session: {
    id: string;
    userId: string;
    type: string;
    status: string;
    mode: string;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    config: LessonConfig;
    state: LessonState;
  };
  tutorMessage: {
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    createdAt: Date;
  };
}

export interface AdvanceLessonSessionResult {
  session: {
    id: string;
    userId: string;
    type: string;
    status: string;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    config: LessonConfig;
    state: LessonState;
  };
  userMessage: {
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    createdAt: Date;
  };
  tutorMessage: {
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    createdAt: Date;
  };
  state: LessonState;
  grade: GradedTurnPayload;
  isCompleted: boolean;
}

function toLessonQuestion(q: {
  id: string;
  conceptId: string;
  prompt: string;
  modelAnswer: string;
  approved: boolean;
}): LessonQuestion {
  return {
    id: q.id,
    conceptId: q.conceptId,
    prompt: q.prompt,
    modelAnswer: q.modelAnswer,
    approved: q.approved,
  };
}

async function consumeStream(
  model: LanguageModel,
  opts: {
    system: string;
    messages: ChatMessage[];
    temperature: number;
    signal: AbortSignal;
    onDelta: (chunk: string) => void | Promise<void>;
  },
): Promise<{ text: string; usage: TokenUsage | null }> {
  const iterator = model
    .stream({
      system: opts.system,
      messages: opts.messages,
      temperature: opts.temperature,
      signal: opts.signal,
    })
    [Symbol.asyncIterator]();

  const chunks: string[] = [];
  let usage: TokenUsage | null = null;

  // ! Explicit .next() loop: `for await` discards an AsyncGenerator's return value,
  // ! which is where LanguageModel.stream carries final TokenUsage.
  while (true) {
    const step = await iterator.next();
    if (step.done) {
      usage = step.value ?? null;
      break;
    }
    if (step.value) {
      chunks.push(step.value);
      await opts.onDelta(step.value);
    }
  }

  return { text: chunks.join(''), usage };
}

function isRecordNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2025'
  );
}

/**
 * Starts a Tutor lesson session:
 * - Resolves either a single concept drill (`conceptId`) or a dependency-ordered
 *   path targeting the user's lowest-scoring assessed concepts (`topicId`),
 *   falling back to root concepts only when 0 concepts in the topic are assessed.
 * - Branches per concept on proficiency (`ARTICULATE` vs `EXPLAIN`).
 * - Generates the opening tutor turn and atomically records exposure & spend.
 */
export async function createLessonSession(opts: {
  userId: string;
  input: LessonConfigInput;
  signal?: AbortSignal;
}): Promise<CreateLessonSessionResult> {
  const parsedInput = lessonConfigInputSchema.parse(opts.input);
  const maxConcepts = parsedInput.maxConcepts ?? DEFAULT_LESSON_MAX_CONCEPTS;
  const turnCap = parsedInput.turnCap ?? DEFAULT_LESSON_TURN_CAP;

  let resolvedTopicId: string;
  let pathConcepts: Concept[];

  if (parsedInput.conceptId) {
    const concept = await getConcept(parsedInput.conceptId);
    if (!concept) {
      throw new SessionError(
        'UNKNOWN_CONCEPT',
        `Concept '${parsedInput.conceptId}' not found`,
      );
    }
    if (parsedInput.topicId && concept.topicId !== parsedInput.topicId) {
      throw new SessionError(
        'UNKNOWN_TOPIC',
        `Concept '${parsedInput.conceptId}' does not belong to topic '${parsedInput.topicId}'`,
      );
    }
    resolvedTopicId = concept.topicId;
    pathConcepts = [concept];
  } else {
    resolvedTopicId = parsedInput.topicId!;
    const topicConcepts = await getConceptsByTopic(resolvedTopicId);
    if (topicConcepts.length === 0) {
      throw new SessionError(
        'UNKNOWN_TOPIC',
        `No concepts found for topic '${resolvedTopicId}'`,
      );
    }

    const topicProficiencies = await getUserProficiencies(
      opts.userId,
      topicConcepts.map((c) => c.id),
    );

    const planned = getLessonPath(topicConcepts, topicProficiencies, {
      maxConcepts,
    });
    const chosen =
      planned.length > 0
        ? planned
        : getFallbackRootPath(topicConcepts, { maxConcepts });

    const byId = new Map(topicConcepts.map((c) => [c.id, c]));
    pathConcepts = chosen
      .map((c) => byId.get(c.id))
      .filter((c): c is Concept => Boolean(c));
  }

  const profRows = await getUserProficiencies(
    opts.userId,
    pathConcepts.map((c) => c.id),
  );
  const profByConcept = new Map(profRows.map((p) => [p.conceptId, p]));

  const path: LessonPathItem[] = pathConcepts.map((c) => {
    const prof = profByConcept.get(c.id);
    const initialAssessed = prof?.assessed ?? false;
    const initialScore = initialAssessed ? prof!.score : null;
    return {
      conceptId: c.id,
      title: c.title,
      summary: c.summary,
      startingMode: selectStartingMode(prof),
      initialAssessed,
      initialScore,
    };
  });

  const config = lessonConfigSchema.parse({
    topicId: resolvedTopicId,
    ...(parsedInput.conceptId ? { conceptId: parsedInput.conceptId } : {}),
    maxConcepts,
    turnCap,
  });

  const firstDbQuestion = await getAvailableQuestionForConcept(
    path[0].conceptId,
    {
      userId: opts.userId,
      kind: 'QUIZ',
      signal: opts.signal,
    },
  );
  const firstQuestion = toLessonQuestion(firstDbQuestion);

  const { state, directive } = initLessonState({
    config,
    path,
    currentQuestion: firstQuestion,
  });

  const session = await prisma.session.create({
    data: {
      userId: opts.userId,
      type: 'LESSON',
      status: 'ACTIVE',
      mode: 'TEXT',
      config: config as object,
      state: state as object,
      practice: false,
      baseline: false,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
    },
  });

  const model = getModel('tutor');
  const tutorSignal = createModelTimeoutSignal(model.provider, opts.signal);
  const { system, messages } = assembleTutorPrompt({
    state,
    transcript: [],
    directive,
  });

  try {
    const { text, usage } = await model.generate({
      system,
      messages,
      temperature: 0.7,
      signal: tutorSignal,
    });

    const tokensIn = usage?.tokensIn ?? 0;
    const tokensOut = usage?.tokensOut ?? 0;
    const cost = calculateCostUsd(model, usage);

    const [tutorMessage, updatedSession] = await prisma.$transaction([
      prisma.message.create({
        data: {
          sessionId: session.id,
          userId: opts.userId,
          role: 'ASSISTANT',
          content: text,
          conceptId: path[0].conceptId,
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
        questionId: firstQuestion.id,
      }),
    ]);

    return {
      session: {
        ...updatedSession,
        config,
        state,
      },
      tutorMessage,
    };
  } catch (error) {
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

export async function getLessonSession(opts: {
  sessionId: string;
  userId: string;
}) {
  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!session || session.type !== 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Lesson session '${opts.sessionId}' not found`,
    );
  }

  if (session.userId !== opts.userId) {
    throw new SessionError('FORBIDDEN', 'Unauthorized access to session');
  }

  const state = parseLessonState(session.state);
  if (!state) {
    throw new TutorStateError(
      `Lesson session '${opts.sessionId}' has invalid or missing state`,
      { code: 'INVALID_TRANSITION' },
    );
  }

  return { session, state };
}

/**
 * Advances an active Tutor lesson session by grading the user's answer
 * (articulation or check-in quiz), stepping the state machine, generating or
 * streaming the next tutor response, and committing messages, proficiency delta,
 * question exposure, and spend in one transaction.
 */
export async function advanceLessonSession(opts: {
  sessionId: string;
  userId: string;
  content: string;
  signal?: AbortSignal;
  onGrade?: (grade: GradedTurnPayload) => void | Promise<void>;
  onDelta?: (chunk: string) => void | Promise<void>;
}): Promise<AdvanceLessonSessionResult> {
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

  if (!session || session.type !== 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Lesson session '${opts.sessionId}' not found`,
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

  const state = parseLessonState(session.state);
  if (!state) {
    throw new TutorStateError(
      `Lesson session '${opts.sessionId}' has invalid or missing state`,
      { code: 'INVALID_TRANSITION' },
    );
  }

  if (state.isCompleted || state.phase === 'RECAP') {
    throw new SessionError('NOT_ACTIVE', 'Lesson session is already completed');
  }

  const currentConcept = state.path[state.conceptIndex];

  let graderTokensIn = 0;
  let graderTokensOut = 0;
  let graderCostUsd = 0;

  let gradePayload: GradedTurnPayload;
  let needsNextQuestion: boolean;
  let eventForMachine: Parameters<typeof stepLesson>[1];

  const isArticulationPhase =
    state.phase === 'ARTICULATING' || state.phase === 'REFINING';

  const graderModel = getModel('grader');
  const graderSignal = createModelTimeoutSignal(
    graderModel.provider,
    opts.signal,
  );

  try {
    if (isArticulationPhase) {
      const graded = await gradeArticulation({
        concept: currentConcept,
        referenceAnswer: state.currentQuestion.modelAnswer,
        userArticulation: content,
        modelOverride: graderModel,
        signal: graderSignal,
      });
      graderTokensIn = graded.tokensIn;
      graderTokensOut = graded.tokensOut;
      graderCostUsd = graded.costUsd;
      gradePayload = { kind: 'articulation', result: graded.grade };
      needsNextQuestion = willAdvanceToNextConcept(state, {
        kind: 'articulation',
        grade: graded.grade,
      });
      eventForMachine = {
        type: 'ARTICULATION_GRADED',
        grade: graded.grade,
      };
    } else {
      const graded = await gradeQuizAnswer({
        concept: currentConcept,
        questionPrompt: state.currentQuestion.prompt,
        modelAnswer: state.currentQuestion.modelAnswer,
        userAnswer: content,
        modelOverride: graderModel,
        signal: graderSignal,
      });
      graderTokensIn = graded.tokensIn;
      graderTokensOut = graded.tokensOut;
      graderCostUsd = graded.costUsd;
      gradePayload = { kind: 'quiz', result: graded.grade };
      needsNextQuestion = willAdvanceToNextConcept(state, {
        kind: 'quiz',
        grade: graded.grade,
      });
      eventForMachine = {
        type: 'QUIZ_GRADED',
        grade: graded.grade,
      };
    }
  } catch (error) {
    if (error instanceof TutorGraderError) {
      if (error.tokensIn > 0 || error.tokensOut > 0) {
        await prisma.session
          .update({
            where: { id: session.id, status: 'ACTIVE' },
            data: {
              tokensIn: { increment: error.tokensIn },
              tokensOut: { increment: error.tokensOut },
              costUsd: { increment: error.costUsd },
            },
          })
          .catch(() => undefined);
      }
      throw error;
    }

    if (error instanceof ModelResponseError) {
      if (error.usage) {
        await prisma.session
          .update({
            where: { id: session.id, status: 'ACTIVE' },
            data: {
              tokensIn: { increment: error.usage.tokensIn },
              tokensOut: { increment: error.usage.tokensOut },
              costUsd: {
                increment: calculateCostUsd(graderModel, error.usage),
              },
            },
          })
          .catch(() => undefined);
      }
      throw error;
    }

    throw error;
  }

  if (opts.onGrade) {
    await opts.onGrade(gradePayload);
  }

  const tutorModel = getModel('tutor');

  try {
    let nextQuestion: LessonQuestion | undefined;
    if (needsNextQuestion) {
      const nextConcept = state.path[state.conceptIndex + 1];
      const dbNextQ = await getAvailableQuestionForConcept(
        nextConcept.conceptId,
        {
          userId: opts.userId,
          kind: 'QUIZ',
          excludeQuestionIds: state.askedQuestionIds,
          signal: opts.signal,
        },
      );
      nextQuestion = toLessonQuestion(dbNextQ);
      eventForMachine = {
        ...eventForMachine,
        nextQuestion,
      };
    }

    const stepped = stepLesson(state, eventForMachine);
    let nextState = stepped.state;
    const { directive, proficiencyAction } = stepped;

    const proficiencyUpsert = proficiencyAction
      ? await buildTutorProficiencyUpsert(prisma, {
          userId: opts.userId,
          conceptId: proficiencyAction.conceptId,
          sessionId: session.id,
          practice: Boolean(session.practice),
          summary: gradePayload.result.summary,
          outcome:
            proficiencyAction.outcome.kind === 'quiz'
              ? {
                  ...proficiencyAction.outcome,
                  isApproved: proficiencyAction.isApproved,
                }
              : {
                  ...proficiencyAction.outcome,
                  isApproved: proficiencyAction.isApproved,
                },
        })
      : null;

    if (proficiencyUpsert && nextState.results.length > 0) {
      const lastIdx = nextState.results.length - 1;
      const lastResult = nextState.results[lastIdx];
      if (lastResult.conceptId === proficiencyAction?.conceptId) {
        const updatedResults = [...nextState.results];
        updatedResults[lastIdx] = {
          ...lastResult,
          proficiencyDelta: proficiencyUpsert.delta,
        };
        nextState = { ...nextState, results: updatedResults };
      }
    }

    const transcript: ChatMessage[] = [
      ...session.messages
        .filter((m) => m.role === 'ASSISTANT' || m.role === 'USER')
        .map((m) => ({
          role: (m.role === 'ASSISTANT' ? 'assistant' : 'user') as
            'assistant' | 'user',
          content: m.content,
        })),
      { role: 'user', content },
    ];

    const { system, messages } = assembleTutorPrompt({
      state: nextState,
      transcript,
      directive,
    });

    const tutorSignal = createModelTimeoutSignal(
      tutorModel.provider,
      opts.signal,
    );

    const tutorResponse = opts.onDelta
      ? await consumeStream(tutorModel, {
          system,
          messages,
          temperature: 0.7,
          signal: tutorSignal,
          onDelta: opts.onDelta,
        })
      : await tutorModel.generate({
          system,
          messages,
          temperature: 0.7,
          signal: tutorSignal,
        });

    const tutorTokensIn = tutorResponse.usage?.tokensIn ?? 0;
    const tutorTokensOut = tutorResponse.usage?.tokensOut ?? 0;
    const tutorCostUsd = calculateCostUsd(tutorModel, tutorResponse.usage);

    const totalTokensIn = graderTokensIn + tutorTokensIn;
    const totalTokensOut = graderTokensOut + tutorTokensOut;
    const totalCostUsd = graderCostUsd + tutorCostUsd;

    const activeConceptAfter =
      nextState.path[nextState.conceptIndex] ?? currentConcept;

    const tailOps: Prisma.PrismaPromise<unknown>[] = [
      ...(proficiencyUpsert ? proficiencyUpsert.operations : []),
      ...(nextQuestion
        ? [
            recordQuestionExposure({
              userId: opts.userId,
              questionId: nextQuestion.id,
            }),
          ]
        : []),
    ];

    const [userMessage, tutorMessage, updatedSession] =
      await prisma.$transaction([
        prisma.message.create({
          data: {
            sessionId: session.id,
            userId: opts.userId,
            role: 'USER',
            content,
            conceptId: currentConcept.conceptId,
            tokensIn: 0,
            tokensOut: 0,
          },
        }),
        prisma.message.create({
          data: {
            sessionId: session.id,
            userId: opts.userId,
            role: 'ASSISTANT',
            content: tutorResponse.text,
            conceptId: activeConceptAfter.conceptId,
            provider: tutorModel.provider,
            model: tutorModel.model,
            tokensIn: tutorTokensIn,
            tokensOut: tutorTokensOut,
          },
        }),
        prisma.session.update({
          where: { id: session.id, status: 'ACTIVE' },
          data: {
            tokensIn: { increment: totalTokensIn },
            tokensOut: { increment: totalTokensOut },
            costUsd: { increment: totalCostUsd },
            state: nextState as object,
            ...(nextState.isCompleted
              ? { status: 'COMPLETED', endedAt: new Date() }
              : {}),
          },
        }),
        ...tailOps,
      ]);

    return {
      session: {
        ...updatedSession,
        config: nextState.config,
        state: nextState,
      },
      userMessage,
      tutorMessage,
      state: nextState,
      grade: gradePayload,
      isCompleted: nextState.isCompleted,
    };
  } catch (error) {
    if (error instanceof ModelUnavailableError || isTimeoutError(error)) {
      if (graderTokensIn > 0 || graderTokensOut > 0) {
        await prisma.session
          .update({
            where: { id: session.id, status: 'ACTIVE' },
            data: {
              tokensIn: { increment: graderTokensIn },
              tokensOut: { increment: graderTokensOut },
              costUsd: { increment: graderCostUsd },
            },
          })
          .catch(() => undefined);
      }
      throw error;
    }

    if (error instanceof ModelResponseError) {
      const failedIn = graderTokensIn + (error.usage?.tokensIn ?? 0);
      const failedOut = graderTokensOut + (error.usage?.tokensOut ?? 0);
      const failedCost =
        graderCostUsd + calculateCostUsd(tutorModel, error.usage);

      if (failedIn > 0 || failedOut > 0) {
        await prisma.session
          .update({
            where: { id: session.id, status: 'ACTIVE' },
            data: {
              tokensIn: { increment: failedIn },
              tokensOut: { increment: failedOut },
              costUsd: { increment: failedCost },
            },
          })
          .catch(() => undefined);
      }
      throw error;
    }

    await prisma
      .$transaction([
        prisma.message.create({
          data: {
            sessionId: session.id,
            userId: opts.userId,
            role: 'USER',
            content,
            conceptId: currentConcept.conceptId,
            tokensIn: 0,
            tokensOut: 0,
          },
        }),
        prisma.session.update({
          where: { id: session.id, status: 'ACTIVE' },
          data: {
            status: 'FAILED',
            endedAt: new Date(),
            ...(graderTokensIn > 0 || graderTokensOut > 0
              ? {
                  tokensIn: { increment: graderTokensIn },
                  tokensOut: { increment: graderTokensOut },
                  costUsd: { increment: graderCostUsd },
                }
              : {}),
          },
        }),
      ])
      .catch(() => undefined);

    throw error;
  }
}

/**
 * Ends an active Tutor lesson session manually and produces the end-of-lesson recap.
 * Does NOT enqueue an Interview ReportJob.
 */
export async function endLessonSession(opts: {
  sessionId: string;
  userId: string;
}): Promise<{
  session: { id: string; status: string; endedAt: Date | null };
  state: LessonState;
  recap: LessonRecap;
}> {
  const session = await prisma.session.findUnique({
    where: { id: opts.sessionId },
  });

  if (!session || session.type !== 'LESSON') {
    throw new SessionError(
      'NOT_FOUND',
      `Lesson session '${opts.sessionId}' not found`,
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

  const state = parseLessonState(session.state);
  if (!state) {
    throw new TutorStateError(
      `Lesson session '${opts.sessionId}' has invalid or missing state`,
      { code: 'INVALID_TRANSITION' },
    );
  }

  const { state: nextState } = stepLesson(state, { type: 'MANUAL_END' });

  try {
    const updated = await prisma.session.update({
      where: { id: session.id, status: 'ACTIVE' },
      data: {
        status: 'COMPLETED',
        endedAt: new Date(),
        state: nextState as object,
      },
    });

    return {
      session: updated,
      state: nextState,
      recap: nextState.recap!,
    };
  } catch (error) {
    if (isRecordNotFound(error)) {
      throw new SessionError(
        'NOT_ACTIVE',
        'Session was already ended concurrently',
      );
    }
    throw error;
  }
}
