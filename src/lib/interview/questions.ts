import { SessionError } from '../session/errors';

export interface SeedQuestion {
  id: string;
  topicId?: string;
  conceptId: string;
  prompt: string;
  focalPoints?: string[];
  modelAnswer?: string;
  approved?: boolean;
}

export function toInterviewQuestion(
  q: {
    id: string;
    conceptId: string;
    prompt: string;
    modelAnswer: string;
    approved?: boolean;
  },
  topicId?: string,
): SeedQuestion {
  return {
    id: q.id,
    topicId,
    conceptId: q.conceptId,
    prompt: q.prompt,
    modelAnswer: q.modelAnswer,
    approved: q.approved ?? false,
    focalPoints: [],
  };
}

/**
 * Hand-seeded question bank tied to real Concept IDs from the curriculum graph.
 * Generated questions and exposure tracking arrive in a later slice.
 */
export const SEED_QUESTIONS: SeedQuestion[] = [
  // System Design
  {
    id: 'seed-sys-cache-inv',
    topicId: 'system-design',
    conceptId: 'cache-invalidation',
    prompt:
      'We are seeing stale data served to users after profile updates in our multi-region service. Walk me through how you would architect cache invalidation across distributed caches.',
    focalPoints: [
      'Write-through vs write-around vs write-back caching tradeoffs',
      'Race conditions between database commits and cache deletes',
      'Handling multi-region invalidation propagation and stampedes',
    ],
  },
  {
    id: 'seed-sys-scaling-reads',
    topicId: 'system-design',
    conceptId: 'scaling-reads',
    prompt:
      'Our primary database is saturated with read queries during peak traffic. How would you scale reads while accounting for replica lag and read-your-own-writes guarantees?',
    focalPoints: [
      'Read replica topologies and connection pooling',
      'Replication lag handling and routing strategies',
      'Session consistency (monotonic read / read-after-write)',
    ],
  },

  // Frontend Internals
  {
    id: 'seed-fe-event-loop',
    topicId: 'frontend-internals',
    conceptId: 'js-event-loop',
    prompt:
      'Explain how the browser event loop coordinates macrotasks, microtasks, and animation frames when a user interactions triggers asynchronous state updates and DOM mutations.',
    focalPoints: [
      'Microtask queue execution timing vs macrotask execution',
      'requestAnimationFrame timing relative to style calculation and layout',
      'Long task impact on input delay (INP)',
    ],
  },
  {
    id: 'seed-fe-react-reconcile',
    topicId: 'frontend-internals',
    conceptId: 'react-reconciliation',
    prompt:
      'How does React reconciliation decide whether to remount or update a component tree during state changes, and what are the performance implications of key selection on dynamic lists?',
    focalPoints: [
      'Fiber tree diffing rules and element type comparisons',
      'Stable vs unstable keys across renders',
      'Unintended component state reset during structural re-renders',
    ],
  },

  // Postgres
  {
    id: 'seed-pg-btree-index',
    topicId: 'postgres',
    conceptId: 'pg-indexing-btree',
    prompt:
      'A multi-column query on our transactions table is performing a sequential scan instead of using an index. How do B-tree column ordering rules and selectivity affect index scans vs bitmap scans?',
    focalPoints: [
      'Leading column requirement in composite B-tree indexes',
      'Selectivity threshold between Index Scan, Bitmap Scan, and Seq Scan',
      'Index-only scan prerequisites (visibility map and vacuuming)',
    ],
  },
  {
    id: 'seed-pg-concurrency',
    topicId: 'postgres',
    conceptId: 'pg-concurrency-locking',
    prompt:
      'We have a high-throughput inventory allocation endpoint where concurrent checkout requests cause deadlocks and serialization anomalies. How would you design locking in Postgres for this?',
    focalPoints: [
      'Explicit row locking (FOR UPDATE vs FOR NO KEY UPDATE vs SKIP LOCKED)',
      'Lock acquisition ordering to prevent deadlocks',
      'Optimistic concurrency control with version numbers vs pessimistic locking',
    ],
  },

  // Backend & REST APIs
  {
    id: 'seed-api-idempotency',
    topicId: 'backend-rest-apis',
    conceptId: 'api-idempotency',
    prompt:
      'Design an end-to-end idempotency mechanism for payment charge requests that safely handles network retries, concurrent duplicate submissions, and payload mutations.',
    focalPoints: [
      'Idempotency key storage, expiration, and atomicity',
      'Handling in-flight concurrent requests with the same key',
      'Mismatched request payload validation for repeated keys',
    ],
  },
  {
    id: 'seed-api-rate-limit',
    topicId: 'backend-rest-apis',
    conceptId: 'api-rate-limiting',
    prompt:
      'How would you implement distributed rate limiting for our public API gateway to prevent abuse while accommodating legitimate sudden traffic bursts?',
    focalPoints: [
      'Token bucket vs sliding window counter algorithms',
      'Distributed counter synchronization and Redis atomicity',
      'Standard rate limit response headers and 429 Retry-After semantics',
    ],
  },

  // Node.js
  {
    id: 'seed-node-event-loop',
    topicId: 'nodejs',
    conceptId: 'node-event-loop-libuv',
    prompt:
      'Explain the phases of the libuv event loop in Node.js and describe what happens to throughput when a route handler performs CPU-intensive crypto or JSON parsing.',
    focalPoints: [
      'Phases: timers, pending callbacks, poll, check (setImmediate), close',
      'process.nextTick and microtask starvation between phases',
      'Thread pool offloading vs blocking the event loop thread',
    ],
  },

  // Behavioral
  {
    id: 'seed-beh-conflict',
    topicId: 'behavioral',
    conceptId: 'conflict-resolution',
    prompt:
      'Tell me about a time when you strongly disagreed with a peer or tech lead on a critical architectural decision. How did you navigate the disagreement, evaluate tradeoffs, and reach a resolution?',
    focalPoints: [
      'Objective criteria and prototype evidence over dogma',
      'Direct, respectful communication and active listening',
      'Disagree and commit or alignment on team goals',
    ],
  },
];

export const SEED_TOPIC_IDS = [
  ...new Set(SEED_QUESTIONS.map((q) => q.topicId)),
] as [string, ...string[]];

export function getSeedQuestion(
  topicId: string,
  conceptId?: string,
): SeedQuestion {
  if (conceptId) {
    const question = SEED_QUESTIONS.find(
      (q) => q.topicId === topicId && q.conceptId === conceptId,
    );
    if (!question) {
      throw new SessionError(
        'UNKNOWN_TOPIC',
        `No seed question found for topic '${topicId}' and concept '${conceptId}'`,
      );
    }
    return question;
  }

  const candidates = SEED_QUESTIONS.filter((q) => q.topicId === topicId);
  if (candidates.length === 0) {
    throw new SessionError(
      'UNKNOWN_TOPIC',
      `No seed question found for topic '${topicId}'`,
    );
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/**
 * Returns an unasked seed question for the given topic, or null if all questions
 * in the seed bank have already been asked in this session.
 */
export function getNextSeedQuestion(
  topicId: string,
  askedQuestionIds: string[],
): SeedQuestion | null {
  const candidates = SEED_QUESTIONS.filter(
    (q) => q.topicId === topicId && !askedQuestionIds.includes(q.id),
  );
  if (candidates.length === 0) {
    return null;
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}
