import { prisma } from '@/lib/db';
import { getTopicReadiness } from '@/lib/proficiency';
import { TOPIC_IDS, topicLabel } from '@/lib/session/labels';
import type { Prisma } from '@prisma/client';
import type {
  DashboardData,
  DueConcept,
  HistorySessionItem,
  ProficiencyMapData,
  ProficiencyTopicGroup,
  RecommendationItem,
  ReviewQueueItem,
  TopicReadinessItem,
  TrendPoint,
  TrendSeriesItem,
} from './types';

export type DbClient = Prisma.TransactionClient | typeof prisma;

/**
 * Calculates session score from evaluator report.
 * Per Pass 4 §9 & settled decision D-5:
 * Arithmetic mean of the 4 evaluator dimensions (correctness + depth + tradeoffs + communication) / 4,
 * rounded to 1 decimal place.
 */
export function calculateSessionScore(
  report: {
    dimensions?: Prisma.JsonValue | null;
    overall?: number | null;
  } | null,
): number | null {
  if (!report) return null;

  if (
    report.dimensions &&
    typeof report.dimensions === 'object' &&
    !Array.isArray(report.dimensions)
  ) {
    const d = report.dimensions as Record<string, unknown>;
    const correctness = Number(d.correctness);
    const depth = Number(d.depth);
    const tradeoffs = Number(d.tradeoffs);
    const communication = Number(d.communication);

    if (
      !Number.isNaN(correctness) &&
      !Number.isNaN(depth) &&
      !Number.isNaN(tradeoffs) &&
      !Number.isNaN(communication)
    ) {
      const avg = (correctness + depth + tradeoffs + communication) / 4;
      return Math.round(avg * 10) / 10;
    }
  }

  if (typeof report.overall === 'number') {
    return Math.round(report.overall * 10) / 10;
  }

  return null;
}

export interface SessionWithReport {
  id: string;
  status?: string | null;
  mode?: string | null;
  practice: boolean;
  baseline: boolean;
  startedAt: Date;
  endedAt: Date | null;
  config: Prisma.JsonValue | null;
  state: Prisma.JsonValue | null;
  report: {
    overall: number;
    dimensions: Prisma.JsonValue;
    partial: boolean;
  } | null;
}

/**
 * Computes SVG trend series for a topic across its sessions.
 * Excludes practice and partial sessions from the line, recording them in exclusions.
 */
export function computeTrendSeries(opts: {
  topicId: string;
  topicTitle: string;
  sessions: SessionWithReport[];
}): TrendSeriesItem {
  const { topicId, topicTitle, sessions } = opts;

  let practiceCount = 0;
  let partialCount = 0;
  const measuredSessions: Array<{
    id: string;
    score: number;
    startedAt: Date;
  }> = [];

  for (const s of sessions) {
    const stateObj =
      s.state && typeof s.state === 'object'
        ? (s.state as Record<string, unknown>)
        : null;
    const isPartial =
      s.report?.partial === true ||
      s.status === 'ABANDONED' ||
      stateObj?.completionReason === 'MANUAL_END' ||
      stateObj?.completionReason === 'ABANDONED';
    if (s.practice) {
      practiceCount++;
    } else if (isPartial) {
      partialCount++;
    } else if (s.report) {
      const score = calculateSessionScore(s.report);
      if (score !== null) {
        measuredSessions.push({ id: s.id, score, startedAt: s.startedAt });
      }
    }
  }

  // Sort chronological (oldest to newest)
  measuredSessions.sort(
    (a, b) => a.startedAt.getTime() - b.startedAt.getTime(),
  );

  if (measuredSessions.length === 0) {
    return {
      topicId,
      topicTitle,
      sessionCount: 0,
      practiceCount,
      partialCount,
      state: 'empty',
      points: [],
      ariaLabel: `No measured sessions for ${topicTitle}`,
    };
  }

  if (measuredSessions.length === 1) {
    const score = measuredSessions[0].score;
    return {
      topicId,
      topicTitle,
      sessionCount: 1,
      practiceCount,
      partialCount,
      state: 'single',
      points: [{ sessionId: measuredSessions[0].id, score, x: 160, y: 36 }],
      singlePointScore: score,
      ariaLabel: `One measured ${topicTitle} session scored ${score.toFixed(1)}. A trend cannot be calculated yet.`,
    };
  }

  // 2+ measured sessions
  const count = measuredSessions.length;
  const earliestScore = measuredSessions[0].score;
  const latestScore = measuredSessions[count - 1].score;
  const delta = Math.round((latestScore - earliestScore) * 10) / 10;
  const isRegression = delta < -0.4;
  const isWithinVariance = Math.abs(delta) <= 0.4;
  const direction: 'up' | 'down' | 'flat' =
    delta < 0 ? 'down' : delta > 0 ? 'up' : 'flat';

  const points: TrendPoint[] = measuredSessions.map((s, idx) => {
    // X mapped between 8 and 312
    const x = Math.round(8 + (idx / (count - 1)) * (312 - 8));
    // Y mapped between 12 and 58 (higher score = lower Y coordinate in SVG)
    // Clamping score between 1 and 10
    const clampedScore = Math.max(1, Math.min(10, s.score));
    const y = Math.round(58 - ((clampedScore - 1) / 9) * 46);
    return { sessionId: s.id, score: s.score, x, y };
  });

  const svgPath = points
    .map((p, i) => `${i === 0 ? 'M' : ''} ${p.x} ${p.y}`)
    .join(' ')
    .trim();

  const deltaLabel = isWithinVariance
    ? 'Within evaluator variance'
    : `Across ${count} sessions`;

  const ariaLabel = `${topicTitle} overall score ${
    delta >= 0 ? 'increased' : 'declined'
  } from ${earliestScore.toFixed(1)} to ${latestScore.toFixed(1)} across ${count} measured sessions${
    isWithinVariance
      ? '; the ' +
        Math.abs(delta).toFixed(1) +
        ' movement is within evaluator variance'
      : ''
  }.`;

  return {
    topicId,
    topicTitle,
    sessionCount: count,
    practiceCount,
    partialCount,
    state: 'series',
    points,
    svgPath,
    delta: Math.abs(delta),
    direction,
    isRegression,
    deltaLabel,
    ariaLabel,
  };
}

