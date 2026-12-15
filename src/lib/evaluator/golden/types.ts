import type { ChatMessage } from '@/lib/model/types';
import type { TopicId } from '@/lib/session/labels';
import type { DimensionScores, EvaluatorResult, ReportData } from '../types';

export type GoldenQuality = 'strong' | 'mediocre' | 'weak';

export type ScoreBand = readonly [min: number, max: number];

export type DimensionKey = keyof DimensionScores;

export interface GoldenTranscriptFixture {
  id: string;
  topicId: TopicId;
  quality: GoldenQuality;
  title: string;
  rationale: string;
  expectedOverallBand: ScoreBand;
  expectedStrengthConceptIds: readonly string[];
  expectedGapConceptIds: readonly string[];
  transcript: readonly ChatMessage[];
}

export interface DimensionVariance {
  scores: number[];
  min: number;
  max: number;
  mean: number;
  spread: number;
  passed: boolean;
}

export interface VarianceSummary {
  runs: number;
  maxAllowedSpread: number;
  dimensions: Record<DimensionKey, DimensionVariance>;
  overall: DimensionVariance;
  passed: boolean;
}

export interface BandingResult {
  expectedBand: ScoreBand;
  overallScores: number[];
  outOfBandScores: number[];
  passed: boolean;
}

export interface ConceptSignalResult {
  expectedConceptIds: readonly string[];
  matchedRunCount: number;
  requiredRunCount: number;
  observedConceptIds: string[];
  passed: boolean;
}

export interface TranscriptGateResult {
  fixtureId: string;
  topicId: TopicId;
  quality: GoldenQuality;
  title: string;
  runs: EvaluatorResult[];
  reports: ReportData[];
  variance: VarianceSummary;
  banding: BandingResult;
  conceptSignal: ConceptSignalResult;
  hallucinationsDropped: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  passed: boolean;
  failures: string[];
}

export interface TopicRankingResult {
  topicId: TopicId;
  meanOverallByQuality: Record<GoldenQuality, number | null>;
  meanDimensionAverageByQuality: Record<GoldenQuality, number | null>;
  strongVsMediocreMargin: number | null;
  mediocreVsWeakMargin: number | null;
  minRequiredMargin: number;
  strictOrderPassed: boolean;
  marginPassed: boolean;
  dimensionOrderPassed: boolean;
  passed: boolean;
  failures: string[];
}

export interface TopicGateResult {
  topicId: TopicId;
  transcripts: TranscriptGateResult[];
  ranking: TopicRankingResult;
  passed: boolean;
}

export interface RubricAnchorCheckResult {
  passed: boolean;
  issues: string[];
}

export interface CostEstimateEntry {
  provider: string;
  model: string;
  calls: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  uncachedCostUsd: number | null;
  promptCachedCostUsd: number | null;
  pricingNote?: string;
}

export interface CostEstimate {
  topicsCount: number;
  fixturesCount: number;
  runsPerTranscript: number;
  totalCalls: number;
  estimates: CostEstimateEntry[];
}

export interface GoldenGateReport {
  generatedAt: string;
  model: {
    provider: string;
    model: string;
  };
  runsPerTranscript: number;
  maxAllowedSpread: number;
  minRankingGap: number;
  rubricAnchors: RubricAnchorCheckResult;
  topics: TopicGateResult[];
  totalCalls: number;
  totalTokensIn: number;
  totalTokensOut: number;
  totalCostUsd: number;
  passed: boolean;
  failures: string[];
}
