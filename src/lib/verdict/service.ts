import { getConceptsByTopic } from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import { projectTopicOutcomes } from '@/lib/outcomes/accuracy';
import { hydrateOutcomeRecord } from '@/lib/outcomes/schema';
import type { RealInterviewOutcomeRecord } from '@/lib/outcomes/types';
import { getUserProficiencies } from '@/lib/proficiency';
import { TOPIC_IDS, topicLabel } from '@/lib/session/labels';
import type { Prisma } from '@prisma/client';
import { calculateTopicVerdict } from './engine';
import { filterMeasuredSessions, type RawSessionRecord } from './filter';
import type { ConceptProficiencyInput, TopicVerdict } from './types';

export type DbClient = Prisma.TransactionClient | typeof prisma;

/**
 * Loads concept proficiencies, measured sessions, and calculates the Readiness Verdict for a topic.
 *
 * Rules:
 * - Strictly excludes practice (`practice === true`) and partial sessions from evidence.
 * - Uses pure `calculateTopicVerdict` to evaluate senior criteria against named bar.
 */
export async function getTopicVerdict(
  userId: string,
  topicId: string,
  db: DbClient = prisma,
  preloadedSessions?: RawSessionRecord[],
  preloadedOutcomes?: RealInterviewOutcomeRecord[],
): Promise<TopicVerdict> {
  const concepts = await getConceptsByTopic(topicId);
  const conceptIds = concepts.map((c) => c.id);

  const [proficiencies, rawSessions, hydratedOutcomes] = await Promise.all([
    getUserProficiencies(userId, conceptIds, db),
    preloadedSessions
      ? Promise.resolve(preloadedSessions)
      : db.session.findMany({
          where: {
            userId,
            status: 'COMPLETED',
            practice: false,
            baseline: false,
            config: {
              path: ['topic'],
              equals: topicId,
            },
          },
          select: {
            id: true,
            status: true,
            practice: true,
            baseline: true,
            startedAt: true,
            config: true,
            state: true,
            report: {
              select: {
                overall: true,
                dimensions: true,
                partial: true,
              },
            },
          },
          orderBy: {
            startedAt: 'asc',
          },
        }),
    preloadedOutcomes
      ? Promise.resolve(preloadedOutcomes)
      : db.realInterviewOutcome
          .findMany({
            where: {
              userId,
              topicIds: {
                has: topicId,
              },
            },
            orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
          })
          .then((rows) => rows.map(hydrateOutcomeRecord)),
  ]);

  const profMap = new Map<string, { score: number; assessed: boolean }>();
  for (const p of proficiencies) {
    profMap.set(p.conceptId, { score: p.score, assessed: p.assessed });
  }

  const conceptInputs: ConceptProficiencyInput[] = concepts.map((c) => {
    const p = profMap.get(c.id);
    return {
      conceptId: c.id,
      title: c.title,
      score: p ? p.score : 50.0,
      assessed: p ? p.assessed : false,
    };
  });

  // Filter sessions that belong to this topic
  const topicSessions = rawSessions.filter((s) => {
    const conf =
      s.config && typeof s.config === 'object'
        ? (s.config as Record<string, unknown>)
        : null;
    return conf?.topic === topicId;
  });

  const measuredSessions = filterMeasuredSessions(topicSessions);
  const outcomes = projectTopicOutcomes(hydratedOutcomes, topicId);

  return calculateTopicVerdict({
    topicId,
    topicTitle: topicLabel(topicId),
    concepts: conceptInputs,
    measuredSessions,
    outcomes,
  });
}

/**
 * Loads verdicts for all in-scope topics for a user.
 * If user has active topics, scopes to those; otherwise evaluates all TOPIC_IDS.
 * Pass `includeAllTopics: true` to force all TOPIC_IDS (e.g. for /outcomes preview).
 */
export async function getUserVerdicts(
  userId: string,
  db: DbClient = prisma,
  options?: { includeAllTopics?: boolean },
): Promise<TopicVerdict[]> {
  const [user, baselineSession, allUserSessions, rawOutcomes] =
    await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: { id: true, activeTopics: true },
      }),
      db.session.findFirst({
        where: {
          userId,
          baseline: true,
          status: 'COMPLETED',
        },
        select: { id: true },
      }),
      db.session.findMany({
        where: {
          userId,
          status: 'COMPLETED',
          practice: false,
          baseline: false,
        },
        select: {
          id: true,
          status: true,
          practice: true,
          baseline: true,
          startedAt: true,
          config: true,
          state: true,
          report: {
            select: {
              overall: true,
              dimensions: true,
              partial: true,
            },
          },
        },
        orderBy: {
          startedAt: 'asc',
        },
      }),
      db.realInterviewOutcome.findMany({
        where: { userId },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

  const hydratedOutcomes = rawOutcomes.map(hydrateOutcomeRecord);
  const hasBaseline = baselineSession !== null;
  const validActiveTopics = (user?.activeTopics ?? []).filter((t) =>
    (TOPIC_IDS as readonly string[]).includes(t),
  );
  const inScopeTopicIds =
    !options?.includeAllTopics && hasBaseline && validActiveTopics.length > 0
      ? validActiveTopics
      : [...TOPIC_IDS];

  return Promise.all(
    inScopeTopicIds.map((tid) =>
      getTopicVerdict(userId, tid, db, allUserSessions, hydratedOutcomes),
    ),
  );
}
