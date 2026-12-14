import { prisma } from '@/lib/db';
import { getTopicVerdict, type DbClient } from '@/lib/verdict/service';
import type { Prisma } from '@prisma/client';
import { calculatePredictionAccuracy } from './accuracy';
import { hydrateOutcomeRecord } from './schema';
import type {
  CapturedTopicVerdict,
  PredictionAccuracySummary,
  RealInterviewOutcomeRecord,
  RecordOutcomeInput,
} from './types';

/**
 * Records a real interview outcome and freezes Loop's standing verdict
 * for every covered topic at record time so historical predictions never drift.
 */
export async function recordRealInterviewOutcome({
  userId,
  input,
  db = prisma,
}: {
  userId: string;
  input: RecordOutcomeInput;
  db?: DbClient;
}): Promise<RealInterviewOutcomeRecord> {
  const topicVerdictsList = await Promise.all(
    input.topicIds.map((topicId) => getTopicVerdict(userId, topicId, db)),
  );

  const topicVerdicts: Record<string, CapturedTopicVerdict> = {};
  for (const verdict of topicVerdictsList) {
    topicVerdicts[verdict.topicId] = {
      status: verdict.status,
      blockingReason: verdict.blockingReason,
      namedBarTitle: verdict.namedBar.title,
      evaluatedAt: verdict.evaluatedAt.toISOString(),
    };
  }

  // Combined verdict errs toward NOT_READY per ADR-0006
  const standingVerdict = topicVerdictsList.every((v) => v.status === 'PASS')
    ? 'PASS'
    : 'NOT_READY';

  const created = await db.realInterviewOutcome.create({
    data: {
      userId,
      topicIds: input.topicIds,
      date: input.date,
      passed: input.passed,
      standingVerdict,
      topicVerdicts: topicVerdicts as unknown as Prisma.InputJsonValue,
      notes: input.notes,
    },
  });

  return hydrateOutcomeRecord(created);
}

/**
 * Reads recorded outcomes using only persisted prediction snapshots.
 * Never recomputes verdicts.
 */
export async function listRealInterviewOutcomes(
  userId: string,
  db: DbClient = prisma,
): Promise<RealInterviewOutcomeRecord[]> {
  const rows = await db.realInterviewOutcome.findMany({
    where: { userId },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  });

  return rows.map(hydrateOutcomeRecord);
}

export async function getPredictionAccuracyData(
  userId: string,
  db: DbClient = prisma,
): Promise<{
  outcomes: RealInterviewOutcomeRecord[];
  accuracy: PredictionAccuracySummary;
}> {
  const outcomes = await listRealInterviewOutcomes(userId, db);
  const accuracy = calculatePredictionAccuracy(outcomes);
  return { outcomes, accuracy };
}
