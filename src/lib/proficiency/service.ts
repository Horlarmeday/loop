import { getConceptsByTopic } from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import type { ReportData } from '@/lib/evaluator/types';
import type { Prisma, UserConceptProficiency } from '@prisma/client';
import {
  applyArticulationOutcome,
  applyQuizOutcome,
  applyReportOutcome,
  calculateTopicReadiness,
} from './scoring';
import { DEFAULT_DIFFICULTY, deriveDifficulty } from './difficulty';
import {
  BASELINE_SCORE,
  type ArticulationVerdict,
  type ConceptProficiencyState,
  type TopicReadinessResult,
} from './types';

export type DbClient = Prisma.TransactionClient | typeof prisma;

/**
 * Retrieves proficiency records for a user, optionally filtered by concept IDs.
 */
export async function getUserProficiencies(
  userId: string,
  conceptIds?: string[],
  db: DbClient = prisma,
): Promise<UserConceptProficiency[]> {
  return db.userConceptProficiency.findMany({
    where: {
      userId,
      ...(conceptIds !== undefined ? { conceptId: { in: conceptIds } } : {}),
    },
    orderBy: { conceptId: 'asc' },
  });
}

/**
 * Calculates topic readiness for a user by loading in-scope curriculum concepts and existing proficiencies.
 * Unassessed concepts are excluded; returns score: null if 0 concepts are assessed.
 */
export async function getTopicReadiness(
  userId: string,
  topicId: string,
  db: DbClient = prisma,
): Promise<TopicReadinessResult> {
  const concepts = await getConceptsByTopic(topicId);
  if (concepts.length === 0) {
    return {
      topicId,
      score: null,
      assessedCount: 0,
      totalCount: 0,
    };
  }

  const conceptIds = concepts.map((c) => c.id);
  const proficiencies = await getUserProficiencies(userId, conceptIds, db);

  return calculateTopicReadiness({
    topicId,
    conceptIds,
    proficiencies,
  });
}

/**
 * Derives system difficulty for a topic based on the user's concept proficiencies ([[adr-0009]]).
 * Loads in-scope curriculum concepts for the topic and queries user proficiency state.
 * Returns systemDifficulty (1-5), defaulting to DEFAULT_DIFFICULTY (3) if no concepts are assessed.
 */
export async function getDerivedDifficultyForTopic(
  userId: string,
  topicId: string,
  db: DbClient = prisma,
): Promise<{ systemDifficulty: number }> {
  const concepts = await getConceptsByTopic(topicId);
  if (concepts.length === 0) {
    return { systemDifficulty: DEFAULT_DIFFICULTY };
  }

  const conceptIds = concepts.map((c) => c.id);
  const proficiencies = await getUserProficiencies(userId, conceptIds, db);

  const systemDifficulty = deriveDifficulty(proficiencies);
  return { systemDifficulty };
}

/**
 * Builds Prisma upsert operations for an interview report's strengths and gaps.
 * Can be passed to `prisma.$transaction([ ... ])` or executed with `Promise.all`.
 *
 * Rules:
 * - Loads existing proficiency state for all touched concepts.
 * - Computes new scores via pure `applyReportOutcome` (sequential, strengths then gaps).
 * - Transitions touched concepts to assessed: true.
 */
export async function buildProficiencyUpserts(
  db: DbClient,
  opts: {
    userId: string;
    report: ReportData;
    isApproved?: boolean;
    baselineConceptIds?: string[];
  },
): Promise<Prisma.PrismaPromise<UserConceptProficiency>[]> {
  const { userId, report, isApproved = true, baselineConceptIds = [] } = opts;

  // Extract all unique concept IDs touched by the report or baseline session
  const touchedConceptIds = Array.from(
    new Set([
      ...report.strengths.map((s) => s.conceptId),
      ...report.gaps.map((g) => g.conceptId),
      ...baselineConceptIds,
    ]),
  );

  if (touchedConceptIds.length === 0) {
    return [];
  }

  // Fetch current database proficiencies for the touched concepts
  const existingRows = await db.userConceptProficiency.findMany({
    where: {
      userId,
      conceptId: { in: touchedConceptIds },
    },
  });

  const existingMap = new Map<string, ConceptProficiencyState>();
  for (const row of existingRows) {
    existingMap.set(row.conceptId, {
      score: row.score,
      assessed: row.assessed,
      reps: row.reps,
      easeFactor: row.easeFactor,
      intervalDays: row.intervalDays,
      nextReviewAt: row.nextReviewAt,
    });
  }

  // Compute updated proficiency states via pure arithmetic for evaluated strengths and gaps
  const updatedMap = applyReportOutcome(existingMap, report, isApproved);

  // For baseline sessions, any asked concept with no strengths or gaps (neutral answer)
  // is confirmed at BASELINE_SCORE (50.0) with assessed: true.
  for (const conceptId of baselineConceptIds) {
    if (!updatedMap.has(conceptId)) {
      const existing = existingMap.get(conceptId);
      const score =
        existing?.assessed && existing.score !== null
          ? existing.score
          : BASELINE_SCORE;
      updatedMap.set(conceptId, {
        score,
        assessed: true,
        reps: existing?.reps ?? 0,
        easeFactor: existing?.easeFactor ?? 2.5,
        intervalDays: existing?.intervalDays ?? 0,
        nextReviewAt: existing?.nextReviewAt,
        delta: 0,
      });
    }
  }

  return Array.from(updatedMap.entries()).map(([conceptId, state]) =>
    db.userConceptProficiency.upsert({
      where: {
        userId_conceptId: {
          userId,
          conceptId,
        },
      },
      create: {
        userId,
        conceptId,
        score: state.score,
        assessed: true,
        reps: state.reps ?? 0,
        easeFactor: state.easeFactor ?? 2.5,
        intervalDays: state.intervalDays ?? 0,
        nextReviewAt: state.nextReviewAt ?? new Date(),
      },
      update: {
        score: state.score,
        assessed: true,
      },
    }),
  );
}

