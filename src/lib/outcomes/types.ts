import type { TopicId } from '@/lib/session/labels';
import type { VerdictStatus } from '@/lib/verdict/types';

export interface CapturedTopicVerdict {
  status: VerdictStatus;
  blockingReason: string | null;
  namedBarTitle: string;
  evaluatedAt: string;
}

export interface RealInterviewOutcomeRecord {
  id: string;
  userId: string;
  topicIds: string[];
  date: Date;
  passed: boolean;
  standingVerdict: VerdictStatus;
  topicVerdicts: Record<string, CapturedTopicVerdict>;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type AccuracySampleState =
  'empty' | 'single' | 'small_sample' | 'calibrated';

export type OutcomeErrorKind = 'match' | 'false_pass' | 'false_not_ready';

export interface AccuracyTimelinePoint {
  outcomeId: string;
  index: number;
  date: Date;
  topicIds: string[];
  standingVerdict: VerdictStatus;
  passed: boolean;
  matched: boolean;
  errorKind: OutcomeErrorKind;
  cumulativeTotal: number;
  cumulativeMatches: number;
  cumulativeAccuracyPercent: number | null;
}

export interface TopicAccuracyBreakdown {
  topicId: string;
  topicTitle: string;
  sampleSize: number;
  matches: number;
  falsePasses: number;
  falseNotReadies: number;
  hitRatePercent: number | null;
}

export interface PredictionAccuracySummary {
  sampleSize: number;
  sampleState: AccuracySampleState;
  calibrationThreshold: number;
  matches: number;
  mismatches: number;
  falsePasses: number;
  falseNotReadies: number;
  hitRatePercent: number | null;
  timeline: AccuracyTimelinePoint[];
  byTopic: TopicAccuracyBreakdown[];
}

export interface RecordOutcomeInput {
  topicIds: TopicId[];
  date: Date;
  passed: boolean;
  notes: string | null;
}
