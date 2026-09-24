export type VerdictStatus = 'PASS' | 'NOT_READY';

export type CalibrationStatus = 'uncalibrated' | 'calibrated';

export interface NamedBar {
  id: string;
  topicId: string;
  title: string;
  targetLevel: 'senior';
  description: string;
  expectations: readonly string[];
}

export interface RealInterviewOutcome {
  id: string;
  userId: string;
  topicId: string;
  date: Date;
  passed: boolean;
  standingVerdict: VerdictStatus;
  notes?: string | null;
}

export interface ConceptProficiencyInput {
  conceptId: string;
  title: string;
  score: number;
  assessed: boolean;
}

export interface MeasuredSessionSummary {
  id: string;
  startedAt: Date;
  score: number;
  dimensions: {
    correctness: number;
    depth: number;
    tradeoffs: number;
    communication: number;
  };
}

export interface VerdictEvidence {
  assessedCount: number;
  totalCount: number;
  coveragePercent: number;
  topicScore: number | null;
  measuredSessionCount: number;
  averageSessionScore: number | null;
  failingConcepts: Array<{ id: string; title: string; score: number }>;
  lowestDimension: {
    name: 'correctness' | 'depth' | 'tradeoffs' | 'communication';
    averageScore: number;
  } | null;
  recentScoreDelta: number | null;
  isRegression: boolean;
}

export interface TopicVerdict {
  topicId: string;
  topicTitle: string;
  namedBar: NamedBar;
  status: VerdictStatus;
  blockingReason: string | null;
  calibration: {
    status: CalibrationStatus;
    sampleSize: number;
    label: string;
    accuracyPercent: number | null;
  };
  evidence: VerdictEvidence;
  evaluatedAt: Date;
}

export interface VerdictInput {
  topicId: string;
  topicTitle?: string;
  concepts: ConceptProficiencyInput[];
  measuredSessions: MeasuredSessionSummary[];
  outcomes?: RealInterviewOutcome[];
  now?: Date;
}

export const VERDICT_THRESHOLDS = {
  MIN_COVERAGE_PERCENT: 70,
  MIN_CONCEPT_SCORE_FLOOR: 70.0,
  MIN_TOPIC_PROFICIENCY: 75.0,
  MIN_MEASURED_SESSIONS: 2,
  MIN_SESSION_AVG_SCORE: 7.0,
  MAX_REGRESSION_DELTA: -0.4,
  CALIBRATION_MIN_OUTCOMES: 5,
} as const;
