import { ConceptDefinition, TopicDefinition } from '../types';

export const systemDesignTopic: TopicDefinition = {
  id: 'system-design',
  title: 'System Design',
};

export const systemDesignConcepts: ConceptDefinition[] = [
  {
    id: 'sd-framework',
    topicId: 'system-design',
    title: 'System Design Framework',
    summary:
      'A structured approach to large-scale distributed architecture: clarifying functional and SLA bounds, estimating read/write scale, designing API contracts and data models, sketching end-to-end data flow, and diving deep into single points of failure.',
    dependsOn: [],
    interviewW: 1.2,
  },
  {
    id: 'capacity-estimation',
    topicId: 'system-design',
    title: 'Capacity Estimation & Back-of-the-Envelope Math',
    summary:
      'Translating daily active users and access patterns into peak queries-per-second, memory working sets, network bandwidth, and persistent disk projections using order-of-magnitude powers of two to right-size infrastructure tiers.',
    dependsOn: ['sd-framework'],
    interviewW: 1.0,
  },
  {
    id: 'api-design',
    topicId: 'system-design',
    title: 'API Design & Transport Protocols',
    summary:
      'Designing robust client-server contracts evaluating REST, GraphQL, and gRPC, incorporating unique idempotency keys for safely retrying non-idempotent operations, cursor pagination over mutable datasets, and non-breaking contract evolution.',
    dependsOn: ['sd-framework'],
    interviewW: 1.0,
  },
  {
    id: 'caching-basics',
    topicId: 'system-design',
    title: 'Caching Strategies & Placement',
    summary:
      'Positioning in-memory key-value stores (e.g. Redis, Memcached) across architecture layers—edge, application, and database—to absorb heavy read loads, reduce response latency, and trade memory footprint for backend relief.',
    dependsOn: ['sd-framework'],
    interviewW: 1.0,
  },
  {
    id: 'cache-invalidation',
    topicId: 'system-design',
    title: 'Cache Invalidation & Freshness Policies',
    summary:
      'Techniques for maintaining cache consistency with durable databases: cache-aside with explicit write invalidation, write-through, and write-behind, analyzing acceptable bounds of data staleness against system throughput.',
    dependsOn: ['caching-basics'],
    interviewW: 1.1,
  },
  {
    id: 'cache-stampede',
    topicId: 'system-design',
    title: 'Cache Stampede & Thundering Herd',
    summary:
      'Preventing catastrophic database overload when high-traffic cache keys expire or miss simultaneously, using distributed locking with single-flight computation, background proactive recomputation, or probabilistic early expiration (XFetch).',
    dependsOn: ['cache-invalidation'],
    interviewW: 0.9,
  },
  {
    id: 'scaling-reads',
    topicId: 'system-design',
    title: 'Read Scaling & Replication Topology',
    summary:
      'Scaling read throughput horizontally using leader-follower replication, configuring distinct connection pools for read and write queries, and handling automated follower failover without split-brain anomalies.',
    dependsOn: ['sd-framework'],
    interviewW: 1.0,
  },
  {
    id: 'replication-lag',
    topicId: 'system-design',
    title: 'Replication Lag & Read-Your-Writes Consistency',
    summary:
      'Mitigating stale reads caused by asynchronous replication delays, implementing read-your-own-writes consistency by routing queries for recently mutated user entities to the primary leader or enforcing log sequence catch-up.',
    dependsOn: ['scaling-reads'],
    interviewW: 1.1,
  },
  {
    id: 'version-tracking',
    topicId: 'system-design',
    title: 'Distributed Event Ordering & Version Vectors',
    summary:
      'Tracking causal history and detecting concurrent write collisions in distributed multi-node topologies using monotonic sequence numbers, Lamport timestamps, or vector clocks without synchronized physical wall clocks.',
    dependsOn: ['replication-lag'],
    interviewW: 0.8,
  },
  {
    id: 'system-tradeoffs',
    topicId: 'system-design',
    title: 'CAP Theorem & Architectural Trade-offs',
    summary:
      'Evaluating fundamental distributed trade-offs under network partitions: prioritizing consistency over availability (CP) versus availability over immediate consistency (AP), and balancing query latency against data freshness guarantees.',
    dependsOn: ['sd-framework'],
    interviewW: 1.2,
  },
  {
    id: 'async-processing-queues',
    topicId: 'system-design',
    title: 'Asynchronous Queuing & Eventual Consistency',
    summary:
      'Decoupling latency-sensitive user requests from background processing using message queues and append-only distributed logs (e.g. SQS, Kafka), managing consumer backpressure, dead-letter queues, and at-least-once idempotence.',
    dependsOn: ['system-tradeoffs'],
    interviewW: 1.1,
  },
];
