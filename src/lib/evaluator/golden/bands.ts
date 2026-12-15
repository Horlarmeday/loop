import type { DimensionKey, GoldenQuality, ScoreBand } from './types';

export const DEFAULT_VARIANCE_RUNS = 5;

/**
 * ! ADR-0003: Real dimension scores cluster in 4-8, so a +/-1 spread (max - min <= 1)
 * ! already consumes ~20% of the usable range. Wider spreads render model noise as
 * ! progress on the dashboard trend line and MUST fail the gate.
 */
export const MAX_VARIANCE_SPREAD = 1;

/**
 * Minimum separation in mean overall score required between adjacent quality
 * tiers (strong -> mediocre -> weak) within a topic.
 */
export const MIN_RANKING_GAP = 1.5;

export const QUALITY_ORDER: readonly GoldenQuality[] = [
  'strong',
  'mediocre',
  'weak',
] as const;

export const QUALITY_OVERALL_BANDS: Record<GoldenQuality, ScoreBand> = {
  weak: [1, 4],
  mediocre: [4, 6],
  strong: [7, 10],
};

export const DIMENSION_KEYS: readonly DimensionKey[] = [
  'correctness',
  'depth',
  'tradeoffs',
  'communication',
] as const;
