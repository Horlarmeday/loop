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
