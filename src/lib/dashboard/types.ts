export interface TopicReadinessItem {
  topicId: string;
  title: string;
  score: number | null; // 0-100 scale from proficiency, null when unmeasured
  formattedScore: string | null; // e.g. "6.2 / 10"
  assessedCount: number;
  totalCount: number;
  measured: boolean;
}

export type RecommendationKind =
  | 'baseline'
  | 'pending'
  | 'regression'
  | 'drill'
  | 'measure'
  | 'start'
  | 'retry';

export interface RecommendationItem {
  kind: RecommendationKind;
  eyebrow: string;
  title: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
}

export interface TrendPoint {
  sessionId: string;
  score: number; // 1.0 - 10.0 scale
  x: number;
  y: number;
}

export interface TrendSeriesItem {
  topicId: string;
  topicTitle: string;
  sessionCount: number; // measured sessions count
  practiceCount: number;
  partialCount: number;
  state: 'empty' | 'single' | 'series';
  points: TrendPoint[];
  svgPath?: string;
  delta?: number;
  direction?: 'up' | 'down' | 'flat';
  isRegression?: boolean;
  deltaLabel?: string;
  ariaLabel: string;
  singlePointScore?: number;
}

export interface DueConcept {
  id: string;
  title: string;
  score: number;
  topicId: string;
}

export interface ReviewQueueItem {
  count: number;
  dueConcepts: DueConcept[];
  summaryCopy: string;
  dimensionNote: string;
}

export interface DashboardData {
  topicReadiness: {
    measured: TopicReadinessItem[];
    unmeasured: TopicReadinessItem[];
    measuredCount: number;
    unmeasuredCount: number;
  };
  recommendation: RecommendationItem;
  trends: TrendSeriesItem[];
  reviewQueue: ReviewQueueItem;
  isReportPending: boolean;
}

export interface ProficiencyConceptItem {
  id: string;
  title: string;
  score: number | null; // 0-100 scale
  assessed: boolean;
  trackPercent: number; // 0-100 for width
  formattedScore: string; // e.g. "6.1" or "—"
}

export interface ProficiencyTopicGroup {
  topicId: string;
  topicTitle: string;
  concepts: ProficiencyConceptItem[];
  measuredCount: number;
  totalCount: number;
}

export interface ProficiencyMapData {
  topics: ProficiencyTopicGroup[];
  totalMeasured: number;
  totalConcepts: number;
}

export interface HistorySessionItem {
  id: string;
  topicId: string;
  topicTitle: string;
  questionPrompt: string;
  dateLabel: string;
  durationMinutes: number;
  sessionClass: 'normal' | 'practice' | 'partial';
  resumable?: boolean;
  score: number | null;
  scoreLabel: string;
  hasReport: boolean;
}
