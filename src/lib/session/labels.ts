import type { SessionLength, SessionStyle } from './types';

// ! Hand-written rather than derived from SEED_TOPIC_IDS, which is typed
// ! [string, ...string[]] because it is built from a runtime Set — a type that
// ! carries no literals and so cannot key an exhaustive Record. labels.test.ts
// ! asserts these ids and the seeded ones are the same set, so a topic added to
// ! the question bank without a label fails a test rather than drifting.
export const TOPIC_IDS = [
  'system-design',
  'frontend-internals',
  'backend-rest-apis',
  'nodejs',
  'postgres',
  'behavioral',
] as const;

export type TopicId = (typeof TOPIC_IDS)[number];

export const TOPIC_LABELS: Record<TopicId, string> = {
  'system-design': 'System design',
  'frontend-internals': 'Frontend internals',
  'backend-rest-apis': 'Backend & REST APIs',
  nodejs: 'Node.js',
  postgres: 'Postgres',
  behavioral: 'Behavioural',
};

export const STYLE_LABELS: Record<SessionStyle, string> = {
  startup: 'Startup',
  'big tech': 'Big tech',
  tough: 'Tough',
};

export const LENGTH_LABELS: Record<SessionLength, string> = {
  quick: 'Quick',
  standard: 'Standard',
  deep: 'Deep',
};

// ! The doorway and the room render the same claim, and they had already
// ! drifted ("Excluded from Readiness Verdict" against "…from the Readiness
// ! Verdict") while each owned its own copy. One string, one meaning.
export const PRACTICE_COST = 'Excluded from the Readiness Verdict';

export function topicLabel(topic: string): string {
  if (topic === 'baseline') return 'Baseline interview';
  return TOPIC_LABELS[topic as TopicId] ?? topic;
}

export function styleLabel(style: string): string {
  return STYLE_LABELS[style as SessionStyle] ?? style;
}

export function lengthLabel(length: string): string {
  return LENGTH_LABELS[length as SessionLength] ?? length;
}
