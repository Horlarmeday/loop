import type { ChatMessage } from '@/lib/model/types';
import type { SessionConfig } from '@/lib/session';

export type GapSeverity = 'low' | 'medium' | 'high';

export interface DimensionScores {
  correctness: number;
  depth: number;
  tradeoffs: number;
  communication: number;
}

export interface ReportStrength {
  conceptId: string;
  note: string;
}

export interface ReportGap {
  conceptId: string;
  severity: GapSeverity;
  note: string;
}

export interface ReportData {
  dimensions: DimensionScores;
  strengths: ReportStrength[];
  gaps: ReportGap[];
  modelAnswer: string;
  overall: number;
}

export interface SanitizeReportResult {
  report: ReportData;
  droppedStrengths: ReportStrength[];
  droppedGaps: ReportGap[];
}

export interface EvaluatorConceptScope {
  id: string;
  title: string;
  summary: string;
}

export interface EvaluatorInput {
  sessionId: string;
  config: SessionConfig;
  transcript: ChatMessage[];
  conceptsInScope: EvaluatorConceptScope[];
}

export interface EvaluatorResult {
  report: ReportData;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  model: string;
  provider: string;
  attempts: number;
  droppedStrengths: ReportStrength[];
  droppedGaps: ReportGap[];
}
