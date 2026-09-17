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
}
