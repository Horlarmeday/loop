import { getAllConcepts } from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import {
  deriveTakeawaySentence,
  formatReportDate,
  parseDimensionScores,
  parseReportGaps,
  parseReportStrengths,
  resolveReportSessionMeta,
  type DbClient,
} from './service';
import type {
  ReportFeedbackQueryOptions,
  ReportFeedbackRecord,
  ReportFeedbackSet,
  ReportFeedbackSummary,
  ReportFeedbackUpdateResult,
  ReportTranscriptTurn,
} from './types';

export type ReportFeedbackErrorCode =
  'SESSION_NOT_FOUND' | 'FORBIDDEN' | 'REPORT_NOT_FOUND';

export class ReportFeedbackError extends Error {
  readonly code: ReportFeedbackErrorCode;

  constructor(code: ReportFeedbackErrorCode, message: string) {
    super(message);
    this.name = 'ReportFeedbackError';
    this.code = code;
  }
}

/**
 * Pure summary aggregator over topic-scoped reports.
 * Leaves `disagreementRatePercent` as null when fewer than 2 reports are rated.
 */
export function summarizeReportFeedback(
  rows: ReadonlyArray<{
    feedbackVerdict: boolean | null;
    feedbackNote: string | null;
  }>,
): ReportFeedbackSummary {
  const totalReports = rows.length;
  let agreeCount = 0;
  let disagreeCount = 0;
  let withNotesCount = 0;

  for (const row of rows) {
    if (row.feedbackVerdict === true) {
      agreeCount += 1;
    } else if (row.feedbackVerdict === false) {
      disagreeCount += 1;
    }
    if (row.feedbackNote && row.feedbackNote.trim().length > 0) {
      withNotesCount += 1;
    }
  }

  const ratedCount = agreeCount + disagreeCount;
  const unratedCount = totalReports - ratedCount;
  const disagreementRatePercent =
    ratedCount >= 2 ? Math.round((disagreeCount / ratedCount) * 100) : null;

  return {
    totalReports,
    ratedCount,
    agreeCount,
    disagreeCount,
    unratedCount,
    withNotesCount,
    disagreementRatePercent,
  };
}

/**
 * Persists or clears user feedback (verdict and optional note) on a report.
 */
export async function saveReportFeedback(
  params: {
    sessionId: string;
    userId: string;
    verdict: boolean | null;
    note?: string | null;
  },
  db: DbClient = prisma,
): Promise<ReportFeedbackUpdateResult> {
  const session = await db.session.findUnique({
    where: { id: params.sessionId },
    select: {
      id: true,
      userId: true,
      report: {
        select: {
          id: true,
          feedbackVerdict: true,
          feedbackNote: true,
        },
      },
    },
  });

  if (!session) {
    throw new ReportFeedbackError('SESSION_NOT_FOUND', 'Session not found');
  }

  if (session.userId !== params.userId) {
    throw new ReportFeedbackError('FORBIDDEN', 'Forbidden');
  }

  if (!session.report) {
    throw new ReportFeedbackError(
      'REPORT_NOT_FOUND',
      'Report not found for this session',
    );
  }

  const nextNote =
    params.verdict === null
      ? null
      : params.note !== undefined
        ? params.note
        : session.report.feedbackNote;

  const updated = await db.report.update({
    where: { id: session.report.id },
    data: {
      feedbackVerdict: params.verdict,
      feedbackNote: nextNote,
    },
    select: {
      id: true,
      sessionId: true,
      feedbackVerdict: true,
      feedbackNote: true,
      updatedAt: true,
    },
  });

  return {
    reportId: updated.id,
    sessionId: updated.sessionId,
    feedbackVerdict: updated.feedbackVerdict ?? null,
    feedbackNote: updated.feedbackNote ?? null,
    updatedAt: updated.updatedAt,
  };
}

/**
 * Queries reports as a filterable feedback set (e.g. all disagreed reports with transcripts).
 */
