import type { SessionClass } from '@/components/ui/session-marker';

export interface ReportDimensionScores {
  correctness: number;
  depth: number;
  tradeoffs: number;
  communication: number;
}

export interface ReportGapItem {
  conceptId: string;
  conceptTitle: string;
  severity: 'low' | 'medium' | 'high';
  note: string;
}

export interface ReportStrengthItem {
  conceptId: string;
  conceptTitle: string;
  note: string;
}

export interface ReportTranscriptTurn {
  id: string;
  role: 'INTERVIEWER' | 'YOU';
  content: string;
}

export interface ReportViewData {
  sessionId: string;
  topicId: string;
  topicTitle: string;
  sessionStyle: string;
  sessionLength: string;
  sessionClass: SessionClass;
  dateLabel: string;
  durationMinutes: number;
  overallScore: number;
  takeaway: string;
  modelAnswer: string;
  dimensionScores: ReportDimensionScores;
  gaps: ReportGapItem[];
  strengths: ReportStrengthItem[];
  transcript: ReportTranscriptTurn[];
  isPartial: boolean;
  isPractice: boolean;
  jobStatus: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | null;
  hasReport: boolean;
  feedbackVerdict: boolean | null;
  feedbackNote: string | null;
}

export type ReportFeedbackFilterVerdict =
  'all' | 'rated' | 'agree' | 'disagree' | 'unrated';

export interface ReportFeedbackUpdateResult {
  reportId: string;
  sessionId: string;
  feedbackVerdict: boolean | null;
  feedbackNote: string | null;
  updatedAt: Date;
}

export interface ReportFeedbackRecord {
  reportId: string;
  sessionId: string;
  topicId: string;
  topicTitle: string;
  sessionClass: SessionClass;
  overallScore: number;
  dimensionScores: ReportDimensionScores;
  takeaway: string;
  gapsCount: number;
  strengthsCount: number;
  gaps: ReportGapItem[];
  strengths: ReportStrengthItem[];
  feedbackVerdict: boolean | null;
  feedbackNote: string | null;
  sessionStartedAt: string;
  reportCreatedAt: string;
  feedbackUpdatedAt: string;
  dateLabel: string;
  transcript?: ReportTranscriptTurn[];
}

export interface ReportFeedbackSummary {
  totalReports: number;
  ratedCount: number;
  agreeCount: number;
  disagreeCount: number;
  unratedCount: number;
  withNotesCount: number;
  disagreementRatePercent: number | null;
}

export interface ReportFeedbackSet {
  summary: ReportFeedbackSummary;
  items: ReportFeedbackRecord[];
}

export interface ReportFeedbackQueryOptions {
  userId: string;
  verdict?: ReportFeedbackFilterVerdict;
  topicId?: string;
  hasNote?: boolean;
  includeTranscript?: boolean;
  limit?: number;
}