/**
 * Derives the single primary action recommendation per settled hierarchy:
 * 1. Baseline incomplete -> "Establish your interview baseline"
 * 2. Report pending -> "Clear N due reviews" (if reviews due) or wait banner
 * 3. Regression detected -> "Review <Topic> <Concept>"
 * 4. Due reviews in queue (< 70.0) -> "Drill <Concept>"
 * 5. Unmeasured active topic -> "Measure <Topic>"
 * 6. Default routine -> "Start interview"
 */
export function deriveRecommendation(opts: {
  hasBaseline: boolean;
  isReportPending: boolean;
  trends: TrendSeriesItem[];
  dueConcepts: DueConcept[];
  unmeasuredActiveTopics: TopicReadinessItem[];
}): RecommendationItem {
  const {
    hasBaseline,
    isReportPending,
    trends,
    dueConcepts,
    unmeasuredActiveTopics,
  } = opts;

  // 1. Baseline incomplete
  if (!hasBaseline) {
    return {
      kind: 'baseline',
      eyebrow: 'Do this now',
      title: 'Establish your interview baseline',
      description:
        'Choose a topic, interviewer style and length, then enter the room directly.',
      ctaLabel: 'Start interview',
      ctaHref: '/start-interview',
    };
  }

  // 2. Report pending
  if (isReportPending) {
    if (dueConcepts.length > 0) {
      return {
        kind: 'pending',
        eyebrow: 'Do this now',
        title: `Clear ${dueConcepts.length} due review${dueConcepts.length === 1 ? '' : 's'}`,
        description:
          'The pending report does not block review work already supported by measured evidence.',
        ctaLabel: 'Review due concepts',
        ctaHref: '/proficiency',
      };
    }
    return {
      kind: 'start',
      eyebrow: 'Do this now',
      title: 'Start another interview',
      description:
        'The pending report does not prevent starting a new session in another topic.',
      ctaLabel: 'Start interview',
      ctaHref: '/start-interview',
    };
  }

  // 3. Regression detected in any active topic
  const regressedTrend = trends.find((t) => t.isRegression);
  if (regressedTrend) {
    const regressedConcept = dueConcepts.find(
      (c) => c.topicId === regressedTrend.topicId,
    );
    const conceptSuffix = regressedConcept ? ` ${regressedConcept.title}` : '';
    return {
      kind: 'regression',
      eyebrow: 'Do this now',
      title: `Review ${regressedTrend.topicTitle}${conceptSuffix}`,
      description: `The latest measured sessions show a sustained decline in ${regressedTrend.topicTitle}.`,
      ctaLabel: 'Open review context',
      ctaHref: '/proficiency',
    };
  }

  // 4. Due reviews in queue (score < 70)
  if (dueConcepts.length > 0) {
    const topGap = dueConcepts[0];
    return {
      kind: 'drill',
      eyebrow: 'Do this now',
      title: `Drill ${topGap.title.toLowerCase()}`,
      description: `Your recent performance identified ${topGap.title.toLowerCase()} as a high-priority gap.`,
      ctaLabel: 'Start drill',
      ctaHref: `/lesson?concept=${encodeURIComponent(topGap.id)}&topic=${encodeURIComponent(topGap.topicId)}`,
    };
  }

  // 5. Unmeasured active topic
  if (unmeasuredActiveTopics.length > 0) {
    const targetTopic = unmeasuredActiveTopics[0];
    return {
      kind: 'measure',
      eyebrow: 'Do this now',
      title: `Measure ${targetTopic.title}`,
      description:
        'Add evidence for an unmeasured topic before narrowing to a specific drill.',
      ctaLabel: 'Start interview',
      ctaHref: `/start-interview?topic=${targetTopic.topicId}`,
    };
  }

  // 6. Routine default
  return {
    kind: 'start',
    eyebrow: 'Do this now',
    title: 'Start an interview',
    description:
      'Choose a topic, interviewer style and length, then enter the room directly.',
    ctaLabel: 'Start interview',
    ctaHref: '/start-interview',
  };
}

