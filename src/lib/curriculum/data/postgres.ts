import { ConceptDefinition, TopicDefinition } from '../types';

export const postgresTopic: TopicDefinition = {
  id: 'postgres',
  title: 'PostgreSQL',
};

export const postgresConcepts: ConceptDefinition[] = [
  {
    id: 'pg-relational-modeling',
    topicId: 'postgres',
    title: 'Relational Modeling & Schema Design',
    summary:
      'Designing normalized relational schemas from first through third normal forms, applying purposeful denormalization to optimize hot query paths, and enforcing data integrity using foreign keys with cascade constraints.',
    dependsOn: [],
    interviewW: 1.0,
  },
  {
    id: 'pg-indexing-btree',
    topicId: 'postgres',
    title: 'B-Tree Indexing & Composite Keys',
    summary:
      'Structural mechanics of PostgreSQL B-Tree indexes: left-to-right composite index column ordering, index-only scans enabled by visibility maps, and balancing write amplification against query selectivity.',
    dependsOn: ['pg-relational-modeling'],
    interviewW: 1.2,
  },
  {
    id: 'pg-specialized-indexes',
    topicId: 'postgres',
    title: 'Specialized Index Types: GIN, GiST & BRIN',
    summary:
      'Choosing non-B-Tree index types: GIN for inverted indexing of JSONB keys and full-text search, GiST for geometric/range overlapping, and BRIN for high-density append-only time-series data on physical block order.',
    dependsOn: ['pg-indexing-btree'],
    interviewW: 0.9,
  },
  {
    id: 'pg-query-planner-explain',
    topicId: 'postgres',
    title: 'Query Planner & EXPLAIN ANALYZE Interpretation',
    summary:
      'Interpreting Postgres query plans: distinguishing sequential scans, index scans, and bitmap index scans, diagnosing join algorithms (Nested Loop, Hash Join, Merge Join), and identifying optimizer misestimates from stale ANALYZE statistics.',
    dependsOn: ['pg-indexing-btree'],
    interviewW: 1.2,
  },
  {
    id: 'pg-mvcc-mechanics',
    topicId: 'postgres',
    title: 'MVCC Internals, Dead Tuples & VACUUM',
    summary:
      'Postgres Multi-Version Concurrency Control: row header xmin/xmax transaction visibility, dead tuple bloat created by UPDATE and DELETE operations, autovacuum tuning, and freeze maps preventing transaction ID wraparound.',
    dependsOn: ['pg-relational-modeling'],
    interviewW: 1.1,
  },
  {
    id: 'pg-isolation-levels',
    topicId: 'postgres',
    title: 'Transaction Isolation Levels & Concurrency Anomalies',
    summary:
      'Comparing SQL isolation levels (Read Committed, Repeatable Read, Serializable) against real-world phenomena: dirty reads, non-repeatable reads, phantom reads, and handling serialization anomalies (SQLSTATE 40001) with transaction retries.',
    dependsOn: ['pg-mvcc-mechanics'],
    interviewW: 1.1,
  },
  {
    id: 'pg-concurrency-locking',
    topicId: 'postgres',
    title: 'Explicit Locking & Deadlock Prevention',
    summary:
      'PostgreSQL lock table hierarchy: row-level locks (SELECT FOR UPDATE / SHARE), relation-level exclusive locks, advisory locks for distributed application coordination, and avoiding circular deadlocks through deterministic lock acquisition.',
    dependsOn: ['pg-isolation-levels'],
    interviewW: 1.0,
  },
  {
    id: 'pg-replication-wal',
    topicId: 'postgres',
    title: 'Write-Ahead Logging & Streaming Replication',
    summary:
      'Crash recovery and high availability via Write-Ahead Log (WAL) streams: physical block-level vs logical replication, durable replication slots, synchronous vs asynchronous commit durability tradeoffs, and replica promotion.',
    dependsOn: ['pg-mvcc-mechanics'],
    interviewW: 1.0,
  },
  {
    id: 'pg-partitioning',
    topicId: 'postgres',
    title: 'Declarative Table Partitioning & Pruning',
    summary:
      'Partitioning very large datasets across range, list, or hash boundaries: query planner partition pruning, index distribution per child table, and rolling window maintenance without full-table locks.',
    dependsOn: ['pg-relational-modeling'],
    interviewW: 0.9,
  },
  {
    id: 'pg-zero-downtime-migrations',
    topicId: 'postgres',
    title: 'Zero-Downtime Schema Migrations',
    summary:
      'Executing schema alterations on high-traffic databases without service interruption: CREATE INDEX CONCURRENTLY, non-blocking column additions with safe defaults, and multi-phase column rename and backfill workflows.',
    dependsOn: ['pg-concurrency-locking'],
    interviewW: 1.1,
  },
];
