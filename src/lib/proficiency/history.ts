import { z } from 'zod';
import type { ReportData } from '@/lib/evaluator/types';
import {
  MAX_EVIDENCE_NOTE_LENGTH,
  PROFICIENCY_EVENT_SOURCES,
  type ArticulationVerdict,
  type ConceptHistoryPoint,
  type ConceptProficiencyHistory,
  type ExcludedEventCounts,
  type InterviewReportEvidenceItem,
  type ProficiencyEventEvidence,
  type ProficiencyEventRecord,
  type ProficiencyEventSource,
  type ProficiencyHistoryFilter,
  type TopicHistoryPoint,
  type TopicProficiencyHistory,
} from './types';

export const proficiencyEventSourceSchema = z.enum(PROFICIENCY_EVENT_SOURCES);

const interviewReportEvidenceItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('strength'),
    note: z.string(),
  }),
  z.object({
    kind: z.literal('gap'),
    severity: z.enum(['low', 'medium', 'high']),
    note: z.string(),
  }),
  z.object({
    kind: z.literal('baseline_neutral'),
  }),
]);

export const proficiencyEventEvidenceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('interview_report'),
    items: z.array(interviewReportEvidenceItemSchema),
  }),
  z.object({
    kind: z.literal('tutor_quiz'),
    correct: z.boolean(),
    firstTry: z.boolean().optional(),
    reExplain: z.boolean().optional(),
    summary: z.string().optional(),
  }),
  z.object({
    kind: z.literal('tutor_articulation'),
    verdict: z.enum(['STRONG', 'SHAKY', 'GAP']),
    summary: z.string().optional(),
  }),
]);

/**
 * Trims and caps evidence text at MAX_EVIDENCE_NOTE_LENGTH so append-only
 * rows stay bounded in Postgres.
 */