export async function queryReportFeedback(
  options: ReportFeedbackQueryOptions,
  db: DbClient = prisma,
): Promise<ReportFeedbackSet> {
  const verdict = options.verdict ?? 'rated';
  const hasNote = options.hasNote ?? false;
  const includeTranscript = options.includeTranscript ?? false;
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));

  const rows = await db.report.findMany({
    where: { userId: options.userId },
    include: {
      session: {
        select: {
          id: true,
          status: true,
          practice: true,
          baseline: true,
          config: true,
          state: true,
          startedAt: true,
          ...(includeTranscript
            ? {
                messages: {
                  orderBy: { createdAt: 'asc' },
                  select: { id: true, role: true, content: true },
                },
              }
            : {}),
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const enriched = rows.map((row) => ({
    row,
    meta: resolveReportSessionMeta({
      config: row.session.config,
      state: row.session.state,
      status: row.session.status,
      practice: row.session.practice,
      baseline: row.session.baseline,
      report: { partial: row.partial },
    }),
  }));

  const topicScoped = options.topicId
    ? enriched.filter((entry) => entry.meta.topicId === options.topicId)
    : enriched;

  const summary = summarizeReportFeedback(topicScoped.map((e) => e.row));

  const filtered = topicScoped
    .filter(({ row }) => {
      if (verdict === 'rated' && row.feedbackVerdict === null) return false;
      if (verdict === 'agree' && row.feedbackVerdict !== true) return false;
      if (verdict === 'disagree' && row.feedbackVerdict !== false) return false;
      if (verdict === 'unrated' && row.feedbackVerdict !== null) return false;
      if (hasNote && (!row.feedbackNote || !row.feedbackNote.trim())) {
        return false;
      }
      return true;
    })
    .slice(0, limit);

  if (filtered.length === 0) {
    return { summary, items: [] };
  }

  const allConcepts = await getAllConcepts();
  const conceptMap = new Map<string, { title: string; summary: string }>();
  for (const c of allConcepts) {
    conceptMap.set(c.id, { title: c.title, summary: c.summary });
  }

  const items: ReportFeedbackRecord[] = filtered.map(({ row, meta }) => {
    const gaps = parseReportGaps(row.gaps, conceptMap);
    const strengths = parseReportStrengths(row.strengths, conceptMap);
    const dimensionScores = parseDimensionScores(row.dimensions);
    const overallScore =
      row.overall ??
      Math.round(
        (dimensionScores.correctness +
          dimensionScores.depth +
          dimensionScores.tradeoffs +
          dimensionScores.communication) /
          4,
      );
    const takeaway = deriveTakeawaySentence(gaps, strengths, overallScore);

    let transcript: ReportTranscriptTurn[] | undefined;
    if (includeTranscript) {
      const msgs =
        (
          row.session as {
            messages?: Array<{ id: string; role: string; content: string }>;
          }
        ).messages ?? [];
      transcript = msgs
        .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
        .map((m) => ({
          id: m.id,
          role: m.role === 'ASSISTANT' ? 'INTERVIEWER' : 'YOU',
          content: m.content,
        }));
    }

    const started = new Date(row.session.startedAt);
    const created = new Date(row.createdAt);
    const updated = new Date(row.updatedAt);

    return {
      reportId: row.id,
      sessionId: row.sessionId,
      topicId: meta.topicId,
      topicTitle: meta.topicTitle,
      sessionClass: meta.sessionClass,
      overallScore,
      dimensionScores,
      takeaway,
      gapsCount: gaps.length,
      strengthsCount: strengths.length,
      gaps,
      strengths,
      feedbackVerdict: row.feedbackVerdict ?? null,
      feedbackNote: row.feedbackNote ?? null,
      sessionStartedAt: started.toISOString(),
      reportCreatedAt: created.toISOString(),
      feedbackUpdatedAt: updated.toISOString(),
      dateLabel: formatReportDate(started),
      ...(transcript !== undefined ? { transcript } : {}),
    };
  });

  return { summary, items };
}
