import type { GapSeverity } from '@/lib/evaluator/types';

export const EVIDENCE_FACTORS = {
  INTERVIEW_STRENGTH: 0.2,
  INTERVIEW_GAP_HIGH: 0.2,
  INTERVIEW_GAP_MEDIUM: 0.1,
  INTERVIEW_GAP_LOW: 0.05,
  QUIZ_CORRECT: 0.05,
  QUIZ_WRONG: 0.05,
  ARTICULATION_STRONG: 0.05,
  ARTICULATION_SHAKY: 0.05,
  ARTICULATION_GAP: 0.1,
} as const;

export type ArticulationVerdict = 'STRONG' | 'SHAKY' | 'GAP';

export interface ArticulationOutcome {
  verdict: ArticulationVerdict;
  isApproved?: boolean;
}

export const BASELINE_SCORE = 50.0;

export interface ConceptProficiencyState {
  score: number;
  assessed: boolean;
  reps?: number;
  easeFactor?: number;
  intervalDays?: number;
  nextReviewAt?: Date;
  delta?: number;
}

export interface QuizOutcome {
  correct: boolean;
  isApproved?: boolean;
  firstTry?: boolean;
  reExplain?: boolean;
}

export interface InterviewStrengthOutcome {
  conceptId: string;
  isApproved?: boolean;
}

export interface InterviewGapOutcome {
  conceptId: string;
  severity: GapSeverity;
  isApproved?: boolean;
}

export interface TopicReadinessResult {
  topicId: string;
  score: number | null;
  assessedCount: number;
  totalCount: number;
}

export type Sm2Outcome =
  | { type: 'quiz'; correct: boolean; firstTry?: boolean; reExplain?: boolean }
  | { type: 'gap'; severity: GapSeverity };

export const PROFICIENCY_EVENT_SOURCES = [
  'INTERVIEW_REPORT',
  'TUTOR_QUIZ',
  'TUTOR_ARTICULATION',
] as const;

export type ProficiencyEventSource = (typeof PROFICIENCY_EVENT_SOURCES)[number];

export const MAX_EVIDENCE_NOTE_LENGTH = 500;
export const DEFAULT_PROFICIENCY_EVENTS_LIMIT = 1000;
export const MAX_PROFICIENCY_EVENTS_LIMIT = 5000;

export type InterviewReportEvidenceItem =
  | { kind: 'strength'; note: string }
  | { kind: 'gap'; severity: GapSeverity; note: string }
  | { kind: 'baseline_neutral' };

export type ProficiencyEventEvidence =
  | { kind: 'interview_report'; items: InterviewReportEvidenceItem[] }
  | {
      kind: 'tutor_quiz';
      correct: boolean;
      firstTry?: boolean;
      reExplain?: boolean;
      summary?: string;
    }
  | {
      kind: 'tutor_articulation';
      verdict: ArticulationVerdict;
      summary?: string;
    };

export interface ProficiencyEventRecord {
  id: string;
  userId: string;
  conceptId: string;
  sessionId: string | null;
  source: ProficiencyEventSource;
  scoreBefore: number | null;
  scoreAfter: number;
  delta: number;
  practice: boolean;
  partial: boolean;
  baseline: boolean;
  approved: boolean;
  evidence: ProficiencyEventEvidence | null;
  createdAt: Date;
}

export interface ProficiencyHistoryFilter {
  excludePractice?: boolean;
  excludePartial?: boolean;
  excludeBaseline?: boolean;
  sources?: ProficiencyEventSource[];
  since?: Date;
  until?: Date;
}

export interface ExcludedEventCounts {
  practice: number;
  partial: number;
  baseline: number;
  source: number;
}

export interface ConceptHistoryPoint {
  eventId: string;
  sessionId: string | null;
  source: ProficiencyEventSource;
  scoreBefore: number | null;
  scoreAfter: number;
  delta: number;
  practice: boolean;
  partial: boolean;
  baseline: boolean;
  approved: boolean;
  evidence: ProficiencyEventEvidence | null;
  createdAt: Date;
}

export interface ConceptProficiencyHistory {
  conceptId: string;
  points: ConceptHistoryPoint[];
  excludedCounts: ExcludedEventCounts;
  earliestScore: number | null;
  latestScore: number | null;
  netDelta: number | null;
}

export interface TopicHistoryPoint {
  timestamp: Date;
  sessionId: string | null;
  source: ProficiencyEventSource;
  practice: boolean;
  partial: boolean;
  baseline: boolean;
  score: number;
  assessedCount: number;
  totalCount: number;
  changedConceptIds: string[];
}

export interface TopicProficiencyHistory {
  topicId: string;
  totalConceptCount: number;
  points: TopicHistoryPoint[];
  excludedCounts: ExcludedEventCounts;
  earliestScore: number | null;
  latestScore: number | null;
  netDelta: number | null;
}
