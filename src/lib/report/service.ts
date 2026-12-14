import { getAllConcepts } from '@/lib/curriculum';
import { prisma } from '@/lib/db';
import { topicLabel, styleLabel, lengthLabel } from '@/lib/session/labels';
import type {
  ReportDimensionScores,
  ReportGapItem,
  ReportStrengthItem,
  ReportTranscriptTurn,
  ReportViewData,
} from './types';
import type { SessionClass } from '@/components/ui/session-marker';

export type DbClient = typeof prisma;

interface RawGap {
  conceptId?: unknown;
  severity?: unknown;
  note?: unknown;
}

interface RawStrength {
  conceptId?: unknown;
  note?: unknown;
}

interface RawDimensions {
  correctness?: unknown;
  depth?: unknown;
  tradeoffs?: unknown;
  communication?: unknown;
}

/**
 * Derives the single most important actionable takeaway sentence for the candidate.
 *
 * ! DESIGN.md §6: Lead with one specific sentence naming the most important thing to fix.
 * ! Prioritizes highest-severity gap, then medium/low, then fallbacks if none detected.
 */
export function deriveTakeawaySentence(
  gaps: ReportGapItem[],
  strengths: ReportStrengthItem[],
  overallScore: number,
): string {
  const highGap = gaps.find((g) => g.severity === 'high');
  if (highGap && highGap.note.trim()) {
    return cleanTakeawaySentence(highGap.note);
  }

  const medGap = gaps.find((g) => g.severity === 'medium');
  if (medGap && medGap.note.trim()) {
    return cleanTakeawaySentence(medGap.note);
  }

  const lowGap = gaps.find((g) => g.severity === 'low');
  if (lowGap && lowGap.note.trim()) {
    return cleanTakeawaySentence(lowGap.note);
  }

  if (strengths.length > 0 && overallScore >= 7) {
    return 'Demonstrated sound core principles across all covered dimensions with no critical gaps identified.';
  }

  return 'Quantify trade-offs and clarify failure modes directly before presenting architecture choices.';
}

function cleanTakeawaySentence(note: string): string {
  const trimmed = note.trim();
  if (!trimmed) return trimmed;
  // Ensure starts capitalized and ends with a period
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return capitalized.endsWith('.') ? capitalized : `${capitalized}.`;
}

