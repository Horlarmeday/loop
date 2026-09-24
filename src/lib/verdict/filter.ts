import type { MeasuredSessionSummary } from './types';

export interface RawSessionRecord {
  id: string;
  status?: string | null;
  practice: boolean;
  baseline?: boolean;
  startedAt: Date;
  config?: unknown;
  state?: unknown;
  report?: {
    overall?: number | null;
    dimensions?: unknown;
    partial?: boolean | null;
  } | null;
}

/**
 * Parses dimension scores from report JSON safely.
 */
export function extractDimensionScores(dimensions: unknown): {
  correctness: number;
  depth: number;
  tradeoffs: number;
  communication: number;
} | null {
  if (
    !dimensions ||
    typeof dimensions !== 'object' ||
    Array.isArray(dimensions)
  ) {
    return null;
  }

  const d = dimensions as Record<string, unknown>;
  const correctness = Number(d.correctness);
  const depth = Number(d.depth);
  const tradeoffs = Number(d.tradeoffs);
  const communication = Number(d.communication);

  if (
    Number.isNaN(correctness) ||
    Number.isNaN(depth) ||
    Number.isNaN(tradeoffs) ||
    Number.isNaN(communication)
  ) {
    return null;
  }

  return {
    correctness,
    depth,
    tradeoffs,
    communication,
  };
}

/**
 * Pure filter that isolates full, completed, measured interview sessions.
 *
 * Exclusions:
 * - Practice sessions (`practice === true`) per ADR-0009
 * - Partial sessions (`report.partial === true`, `status === 'ABANDONED'`, manual end) per ADR-0010
 * - Baseline onboarding sessions (`baseline === true`) as they are 1-question measurements, not full loops
 * - Uncompleted or failed sessions (`status !== 'COMPLETED'`)
 * - Sessions without an evaluated report
 */
export function filterMeasuredSessions(
  sessions: RawSessionRecord[],
): MeasuredSessionSummary[] {
  const measured: MeasuredSessionSummary[] = [];

  for (const s of sessions) {
    // 1. Strict Practice & Baseline exclusions (full sessions only)
    if (s.practice || s.baseline) {
      continue;
    }

    // 2. Strict Status & Partial exclusions
    const stateObj =
      s.state && typeof s.state === 'object'
        ? (s.state as Record<string, unknown>)
        : null;

    const isPartial =
      s.report?.partial === true ||
      s.status === 'ABANDONED' ||
      s.status === 'FAILED' ||
      stateObj?.completionReason === 'MANUAL_END' ||
      stateObj?.completionReason === 'ABANDONED';

    if (isPartial) {
      continue;
    }

    if (s.status !== 'COMPLETED') {
      continue;
    }

    if (!s.report) {
      continue;
    }

    // 3. Extract dimensions
    const dimensions = extractDimensionScores(s.report.dimensions);
    if (!dimensions) {
      if (typeof s.report.overall === 'number') {
        const ov = Math.round(s.report.overall * 10) / 10;
        measured.push({
          id: s.id,
          startedAt: new Date(s.startedAt),
          score: ov,
          dimensions: {
            correctness: ov,
            depth: ov,
            tradeoffs: ov,
            communication: ov,
          },
        });
      }
      continue;
    }

    const avg =
      (dimensions.correctness +
        dimensions.depth +
        dimensions.tradeoffs +
        dimensions.communication) /
      4;
    const score = Math.round(avg * 10) / 10;

    measured.push({
      id: s.id,
      startedAt: new Date(s.startedAt),
      score,
      dimensions,
    });
  }

  // Sort chronological
  measured.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());

  return measured;
}
