import { getConceptsByTopic } from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import type { ReportData } from '@/lib/evaluator/types';
import type {
  Prisma,
  ProficiencyEvent,
  UserConceptProficiency,
} from '@prisma/client';
import { buildInterviewConceptEvidence, buildTutorEvidence } from './history';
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

export interface BuildProficiencyUpsertsOptions {
  userId: string;
  report: ReportData;
  isApproved?: boolean;
  baselineConceptIds?: string[];
  sessionId?: string;
  practice?: boolean;
  partial?: boolean;
  baseline?: boolean;
  occurredAt?: Date;
}

interface ProficiencyWritePlan {
  upserts: Prisma.PrismaPromise<UserConceptProficiency>[];
  eventOperation: Prisma.PrismaPromise<Prisma.BatchPayload> | null;
}

async function buildProficiencyWritePlan(
  db: DbClient,
  opts: BuildProficiencyUpsertsOptions,
): Promise<ProficiencyWritePlan> {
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
    return { upserts: [], eventOperation: null };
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

  const reportTouchedConcepts = new Set([
    ...report.strengths.map((s) => s.conceptId),
    ...report.gaps.map((g) => g.conceptId),
  ]);
  const baselineSet = new Set(baselineConceptIds);
  const isBaseline = opts.baseline ?? baselineConceptIds.length > 0;
  const isPractice = opts.practice ?? false;
  const isPartial = opts.partial ?? false;
  const occurredAt = opts.occurredAt ?? new Date();

  const upserts: Prisma.PrismaPromise<UserConceptProficiency>[] = [];
  const eventPayloads: Prisma.ProficiencyEventCreateManyInput[] = [];

  for (const [conceptId, state] of updatedMap.entries()) {
    upserts.push(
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

    const existing = existingMap.get(conceptId);
    const scoreBefore = existing?.assessed ? existing.score : null;
    const isBaselineNeutral =
      !reportTouchedConcepts.has(conceptId) && baselineSet.has(conceptId);
    const evidence = buildInterviewConceptEvidence({
      conceptId,
      report,
      isBaselineNeutral,
    });

    eventPayloads.push({
      userId,
      conceptId,
      sessionId: opts.sessionId ?? null,
      source: 'INTERVIEW_REPORT',
      scoreBefore,
      scoreAfter: state.score,
      delta: state.delta,
      practice: isPractice,
      partial: isPartial,
      baseline: isBaseline,
      approved: isApproved,
      evidence: evidence as unknown as Prisma.InputJsonValue,
      createdAt: occurredAt,
    });
  }

  const eventOperation =
    eventPayloads.length > 0
      ? db.proficiencyEvent.createMany({ data: eventPayloads })
      : null;

  return { upserts, eventOperation };
}

/**
 * Builds Prisma upsert operations and matching append-only ProficiencyEvent writes
 * for an interview report's strengths and gaps.
 * Can be passed to `prisma.$transaction([ ... ])` so current scores and history
 * always commit atomically.
 *
 * Rules:
 * - Loads existing proficiency state for all touched concepts.
 * - Computes new scores via pure `applyReportOutcome` (sequential, strengths then gaps).
 * - Transitions touched concepts to assessed: true.
 * - Emits one ProficiencyEvent per touched concept with before/after scores and flags.
 */
export async function buildProficiencyUpserts(
  db: DbClient,
  opts: BuildProficiencyUpsertsOptions,
): Promise<Prisma.PrismaPromise<unknown>[]> {
  const plan = await buildProficiencyWritePlan(db, opts);
  if (plan.upserts.length === 0) {
    return [];
  }
  return [
    ...plan.upserts,
    ...(plan.eventOperation ? [plan.eventOperation] : []),
  ];
}

/**
 * Writes an interview report's strengths, gaps, and append-only ProficiencyEvent rows
 * atomically into Postgres. Uses `$transaction` when called with the root Prisma client,
 * or `Promise.all` when already inside a caller-owned transaction client.
 */
export async function applyReportToProficiencies(
  db: DbClient,
  opts: BuildProficiencyUpsertsOptions,
): Promise<UserConceptProficiency[]> {
  const plan = await buildProficiencyWritePlan(db, opts);
  if (plan.upserts.length === 0) {
    return [];
  }
  const allOps: Prisma.PrismaPromise<unknown>[] = [
    ...plan.upserts,
    ...(plan.eventOperation ? [plan.eventOperation] : []),
  ];

  if ('$transaction' in db && typeof db.$transaction === 'function') {
    const results = await db.$transaction(allOps);
    return results.slice(0, plan.upserts.length) as UserConceptProficiency[];
  }

  const results = await Promise.all(allOps);
  return results.slice(0, plan.upserts.length) as UserConceptProficiency[];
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
    sessionId?: string;
    practice?: boolean;
    partial?: boolean;
    summary?: string;
    occurredAt?: Date;
  },
): Promise<{
  operation: Prisma.PrismaPromise<UserConceptProficiency>;
  eventOperation: Prisma.PrismaPromise<ProficiencyEvent>;
  operations: [
    Prisma.PrismaPromise<UserConceptProficiency>,
    Prisma.PrismaPromise<ProficiencyEvent>,
  ];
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

  const scoreBefore = existing?.assessed ? existing.score : null;
  const evidence = buildTutorEvidence({
    outcome: opts.outcome,
    summary: opts.summary,
  });

  const eventOperation = db.proficiencyEvent.create({
    data: {
      userId: opts.userId,
      conceptId: opts.conceptId,
      sessionId: opts.sessionId ?? null,
      source:
        opts.outcome.kind === 'quiz' ? 'TUTOR_QUIZ' : 'TUTOR_ARTICULATION',
      scoreBefore,
      scoreAfter: updated.score,
      delta: updated.delta,
      practice: opts.practice ?? false,
      partial: opts.partial ?? false,
      baseline: false,
      approved: opts.outcome.isApproved ?? true,
      evidence: evidence as unknown as Prisma.InputJsonValue,
      createdAt: opts.occurredAt ?? new Date(),
    },
  });

  return {
    operation,
    eventOperation,
    operations: [operation, eventOperation],
    before: {
      assessed: existing?.assessed ?? false,
      score: scoreBefore,
    },
    after: {
      assessed: true,
      score: updated.score,
    },
    delta: updated.delta,
  };
}
