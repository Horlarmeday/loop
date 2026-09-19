import type { TopicId } from '@/lib/session/labels';
import type { NamedBar } from './types';

export const NAMED_BARS: Record<TopicId, NamedBar> = {
  'system-design': {
    id: 'senior-system-design',
    topicId: 'system-design',
    title: 'Senior system design loop at a big tech company',
    targetLevel: 'senior',
    description:
      'Evaluates ability to architect scalable, resilient, and fault-tolerant distributed systems under ambiguity.',
    expectations: [
      'Architects distributed systems capable of horizontal scaling and high availability',
      'Proactively quantifies capacity, throughput, latency, and storage tradeoffs',
      'Identifies single points of failure, partition tolerance strategies, and backpressure mechanisms',
    ],
  },
  'frontend-internals': {
    id: 'senior-frontend-internals',
    topicId: 'frontend-internals',
    title:
      'Senior frontend systems & web architecture loop at a big tech company',
    targetLevel: 'senior',
    description:
      'Evaluates mastery of browser rendering engines, client performance, memory management, and modern component lifecycle.',
    expectations: [
      'Diagnoses and resolves composite layer bottlenecks, layout thrashing, and long tasks',
      'Architects resilient client state management and caching strategies',
      'Understands DOM reconciliation, hydration boundaries, and browser security constraints',
    ],
  },
  'backend-rest-apis': {
    id: 'senior-backend-rest-apis',
    topicId: 'backend-rest-apis',
    title:
      'Senior backend architecture & distributed services loop at a big tech company',
    targetLevel: 'senior',
    description:
      'Evaluates API contract design, idempotent request processing, authentication models, and service boundaries.',
    expectations: [
      'Designs robust, backwards-compatible RESTful and event-driven API contracts',
      'Implements idempotency keys, rate limiting, and distributed tracing',
      'Manages concurrency, circuit breaking, and dead-letter queue semantics',
    ],
  },
  nodejs: {
    id: 'senior-nodejs',
    topicId: 'nodejs',
    title:
      'Senior Node.js runtime & systems engineering loop at a tech company',
    targetLevel: 'senior',
    description:
      'Evaluates in-depth comprehension of the libuv event loop, asynchronous concurrency, native streams, and V8 optimization.',
    expectations: [
      'Navigates libuv phase ordering, thread pool utilization, and non-blocking I/O',
      'Analyzes memory leaks via heap snapshots and avoids microtask starvation',
      'Designs high-throughput streaming pipelines with backpressure handling',
    ],
  },
  postgres: {
    id: 'senior-postgres',
    topicId: 'postgres',
    title:
      'Senior database architecture & query optimization loop at a tech company',
    targetLevel: 'senior',
    description:
      'Evaluates relational schema design, query execution plan analysis, index internals, and transaction isolation levels.',
    expectations: [
      'Interprets EXPLAIN (ANALYZE, BUFFERS) outputs to eliminate sequential scans and disk spills',
      'Selects optimal index types (B-Tree, GIN, BRIN) and optimizes composite index ordering',
      'Designs ACID transactions under MVCC, preventing write skew and deadlock conditions',
    ],
  },
  behavioral: {
    id: 'senior-behavioral',
    topicId: 'behavioral',
    title:
      'Senior engineering leadership & behavioural loop at a big tech company',
    targetLevel: 'senior',
    description:
      'Evaluates technical decision-making, stakeholder alignment, handling project setbacks, and elevating engineering culture.',
    expectations: [
      'Demonstrates cross-functional technical leadership and consensus building',
      'Articulates structured retrospectives and blameless postmortems after failures',
      'Drives engineering quality, mentorship, and bar-raising technical standards',
    ],
  },
};

/**
 * Returns the canonical NamedBar for a topic id, or generates a fallback bar if an unknown topic is provided.
 */
export function getNamedBarForTopic(topicId: string): NamedBar {
  const bar = NAMED_BARS[topicId as TopicId];
  if (bar) {
    return bar;
  }

  return {
    id: `senior-${topicId}`,
    topicId,
    title: `Senior ${topicId} loop at a tech company`,
    targetLevel: 'senior',
    description: `Evaluates senior engineering competence in ${topicId}.`,
    expectations: ['Demonstrates deep technical execution and senior judgment'],
  };
}
