import { prisma } from '@/lib/db';
import type { LanguageModel } from '@/lib/model/types';
import { evaluateSession } from './evaluator';

export const DEFAULT_LOCK_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_SWEEP_BATCH_SIZE = 3;
export const MAX_JOB_ATTEMPTS = 3;

export interface SweepOptions {
  lockTimeoutMs?: number;
  batchSize?: number;
  modelOverride?: LanguageModel;
  signal?: AbortSignal;
}

export interface SweepResult {
  sweptCount: number;
  completedCount: number;
  failedCount: number;
  errors: Array<{ jobId: string; error: string }>;
}

/**
 * Enqueues a ReportJob in PENDING status for a completed interview session.
 * Idempotent: does not overwrite a COMPLETED, PROCESSING, or PENDING job.
 *
 * ! ADR-0008: Written PENDING when interview ends; no external queue runner.
 */
export async function enqueueReportJob(sessionId: string, userId?: string) {
  const existing = await prisma.reportJob.findUnique({
    where: { sessionId },
  });

  if (
    existing &&
    (existing.status === 'COMPLETED' ||
      existing.status === 'PROCESSING' ||
      existing.status === 'PENDING')
  ) {
    return existing;
  }

  let resolvedUserId = userId;
  if (!resolvedUserId) {
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });
    if (!session) {
      throw new Error(`Session '${sessionId}' not found`);
    }
    resolvedUserId = session.userId;
  }

  return prisma.reportJob.upsert({
    where: { sessionId },
    create: {
      sessionId,
      userId: resolvedUserId,
      status: 'PENDING',
      attempts: 0,
    },
    update: {
      status: 'PENDING',
      lastError: null,
      lockedAt: null,
    },
  });
}

/**
 * Processes an individual ReportJob: acquires an atomic lock, runs evaluateSession,
 * and updates status to COMPLETED or PENDING (for retry) / FAILED.
 */
export async function processReportJob(
  jobId: string,
  opts?: {
    modelOverride?: LanguageModel;
    signal?: AbortSignal;
    lockTimeoutMs?: number;
  },
) {
  const now = new Date();
  const lockTimeoutMs = opts?.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const cutoff = new Date(now.getTime() - lockTimeoutMs);

  // Acquire processing lock atomically to prevent concurrent double-processing
  const lock = await prisma.reportJob.updateMany({
    where: {
      id: jobId,
      OR: [
        { status: 'PENDING' },
        {
          status: 'PROCESSING',
          lockedAt: { lt: cutoff },
        },
      ],
    },
    data: {
      status: 'PROCESSING',
      lockedAt: now,
      attempts: { increment: 1 },
    },
  });

  if (lock.count === 0) {
    const current = await prisma.reportJob.findUnique({
      where: { id: jobId },
    });
    if (!current) {
      throw new Error(`ReportJob '${jobId}' not found`);
    }
    return current;
  }

  const job = await prisma.reportJob.findUnique({
    where: { id: jobId },
  });

  if (!job) {
    throw new Error(`ReportJob '${jobId}' not found`);
  }

  try {
    await evaluateSession({
      sessionId: job.sessionId,
      modelOverride: opts?.modelOverride,
      signal: opts?.signal,
    });

    return await prisma.reportJob.update({
      where: { id: jobId },
      data: {
        status: 'COMPLETED',
        lastError: null,
        lockedAt: null,
      },
    });
  } catch (error) {
    // Guard: check if report was created by a concurrent worker before failing
    const existingReport = await prisma.report.findUnique({
      where: { sessionId: job.sessionId },
    });
    if (existingReport) {
      return await prisma.reportJob.update({
        where: { id: jobId },
        data: {
          status: 'COMPLETED',
          lastError: null,
          lockedAt: null,
        },
      });
    }

    const latestJob = await prisma.reportJob.findUnique({
      where: { id: jobId },
    });
    const attempts = latestJob?.attempts ?? job.attempts;
    const errorMsg = error instanceof Error ? error.message : String(error);
    const isTerminal =
      attempts >= MAX_JOB_ATTEMPTS ||
      errorMsg.includes('Evaluator failed after 1 retry');

    return await prisma.reportJob.update({
      where: { id: jobId },
      data: {
        status: isTerminal ? 'FAILED' : 'PENDING',
        lastError: errorMsg,
        lockedAt: null,
      },
    });
  }
}

/**
 * Cron sweep recovering orphaned PENDING jobs or stuck PROCESSING jobs whose
 * lock has expired (e.g. server deploy, container crash, or timeout).
 *
 * ! ADR-0008: Cron sweep serves as safety net for the hand-rolled job path.
 */
export async function sweepReportJobs(
  opts?: SweepOptions,
): Promise<SweepResult> {
  const lockTimeoutMs = opts?.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const batchSize = opts?.batchSize ?? DEFAULT_SWEEP_BATCH_SIZE;
  const cutoff = new Date(Date.now() - lockTimeoutMs);

  // Terminate any expired PROCESSING jobs that exceeded MAX_JOB_ATTEMPTS
  await prisma.reportJob.updateMany({
    where: {
      status: 'PROCESSING',
      lockedAt: { lt: cutoff },
      attempts: { gte: MAX_JOB_ATTEMPTS },
    },
    data: {
      status: 'FAILED',
      lastError:
        'Job exceeded maximum processing attempts during lock recovery',
      lockedAt: null,
    },
  });

  // Find candidate jobs needing processing or recovery
  const jobsToSweep = await prisma.reportJob.findMany({
    where: {
      attempts: { lt: MAX_JOB_ATTEMPTS },
      OR: [
        { status: 'PENDING' },
        {
          status: 'PROCESSING',
          lockedAt: { lt: cutoff },
        },
      ],
    },
    orderBy: { createdAt: 'asc' },
    take: batchSize,
  });

  let completedCount = 0;
  let failedCount = 0;
  const errors: Array<{ jobId: string; error: string }> = [];

  for (const job of jobsToSweep) {
    if (opts?.signal?.aborted) {
      break;
    }

    try {
      const processed = await processReportJob(job.id, {
        modelOverride: opts?.modelOverride,
        signal: opts?.signal,
        lockTimeoutMs,
      });

      if (processed?.status === 'COMPLETED') {
        completedCount++;
      } else {
        failedCount++;
        if (processed?.lastError) {
          errors.push({ jobId: job.id, error: processed.lastError });
        }
      }
    } catch (err) {
      failedCount++;
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ jobId: job.id, error: msg });
    }
  }

  return {
    sweptCount: jobsToSweep.length,
    completedCount,
    failedCount,
    errors,
  };
}