export function truncateEvidenceNote(note: string): string {
  const trimmed = note.trim();
  if (trimmed.length <= MAX_EVIDENCE_NOTE_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_EVIDENCE_NOTE_LENGTH - 3)}...`;
}

/**
 * Safely parses stored Json evidence on read, returning null if malformed.
 */
export function parseProficiencyEvidence(
  raw: unknown,
): ProficiencyEventEvidence | null {
  const parsed = proficiencyEventEvidenceSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Collects all report strengths and gaps matching a concept into a bounded
 * evidence payload (or baseline_neutral when a baseline session touched the
 * concept with neither strengths nor gaps).
 */
export function buildInterviewConceptEvidence(opts: {
  conceptId: string;
  report: ReportData;
  isBaselineNeutral: boolean;
}): ProficiencyEventEvidence {
  const items: InterviewReportEvidenceItem[] = [];

  for (const strength of opts.report.strengths) {
    if (strength.conceptId === opts.conceptId) {
      items.push({
        kind: 'strength',
        note: truncateEvidenceNote(strength.note),
      });
    }
  }

  for (const gap of opts.report.gaps) {
    if (gap.conceptId === opts.conceptId) {
      items.push({
        kind: 'gap',
        severity: gap.severity,
        note: truncateEvidenceNote(gap.note),
      });
    }
  }

  if (items.length === 0 && opts.isBaselineNeutral) {
    items.push({ kind: 'baseline_neutral' });
  }

  return {
    kind: 'interview_report',
    items,
  };
}

export type TutorOutcomeForEvidence =
  | {
      kind: 'quiz';
      correct: boolean;
      firstTry?: boolean;
      reExplain?: boolean;
    }
  | {
      kind: 'articulation';
      verdict: ArticulationVerdict;
    };

/**
 * Builds typed, bounded evidence for a tutor quiz or articulation write.
 */
export function buildTutorEvidence(opts: {
  outcome: TutorOutcomeForEvidence;
  summary?: string;
}): ProficiencyEventEvidence {
  const truncatedSummary =
    opts.summary !== undefined ? truncateEvidenceNote(opts.summary) : undefined;

  if (opts.outcome.kind === 'quiz') {
    return {
      kind: 'tutor_quiz',
      correct: opts.outcome.correct,
      ...(opts.outcome.firstTry !== undefined
        ? { firstTry: opts.outcome.firstTry }
        : {}),
      ...(opts.outcome.reExplain !== undefined
        ? { reExplain: opts.outcome.reExplain }
        : {}),
      ...(truncatedSummary ? { summary: truncatedSummary } : {}),
    };
  }

  return {
    kind: 'tutor_articulation',
    verdict: opts.outcome.verdict,
    ...(truncatedSummary ? { summary: truncatedSummary } : {}),
  };
}

function compareEventsChronological(
  a: { createdAt: Date; id: string },
  b: { createdAt: Date; id: string },
): number {
  const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
  if (timeDiff !== 0) return timeDiff;
  return a.id.localeCompare(b.id);
}

function classifyExclusion(
  event: ProficiencyEventRecord,
  opts: {
    excludePractice: boolean;
    excludePartial: boolean;
    excludeBaseline: boolean;
    sourceSet: Set<ProficiencyEventSource> | null;
  },
): keyof ExcludedEventCounts | null {
  if (opts.excludePractice && event.practice) {
    return 'practice';
  }
  if (opts.excludePartial && event.partial) {
    return 'partial';
  }
  if (opts.excludeBaseline && event.baseline) {
    return 'baseline';
  }
  if (opts.sourceSet && !opts.sourceSet.has(event.source)) {
    return 'source';
  }
  return null;
}

function normalizeFilter(filter?: ProficiencyHistoryFilter) {
  return {
    excludePractice: filter?.excludePractice ?? true,
    excludePartial: filter?.excludePartial ?? true,
    excludeBaseline: filter?.excludeBaseline ?? false,
    sourceSet: filter?.sources ? new Set(filter.sources) : null,
    sinceMs: filter?.since ? filter.since.getTime() : null,
    untilMs: filter?.until ? filter.until.getTime() : null,
  };
}

/**
 * Filters proficiency events chronologically.
 *
 * Practice and partial sessions are excluded by default (ADR-0009, ADR-0010),
 * while baseline events are included by default (ADR-0002).
 * Events outside [since, until] are omitted without incrementing excludedCounts.
 */
export function filterProficiencyEvents(
  events: ProficiencyEventRecord[],
  filter?: ProficiencyHistoryFilter,
): {
  included: ProficiencyEventRecord[];
  excludedCounts: ExcludedEventCounts;
} {
  const norm = normalizeFilter(filter);
  const excludedCounts: ExcludedEventCounts = {
    practice: 0,
    partial: 0,
    baseline: 0,
    source: 0,
  };

  const sorted = [...events].sort(compareEventsChronological);
  const included: ProficiencyEventRecord[] = [];

  for (const event of sorted) {
    const ms = event.createdAt.getTime();
    if (norm.sinceMs !== null && ms < norm.sinceMs) continue;
    if (norm.untilMs !== null && ms > norm.untilMs) continue;

    const exclusion = classifyExclusion(event, norm);
    if (exclusion) {
      excludedCounts[exclusion]++;
      continue;
    }

    included.push(event);
  }

  return { included, excludedCounts };
}

/**
 * Reconstructs chronological score movement for a single concept.
 */
export function reconstructConceptHistory(opts: {
  conceptId: string;
  events: ProficiencyEventRecord[];
  filter?: ProficiencyHistoryFilter;
}): ConceptProficiencyHistory {
  const conceptEvents = opts.events.filter(
    (e) => e.conceptId === opts.conceptId,
  );
  const { included, excludedCounts } = filterProficiencyEvents(
    conceptEvents,
    opts.filter,
  );

  const points: ConceptHistoryPoint[] = included.map((e) => ({
    eventId: e.id,
    sessionId: e.sessionId,
    source: e.source,
    scoreBefore: e.scoreBefore,
    scoreAfter: e.scoreAfter,
    delta: e.delta,
    practice: e.practice,
    partial: e.partial,
    baseline: e.baseline,
    approved: e.approved,
    evidence: e.evidence,
    createdAt: e.createdAt,
  }));

  const earliestScore = points.length > 0 ? points[0].scoreAfter : null;
  const latestScore =
    points.length > 0 ? points[points.length - 1].scoreAfter : null;
  const netDelta =
    earliestScore !== null && latestScore !== null && points.length >= 2
      ? latestScore - earliestScore
      : null;

  return {
    conceptId: opts.conceptId,
    points,
    excludedCounts,
    earliestScore,
    latestScore,
    netDelta,
  };
}

interface EventBatch {
  timestamp: Date;
  firstEventId: string;
  sessionId: string | null;
  source: ProficiencyEventSource;
  practice: boolean;
  partial: boolean;
  baseline: boolean;
  events: ProficiencyEventRecord[];
}

/**
 * Reconstructs chronological topic-level proficiency movement.
 *
 * Semantics match `calculateTopicReadiness` and ADR-0002:
 * - Unassessed concepts are strictly excluded until first assessed.
 * - Untouched concepts carry forward their most recent assessed score.
 * - Multi-concept INTERVIEW_REPORT writes from the same session collapse into
 *   one atomic topic point so partial intermediate averages are never emitted.
 * - Pre-`since` qualifying events still seed carried-forward concept scores
 *   before emitting points within [since, until].
 */
export function reconstructTopicHistory(opts: {
  topicId: string;
  conceptIds: string[];
  events: ProficiencyEventRecord[];
  filter?: ProficiencyHistoryFilter;
}): TopicProficiencyHistory {
  const uniqueConceptIds = Array.from(new Set(opts.conceptIds));
  const conceptSet = new Set(uniqueConceptIds);
  const totalConceptCount = uniqueConceptIds.length;
  const norm = normalizeFilter(opts.filter);

  const excludedCounts: ExcludedEventCounts = {
    practice: 0,
    partial: 0,
    baseline: 0,
    source: 0,
  };

  if (totalConceptCount === 0) {
    return {
      topicId: opts.topicId,
      totalConceptCount: 0,
      points: [],
      excludedCounts,
      earliestScore: null,
      latestScore: null,
      netDelta: null,
    };
  }

  const relevantSorted = opts.events
    .filter((e) => {
      if (!conceptSet.has(e.conceptId)) return false;
      if (norm.untilMs !== null && e.createdAt.getTime() > norm.untilMs) {
        return false;
      }
      return true;
    })
    .sort(compareEventsChronological);

  const qualifying: ProficiencyEventRecord[] = [];
  for (const event of relevantSorted) {
    const ms = event.createdAt.getTime();
    const exclusion = classifyExclusion(event, norm);
    if (exclusion) {
      if (norm.sinceMs === null || ms >= norm.sinceMs) {
        excludedCounts[exclusion]++;
      }
      continue;
    }
    qualifying.push(event);
  }

  // Group qualifying events into atomic batches
  const batches: EventBatch[] = [];
  const reportBatchesBySession = new Map<string, EventBatch>();

  for (const event of qualifying) {
    if (event.source === 'INTERVIEW_REPORT' && event.sessionId) {
      const existingBatch = reportBatchesBySession.get(event.sessionId);
      if (existingBatch) {
        existingBatch.events.push(event);
        if (event.createdAt.getTime() > existingBatch.timestamp.getTime()) {
          existingBatch.timestamp = event.createdAt;
        }
        continue;
      }

      const batch: EventBatch = {
        timestamp: event.createdAt,
        firstEventId: event.id,
        sessionId: event.sessionId,
        source: event.source,
        practice: event.practice,
        partial: event.partial,
        baseline: event.baseline,
        events: [event],
      };
      reportBatchesBySession.set(event.sessionId, batch);
      batches.push(batch);
      continue;
    }

    if (event.source === 'INTERVIEW_REPORT' && event.sessionId === null) {
      const prevBatch = batches[batches.length - 1];
      if (
        prevBatch &&
        prevBatch.source === 'INTERVIEW_REPORT' &&
        prevBatch.sessionId === null &&
        prevBatch.timestamp.getTime() === event.createdAt.getTime() &&
        prevBatch.practice === event.practice &&
        prevBatch.partial === event.partial &&
        prevBatch.baseline === event.baseline
      ) {
        prevBatch.events.push(event);
        continue;
      }
    }

    batches.push({
      timestamp: event.createdAt,
      firstEventId: event.id,
      sessionId: event.sessionId,
      source: event.source,
      practice: event.practice,
      partial: event.partial,
      baseline: event.baseline,
      events: [event],
    });
  }

  batches.sort((a, b) => {
    const timeDiff = a.timestamp.getTime() - b.timestamp.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.firstEventId.localeCompare(b.firstEventId);
  });

  const latestScoreByConcept = new Map<string, number>();
  const points: TopicHistoryPoint[] = [];

  for (const batch of batches) {
    const changedSet = new Set<string>();
    for (const ev of batch.events) {
      latestScoreByConcept.set(ev.conceptId, ev.scoreAfter);
      changedSet.add(ev.conceptId);
    }

    const batchMs = batch.timestamp.getTime();
    if (norm.sinceMs !== null && batchMs < norm.sinceMs) {
      continue;
    }

    let sum = 0;
    for (const score of latestScoreByConcept.values()) {
      sum += score;
    }

    const assessedCount = latestScoreByConcept.size;
    if (assessedCount === 0) continue;

    points.push({
      timestamp: batch.timestamp,
      sessionId: batch.sessionId,
      source: batch.source,
      practice: batch.practice,
      partial: batch.partial,
      baseline: batch.baseline,
      score: sum / assessedCount,
      assessedCount,
      totalCount: totalConceptCount,
      changedConceptIds: Array.from(changedSet).sort(),
    });
  }

  const earliestScore = points.length > 0 ? points[0].score : null;
  const latestScore =
    points.length > 0 ? points[points.length - 1].score : null;
  const netDelta =
    earliestScore !== null && latestScore !== null && points.length >= 2
      ? latestScore - earliestScore
      : null;

  return {
    topicId: opts.topicId,
    totalConceptCount,
    points,
    excludedCounts,
    earliestScore,
    latestScore,
    netDelta,
  };
}
