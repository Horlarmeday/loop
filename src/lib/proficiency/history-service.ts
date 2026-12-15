import type { Prisma, ProficiencyEvent } from '@prisma/client';
import { getConceptsByTopic } from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import {
  parseProficiencyEvidence,
  reconstructConceptHistory,
  reconstructTopicHistory,
} from './history';
import type { DbClient } from './service';
import {
  DEFAULT_PROFICIENCY_EVENTS_LIMIT,
  MAX_PROFICIENCY_EVENTS_LIMIT,
  type ConceptProficiencyHistory,
  type ProficiencyEventRecord,
  type ProficiencyEventSource,
  type ProficiencyHistoryFilter,
  type TopicProficiencyHistory,
} from './types';

/**
 * Hydrates a Prisma ProficiencyEvent row into a typed ProficiencyEventRecord,
 * safely parsing the stored Json evidence payload.
 */
export function hydrateProficiencyEvent(
  row: ProficiencyEvent,
): ProficiencyEventRecord {
  return {
    id: row.id,
    userId: row.userId,
    conceptId: row.conceptId,
    sessionId: row.sessionId,
    source: row.source,
    scoreBefore: row.scoreBefore,
    scoreAfter: row.scoreAfter,
    delta: row.delta,
    practice: row.practice,
    partial: row.partial,
    baseline: row.baseline,
    approved: row.approved,
    evidence: parseProficiencyEvidence(row.evidence),
    createdAt: row.createdAt,
  };
}

export interface GetUserProficiencyEventsOptions {
  conceptIds?: string[];
  sources?: ProficiencyEventSource[];
  includePractice?: boolean;
  includePartial?: boolean;
  includeBaseline?: boolean;
  since?: Date;
  until?: Date;
  limit?: number;
}

/**
 * Queries raw ProficiencyEvent rows for a user.
 * Practice and partial events are excluded unless explicitly opted in.
 * Bounded by `limit` (default 1000, max 5000).
 */
export async function getUserProficiencyEvents(
  userId: string,
  opts: GetUserProficiencyEventsOptions = {},
  db: DbClient = prisma,
): Promise<ProficiencyEventRecord[]> {
  const rawLimit = opts.limit ?? DEFAULT_PROFICIENCY_EVENTS_LIMIT;
  const take = Math.max(1, Math.min(MAX_PROFICIENCY_EVENTS_LIMIT, rawLimit));

  const createdAtFilter: Prisma.DateTimeFilter = {};
  if (opts.since) createdAtFilter.gte = opts.since;
  if (opts.until) createdAtFilter.lte = opts.until;

  const where: Prisma.ProficiencyEventWhereInput = {
    userId,
    ...(opts.conceptIds !== undefined
      ? { conceptId: { in: opts.conceptIds } }
      : {}),
    ...(opts.sources !== undefined ? { source: { in: opts.sources } } : {}),
    ...(!opts.includePractice ? { practice: false } : {}),
    ...(!opts.includePartial ? { partial: false } : {}),
    ...(opts.includeBaseline === false ? { baseline: false } : {}),
    ...(opts.since || opts.until ? { createdAt: createdAtFilter } : {}),
  };

  const rows = await db.proficiencyEvent.findMany({
    where,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take,
  });

  return rows.map(hydrateProficiencyEvent);
}

/**
 * Loads and reconstructs proficiency history for a single concept.
 * Fetches all events for `(userId, conceptId)` up to `filter.until` so
 * `excludedCounts` accurately reflects excluded practice/partial/baseline events.
 */
export async function getConceptProficiencyHistory(
  userId: string,
  conceptId: string,
  filter?: ProficiencyHistoryFilter,
  db: DbClient = prisma,
): Promise<ConceptProficiencyHistory> {
  const rows = await db.proficiencyEvent.findMany({
    where: {
      userId,
      conceptId,
      ...(filter?.until ? { createdAt: { lte: filter.until } } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  return reconstructConceptHistory({
    conceptId,
    events: rows.map(hydrateProficiencyEvent),
    filter,
  });
}

/**
 * Loads and reconstructs topic-level proficiency history.
 *
 * ! Fetches up to `filter.until` without filtering by `filter.since` at SQL level
 * ! so concepts last assessed prior to `since` carry forward accurately into the
 * ! windowed topic mean inside `reconstructTopicHistory`.
 */
export async function getTopicProficiencyHistory(
  userId: string,
  topicId: string,
  filter?: ProficiencyHistoryFilter,
  db: DbClient = prisma,
): Promise<TopicProficiencyHistory> {
  const concepts = await getConceptsByTopic(topicId);
  const conceptIds = concepts.map((c) => c.id);

  if (conceptIds.length === 0) {
    return reconstructTopicHistory({
      topicId,
      conceptIds: [],
      events: [],
      filter,
    });
  }

  const rows = await db.proficiencyEvent.findMany({
    where: {
      userId,
      conceptId: { in: conceptIds },
      ...(filter?.until ? { createdAt: { lte: filter.until } } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  return reconstructTopicHistory({
    topicId,
    conceptIds,
    events: rows.map(hydrateProficiencyEvent),
    filter,
  });
}