/**
 * Writes an interview report's strengths and gaps into UserConceptProficiency rows.
 * Uses `buildProficiencyUpserts` and executes operations.
 */
export async function applyReportToProficiencies(
  db: DbClient,
  opts: {
    userId: string;
    report: ReportData;
    isApproved?: boolean;
    baselineConceptIds?: string[];
  },
): Promise<UserConceptProficiency[]> {
  const operations = await buildProficiencyUpserts(db, opts);
  if (operations.length === 0) {
    return [];
  }
  return Promise.all(operations);
}

export type TutorProficiencyOutcomeInput =
  | {
      kind: 'quiz';
      correct: boolean;
      isApproved?: boolean;
      firstTry?: boolean;
      reExplain?: boolean;
    }
  | {
      kind: 'articulation';
      verdict: ArticulationVerdict;
      isApproved?: boolean;
    };

/**
 * Loads the current proficiency row for a single concept and prepares an atomic
 * Prisma upsert operation for a tutor quiz or articulation outcome so the
 * caller can commit it inside the same transaction as messages and session state.
 */
export async function buildTutorProficiencyUpsert(
  db: DbClient,
  opts: {
    userId: string;
    conceptId: string;
    outcome: TutorProficiencyOutcomeInput;
  },
): Promise<{
  operation: Prisma.PrismaPromise<UserConceptProficiency>;
  before: { assessed: boolean; score: number | null };
  after: { assessed: boolean; score: number };
  delta: number;
}> {
  const existing = await db.userConceptProficiency.findUnique({
    where: {
      userId_conceptId: {
        userId: opts.userId,
        conceptId: opts.conceptId,
      },
    },
  });

  const existingState: ConceptProficiencyState | undefined = existing
    ? {
        score: existing.score,
        assessed: existing.assessed,
        reps: existing.reps,
        easeFactor: existing.easeFactor,
        intervalDays: existing.intervalDays,
        nextReviewAt: existing.nextReviewAt,
      }
    : undefined;

  const updated =
    opts.outcome.kind === 'quiz'
      ? applyQuizOutcome(existingState, {
          correct: opts.outcome.correct,
          isApproved: opts.outcome.isApproved,
          firstTry: opts.outcome.firstTry,
          reExplain: opts.outcome.reExplain,
        })
      : applyArticulationOutcome(existingState, {
          verdict: opts.outcome.verdict,
          isApproved: opts.outcome.isApproved,
        });

  const operation = db.userConceptProficiency.upsert({
    where: {
      userId_conceptId: {
        userId: opts.userId,
        conceptId: opts.conceptId,
      },
    },
    create: {
      userId: opts.userId,
      conceptId: opts.conceptId,
      score: updated.score,
      assessed: true,
      reps: updated.reps ?? 0,
      easeFactor: updated.easeFactor ?? 2.5,
      intervalDays: updated.intervalDays ?? 0,
      nextReviewAt: updated.nextReviewAt ?? new Date(),
    },
    update: {
      score: updated.score,
      assessed: true,
    },
  });

  return {
    operation,
    before: {
      assessed: existing?.assessed ?? false,
      score: existing?.assessed ? existing.score : null,
    },
    after: {
      assessed: true,
      score: updated.score,
    },
    delta: updated.delta,
  };
}