/**
 * Loads aggregated data for the Next-Action Dashboard.
 */
export async function getDashboardData(
  userId: string,
  db: DbClient = prisma,
): Promise<DashboardData> {
  const [user, baselineSession, pendingJob] = await Promise.all([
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
    db.reportJob.findFirst({
      where: {
        userId,
        status: { in: ['PENDING', 'PROCESSING'] },
      },
      select: { id: true },
    }),
  ]);

  const hasBaseline = baselineSession !== null;
  const isReportPending = pendingJob !== null;

  // Determine topic scope:
  // Before baseline or if activeTopics is empty: use all TOPIC_IDS.
  // After baseline: scope strictly to activeTopics (fallback to all TOPIC_IDS if empty).
  const rawActiveTopics = user?.activeTopics ?? [];
  const inScopeTopicIds =
    hasBaseline && rawActiveTopics.length > 0
      ? rawActiveTopics.filter((t) =>
          (TOPIC_IDS as readonly string[]).includes(t),
        )
      : [...TOPIC_IDS];

  // 1. Load topic readiness for all in-scope topics
  const readinessResults = await Promise.all(
    inScopeTopicIds.map((tid) => getTopicReadiness(userId, tid, db)),
  );

  const measured: TopicReadinessItem[] = [];
  const unmeasured: TopicReadinessItem[] = [];

  for (const r of readinessResults) {
    const item: TopicReadinessItem = {
      topicId: r.topicId,
      title: topicLabel(r.topicId),
      score: r.score,
      formattedScore:
        r.score !== null ? `${(r.score / 10).toFixed(1)} / 10` : null,
      assessedCount: r.assessedCount,
      totalCount: r.totalCount,
      measured: r.score !== null,
    };

    if (item.measured) {
      measured.push(item);
    } else {
      unmeasured.push(item);
    }
  }

  // 2. Load assessed concept proficiencies to compute review queue (< 70.0)
  const assessedProficiencies = await db.userConceptProficiency.findMany({
    where: {
      userId,
      assessed: true,
    },
    include: {
      concept: {
        select: { id: true, title: true, topicId: true },
      },
    },
    orderBy: {
      score: 'asc',
    },
  });

  const dueConcepts: DueConcept[] = assessedProficiencies
    .filter((p) => p.score < 70.0)
    .map((p) => ({
      id: p.conceptId,
      title: p.concept.title,
      score: p.score,
      topicId: p.concept.topicId,
    }));

  const queueCount = dueConcepts.length;
  const topDueTitles = dueConcepts.slice(0, 3).map((c) => c.title);
  const summaryCopy =
    queueCount === 0
      ? 'No concepts are due for review.'
      : topDueTitles.length === 1
        ? `${topDueTitles[0]}.`
        : topDueTitles.length === 2
          ? `${topDueTitles[0]} and ${topDueTitles[1]}.`
          : `${topDueTitles.slice(0, -1).join(', ')} and ${topDueTitles[topDueTitles.length - 1]}.`;

  const reviewQueue: ReviewQueueItem = {
    count: queueCount,
    dueConcepts,
    summaryCopy,
    dimensionNote:
      'Overall scores combine correctness, depth, tradeoffs and communication.',
  };

  // 3. Load sessions for trend calculations for in-scope topics
  const allUserSessions = await db.session.findMany({
    where: {
      userId,
      type: 'INTERVIEW',
      status: { in: ['COMPLETED', 'FAILED', 'ABANDONED'] },
    },
    select: {
      id: true,
      status: true,
      practice: true,
      baseline: true,
      startedAt: true,
      endedAt: true,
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
  });

  // Group sessions by topic
  const sessionsByTopic = new Map<string, SessionWithReport[]>();
  for (const s of allUserSessions) {
    const conf =
      s.config && typeof s.config === 'object'
        ? (s.config as Record<string, unknown>)
        : null;
    const isBaseline = Boolean(s.baseline || conf?.baseline);
    if (isBaseline) {
      const baselineTopics = Array.isArray(conf?.activeTopics)
        ? (conf.activeTopics as string[])
        : inScopeTopicIds;
      for (const bTopic of baselineTopics) {
        if (typeof bTopic === 'string') {
          const list = sessionsByTopic.get(bTopic) ?? [];
          list.push(s);
          sessionsByTopic.set(bTopic, list);
        }
      }
    } else {
      const topic = conf?.topic;
      if (topic && typeof topic === 'string') {
        const list = sessionsByTopic.get(topic) ?? [];
        list.push(s);
        sessionsByTopic.set(topic, list);
      }
    }
  }

  // If 0 total sessions, render 1 general empty trend card
  const trends: TrendSeriesItem[] = [];
  if (allUserSessions.length === 0) {
    trends.push({
      topicId: 'overall',
      topicTitle: 'Interview trend',
      sessionCount: 0,
      practiceCount: 0,
      partialCount: 0,
      state: 'empty',
      points: [],
      ariaLabel: 'No measured sessions recorded yet.',
    });
  } else {
    // Generate trend item for each in-scope topic
    for (const tid of inScopeTopicIds) {
      const topicSessions = sessionsByTopic.get(tid) ?? [];
      const trend = computeTrendSeries({
        topicId: tid,
        topicTitle: topicLabel(tid),
        sessions: topicSessions,
      });
      // Include topic trend if it has any sessions or if measured
      if (
        trend.sessionCount > 0 ||
        trend.practiceCount > 0 ||
        trend.partialCount > 0
      ) {
        trends.push(trend);
      }
    }

    // If all in-scope topics have 0 sessions, provide overall fallback empty trend
    if (trends.length === 0) {
      const fallbackId = inScopeTopicIds[0] ?? 'overall';
      const fallbackTitle = inScopeTopicIds[0]
        ? topicLabel(inScopeTopicIds[0])
        : 'Interview trend';
      trends.push({
        topicId: fallbackId,
        topicTitle: fallbackTitle,
        sessionCount: 0,
        practiceCount: 0,
        partialCount: 0,
        state: 'empty',
        points: [],
        ariaLabel: `No measured sessions for ${fallbackTitle}`,
      });
    }
  }

  // 4. Derive primary action recommendation
  const recommendation = deriveRecommendation({
    hasBaseline,
    isReportPending,
    trends,
    dueConcepts,
    unmeasuredActiveTopics: unmeasured,
  });

  return {
    topicReadiness: {
      measured,
      unmeasured,
      measuredCount: measured.length,
      unmeasuredCount: unmeasured.length,
    },
    recommendation,
    trends,
    reviewQueue,
    isReportPending,
  };
}

/**
 * Loads all 61 curriculum concepts grouped by topic for the Proficiency Map.
 */
export async function getProficiencyMapData(
  userId: string,
  db: DbClient = prisma,
): Promise<ProficiencyMapData> {
  const [concepts, proficiencies] = await Promise.all([
    db.concept.findMany({ orderBy: [{ topicId: 'asc' }, { id: 'asc' }] }),
    db.userConceptProficiency.findMany({
      where: { userId },
      select: { conceptId: true, score: true, assessed: true },
    }),
  ]);

  const profMap = new Map<string, { score: number; assessed: boolean }>();
  for (const p of proficiencies) {
    profMap.set(p.conceptId, p);
  }

  let totalMeasured = 0;
  const groups: ProficiencyTopicGroup[] = [];

  // Group concepts by topic
  const conceptsByTopic = new Map<string, typeof concepts>();
  for (const c of concepts) {
    const list = conceptsByTopic.get(c.topicId) ?? [];
    list.push(c);
    conceptsByTopic.set(c.topicId, list);
  }

  // Use defined TOPIC_IDS order
  for (const tid of TOPIC_IDS) {
    const tConcepts = conceptsByTopic.get(tid) ?? [];
    let topicMeasured = 0;

    const mappedConcepts = tConcepts.map((c) => {
      const prof = profMap.get(c.id);
      const assessed = prof?.assessed ?? false;
      const score = assessed ? prof!.score : null;

      if (assessed) {
        topicMeasured++;
        totalMeasured++;
      }

      const trackPercent =
        score !== null ? Math.round(Math.max(0, Math.min(100, score))) : 0;
      const formattedScore = score !== null ? (score / 10).toFixed(1) : '—';

      return {
        id: c.id,
        title: c.title,
        score,
        assessed,
        trackPercent,
        formattedScore,
      };
    });

    groups.push({
      topicId: tid,
      topicTitle: topicLabel(tid),
      concepts: mappedConcepts,
      measuredCount: topicMeasured,
      totalCount: tConcepts.length,
    });
  }

  return {
    topics: groups,
    totalMeasured,
    totalConcepts: concepts.length,
  };
}

function formatHistoryDate(date: Date, now = new Date()): string {
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round(
    (startOfDay(now).getTime() - startOfDay(date).getTime()) /
      (1000 * 60 * 60 * 24),
  );

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';

  const day = date.getDate();
  const month = date.toLocaleString('en-US', { month: 'short' });
  return `${day} ${month}`;
}

/**
 * Loads interview history list.
 */
export async function getInterviewHistoryData(
  userId: string,
  db: DbClient = prisma,
  limit = 50,
): Promise<HistorySessionItem[]> {
  const sessions = await db.session.findMany({
    where: {
      userId,
      type: 'INTERVIEW',
    },
    take: limit,
    select: {
      id: true,
      status: true,
      mode: true,
      resumable: true,
      practice: true,
      baseline: true,
      startedAt: true,
      endedAt: true,
      config: true,
      state: true,
      report: {
        select: {
          overall: true,
          dimensions: true,
          partial: true,
        },
      },
      messages: {
        where: { role: 'ASSISTANT' },
        orderBy: { createdAt: 'asc' },
        take: 1,
        select: { content: true },
      },
    },
    orderBy: {
      startedAt: 'desc',
    },
  });

  return sessions.map((s) => {
    const conf =
      s.config && typeof s.config === 'object'
        ? (s.config as Record<string, unknown>)
        : null;
    const topic =
      typeof conf?.topic === 'string'
        ? conf.topic
        : s.baseline
          ? 'baseline'
          : 'system-design';
    const stateObj =
      s.state && typeof s.state === 'object'
        ? (s.state as Record<string, unknown>)
        : null;
    const isPartial =
      s.report?.partial === true ||
      s.status === 'FAILED' ||
      s.status === 'ABANDONED' ||
      stateObj?.completionReason === 'MANUAL_END' ||
      stateObj?.completionReason === 'ABANDONED';
    const isPractice = s.practice;

    let sessionClass: 'normal' | 'practice' | 'partial';
    if (isPractice) {
      sessionClass = 'practice';
    } else if (isPartial) {
      sessionClass = 'partial';
    } else {
      sessionClass = 'normal';
    }

    const calculatedScore = s.report ? calculateSessionScore(s.report) : null;
    const isExcluded = sessionClass !== 'normal';
    const scoreLabel =
      isExcluded || calculatedScore === null
        ? 'Excluded'
        : calculatedScore.toFixed(1);

    const started = new Date(s.startedAt);
    const ended = s.endedAt ? new Date(s.endedAt) : started;
    const durationMs = Math.max(0, ended.getTime() - started.getTime());
    const durationMinutes = Math.max(1, Math.round(durationMs / 60000));

    // Question prompt summary
    const firstAssistantMsg = s.messages[0]?.content ?? '';
    const cleanPrompt = firstAssistantMsg
      .replace(/^#+\s*/, '')
      .split('\n')[0]
      .slice(0, 50);
    const questionPrompt =
      cleanPrompt.length > 0 ? cleanPrompt : topicLabel(topic);

    return {
      id: s.id,
      topicId: topic,
      topicTitle: topicLabel(topic),
      questionPrompt,
      dateLabel: formatHistoryDate(started),
      durationMinutes,
      sessionClass,
      resumable: s.resumable ?? false,
      score: calculatedScore,
      scoreLabel,
      hasReport: Boolean(s.report),
    };
  });
}
