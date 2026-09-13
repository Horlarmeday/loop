import { prisma } from '@/lib/db';
import { getModel } from '@/lib/model';
import { calculateCostUsd } from '@/lib/model/pricing';
import { ModelResponseError } from '@/lib/model/types';
import {
  createSessionConfig,
  parseSessionConfig,
  SessionError,
  type SessionConfig,
  type SessionConfigInput,
} from '@/lib/session';
import { assembleInterviewerPrompt } from './prompt';
import { getSeedQuestion, type SeedQuestion } from './questions';

const MODEL_TIMEOUT_MS = 30_000;

export interface CreateInterviewSessionResult {
  session: {
    id: string;
    userId: string;
    type: string;
    status: string;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    practice: boolean;
    config: SessionConfig;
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

/**
 * Creates an interview Session with validated config and runs the opening interviewer turn.
 * Difficulty is system-owned ([[adr-0009]]) and defaulted to 3.
 * Concept binding is established on the first generated question.
 * Tokens accumulate on the Session.
 */
export async function createInterviewSession(opts: {
  userId: string;
  input: SessionConfigInput;
  signal?: AbortSignal;
}): Promise<CreateInterviewSessionResult> {
  const config = createSessionConfig(opts.input);
  const question = getSeedQuestion(config.topic);

  const session = await prisma.session.create({
    data: {
      userId: opts.userId,
      type: 'INTERVIEW',
      status: 'ACTIVE',
      config: config as object,
      practice: config.practice,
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

  // ! Hold the timeout signal: AbortSignal.any does not keep it reachable, and
  // ! a collected timeout never fires.
  const timeout = AbortSignal.timeout(MODEL_TIMEOUT_MS);
  const signal = opts.signal
    ? AbortSignal.any([opts.signal, timeout])
    : timeout;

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

    // ! One transaction: the turn is billed the moment the model answers, so
    // ! persisting the message without accumulating its spend would lose it.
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
    ]);

    return {
      session: {
        ...updatedSession,
        config: parseSessionConfig(updatedSession.config),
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

  if (!session) {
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

  if (!session) {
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