export function formatReportDate(date: Date, now = new Date()): string {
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

export interface ReportSessionMeta {
  topicId: string;
  topicTitle: string;
  sessionStyle: string;
  sessionLength: string;
  isPartial: boolean;
  isPractice: boolean;
  sessionClass: SessionClass;
}

export function resolveReportSessionMeta(session: {
  config: unknown;
  state: unknown;
  status: string;
  practice: boolean;
  baseline: boolean;
  report?: { partial: boolean } | null;
}): ReportSessionMeta {
  const configObj =
    session.config && typeof session.config === 'object'
      ? (session.config as Record<string, unknown>)
      : null;

  const topicId =
    typeof configObj?.topic === 'string'
      ? configObj.topic
      : session.baseline
        ? 'baseline'
        : 'system-design';

  const styleRaw =
    typeof configObj?.style === 'string' ? configObj.style : 'big tech';
  const lengthRaw =
    typeof configObj?.length === 'string' ? configObj.length : 'standard';

  const stateObj =
    session.state && typeof session.state === 'object'
      ? (session.state as Record<string, unknown>)
      : null;

  const isPartial =
    session.report?.partial === true ||
    session.status === 'ABANDONED' ||
    session.status === 'FAILED' ||
    stateObj?.completionReason === 'MANUAL_END' ||
    stateObj?.completionReason === 'ABANDONED';

  const isPractice = session.practice;

  let sessionClass: SessionClass;
  if (isPractice) {
    sessionClass = 'practice';
  } else if (isPartial) {
    sessionClass = 'partial';
  } else {
    sessionClass = 'normal';
  }

  return {
    topicId,
    topicTitle: topicLabel(topicId),
    sessionStyle: styleLabel(styleRaw),
    sessionLength: lengthLabel(lengthRaw),
    isPartial,
    isPractice,
    sessionClass,
  };
}

export function parseDimensionScores(raw: unknown): ReportDimensionScores {
  const rawDims = (raw && typeof raw === 'object' ? raw : {}) as RawDimensions;
  return {
    correctness: Number(rawDims.correctness) || 5,
    depth: Number(rawDims.depth) || 5,
    tradeoffs: Number(rawDims.tradeoffs) || 5,
    communication: Number(rawDims.communication) || 5,
  };
}

export function parseReportGaps(
  raw: unknown,
  conceptMap: Map<string, { title: string; summary: string }>,
): ReportGapItem[] {
  const rawGaps = (Array.isArray(raw) ? raw : []) as RawGap[];
  return rawGaps.map((g) => {
    const cId = typeof g.conceptId === 'string' ? g.conceptId : '';
    const resolved = conceptMap.get(cId);
    const severityRaw = String(g.severity);
    const severity: 'low' | 'medium' | 'high' =
      severityRaw === 'high' ||
      severityRaw === 'medium' ||
      severityRaw === 'low'
        ? severityRaw
        : 'medium';

    return {
      conceptId: cId,
      conceptTitle: resolved?.title ?? cId,
      severity,
      note: typeof g.note === 'string' ? g.note : '',
    };
  });
}

export function parseReportStrengths(
  raw: unknown,
  conceptMap: Map<string, { title: string; summary: string }>,
): ReportStrengthItem[] {
  const rawStrengths = (Array.isArray(raw) ? raw : []) as RawStrength[];
  return rawStrengths.map((s) => {
    const cId = typeof s.conceptId === 'string' ? s.conceptId : '';
    const resolved = conceptMap.get(cId);
    return {
      conceptId: cId,
      conceptTitle: resolved?.title ?? cId,
      note: typeof s.note === 'string' ? s.note : '',
    };
  });
}

/**
 * Loads and constructs all data required for the Report UI.
 */
export async function getReportViewData(
  sessionId: string,
  userId: string,
  db: DbClient = prisma,
): Promise<ReportViewData | null> {
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: {
      report: true,
      reportJob: true,
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (
    !session ||
    session.userId !== userId ||
    (!session.report && !session.reportJob)
  ) {
    return null;
  }

  const {
    topicId,
    topicTitle,
    sessionStyle,
    sessionLength,
    isPartial,
    isPractice,
    sessionClass,
  } = resolveReportSessionMeta(session);

  const started = new Date(session.startedAt);
  const ended = session.endedAt ? new Date(session.endedAt) : started;
  const durationMs = Math.max(0, ended.getTime() - started.getTime());
  const durationMinutes = Math.max(1, Math.round(durationMs / 60000));
  const jobStatus = session.reportJob?.status ?? null;

  if (!session.report) {
    return {
      sessionId: session.id,
      topicId,
      topicTitle,
      sessionStyle,
      sessionLength,
      sessionClass,
      dateLabel: formatReportDate(started),
      durationMinutes,
      overallScore: 0,
      takeaway: '',
      modelAnswer: '',
      dimensionScores: {
        correctness: 0,
        depth: 0,
        tradeoffs: 0,
        communication: 0,
      },
      gaps: [],
      strengths: [],
      transcript: [],
      isPartial,
      isPractice,
      jobStatus,
      hasReport: false,
      feedbackVerdict: null,
      feedbackNote: null,
    };
  }

  const allConcepts = await getAllConcepts();
  const conceptMap = new Map<string, { title: string; summary: string }>();
  for (const c of allConcepts) {
    conceptMap.set(c.id, { title: c.title, summary: c.summary });
  }

  const gaps = parseReportGaps(session.report.gaps, conceptMap);
  const strengths = parseReportStrengths(session.report.strengths, conceptMap);
  const dimensionScores = parseDimensionScores(session.report.dimensions);

  const overallScore =
    session.report.overall ??
    Math.round(
      (dimensionScores.correctness +
        dimensionScores.depth +
        dimensionScores.tradeoffs +
        dimensionScores.communication) /
        4,
    );

  const takeaway = deriveTakeawaySentence(gaps, strengths, overallScore);
  const modelAnswer = session.report.modelAnswer ?? '';

  const transcript: ReportTranscriptTurn[] = session.messages
    .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
    .map((m) => ({
      id: m.id,
      role: m.role === 'ASSISTANT' ? 'INTERVIEWER' : 'YOU',
      content: m.content,
    }));

  return {
    sessionId: session.id,
    topicId,
    topicTitle,
    sessionStyle,
    sessionLength,
    sessionClass,
    dateLabel: formatReportDate(started),
    durationMinutes,
    overallScore,
    takeaway,
    modelAnswer,
    dimensionScores,
    gaps,
    strengths,
    transcript,
    isPartial,
    isPractice,
    jobStatus,
    hasReport: true,
    feedbackVerdict: session.report.feedbackVerdict ?? null,
    feedbackNote: session.report.feedbackNote ?? null,
  };
}
