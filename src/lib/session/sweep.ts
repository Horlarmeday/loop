import { prisma } from '@/lib/db';
import {
  TEXT_ABANDONMENT_WINDOW_MS,
  VOICE_ABANDONMENT_WINDOW_MS,
  MIN_SUBSTANTIVE_ANSWERS,
  countSubstantiveAnswers,
  isSessionAbandoned,
} from '@/lib/session/abandonment';
import { enqueueReportJob } from '@/lib/evaluator/jobs';
import { next, parseInterviewState } from '@/lib/interview/machine';

export interface SweepAbandonedSessionsOptions {
  signal?: AbortSignal;
  batchSize?: number;
  lockTimeoutMs?: number;
}

export interface SweepAbandonedSessionsResult {
  sweptCount: number;
  evaluatedCount: number;
  errors: string[];
}

/**
 * Sweeps ACTIVE sessions that have been abandoned by the user.
 *
 * - Text sessions are considered abandoned if no messages have been sent within TEXT_ABANDONMENT_WINDOW_MS.
 * - Voice sessions are considered abandoned if the transport has been lost for VOICE_ABANDONMENT_WINDOW_MS.
 */
export async function sweepAbandonedSessions(
  opts?: SweepAbandonedSessionsOptions,
): Promise<SweepAbandonedSessionsResult> {
  const batchSize = opts?.batchSize ?? 50;
  const now = new Date();

  const textCutoff = new Date(now.getTime() - TEXT_ABANDONMENT_WINDOW_MS);
  const voiceCutoff = new Date(now.getTime() - VOICE_ABANDONMENT_WINDOW_MS);

  // 1. Query ACTIVE sessions that should be abandoned
  const candidates = await prisma.session.findMany({
    where: {
      status: 'ACTIVE',
      OR: [
        {
          mode: 'TEXT',
          updatedAt: { lt: textCutoff },
        },
        {
          mode: 'VOICE',
          OR: [
            {
              transportLostAt: {
                not: null,
                lt: voiceCutoff,
              },
            },
            {
              transportLostAt: null,
              updatedAt: { lt: textCutoff },
            },
          ],
        },
      ],
    },
    include: {
      messages: {
        select: { role: true, content: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      },
    },
    take: batchSize,
  });

  let sweptCount = 0;
  let evaluatedCount = 0;
  const errors: string[] = [];

  for (const session of candidates) {
    if (opts?.signal?.aborted) {
      break;
    }

    try {
      const lastMessage =
        session.messages.length > 0 ? session.messages[0] : null;
      const lastMessageAt = lastMessage?.createdAt ?? null;

      // If a voice session has messages created AFTER transportLostAt, the user recovered connection
      if (
        session.mode === 'VOICE' &&
        session.transportLostAt &&
        lastMessageAt &&
        lastMessageAt > session.transportLostAt
      ) {
        await prisma.session.update({
          where: { id: session.id },
          data: { transportLostAt: null },
        });
        continue;
      }

      const checkResult = isSessionAbandoned(
        {
          status: session.status,
          mode: session.mode,
          transportLostAt: session.transportLostAt,
          lastMessageAt,
          startedAt: session.startedAt,
          updatedAt: session.updatedAt,
        },
        now,
      );

      if (!checkResult.abandoned) {
        continue;
      }

      // LESSON sessions have no interview state machine and no ReportJob
      if ((session as { type?: string }).type === 'LESSON') {
        await prisma.session.update({
          where: { id: session.id },
          data: {
            status: 'ABANDONED',
            endedAt: now,
            resumable: false,
          },
        });
        sweptCount++;
        continue;
      }

      // 2. Load session.state and transition via state machine if present
      const state = parseInterviewState(session.state);
      const stateAnswerCount = state?.answerCount ?? null;
      const abandonedState = state ? next(state, { type: 'ABANDON' }) : null;

      // Fall back to counting USER messages with countSubstantiveAnswers if state is missing
      const answersCount = countSubstantiveAnswers({
        stateAnswerCount,
        messages: session.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });

      if (answersCount >= MIN_SUBSTANTIVE_ANSWERS) {
        await enqueueReportJob(session.id, session.userId);
        evaluatedCount++;
      }

      // Mark status = 'ABANDONED', write endedAt = now(), write resumable, transition state machine
      await prisma.session.update({
        where: { id: session.id },
        data: {
          status: 'ABANDONED',
          endedAt: now,
          resumable: checkResult.resumable,
          ...(abandonedState ? { state: abandonedState as object } : {}),
        },
      });

      sweptCount++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`Session ${session.id}: ${msg}`);
    }
  }

  return { sweptCount, evaluatedCount, errors };
}
