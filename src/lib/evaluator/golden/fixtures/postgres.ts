import { QUALITY_OVERALL_BANDS } from '../bands';
import type { GoldenTranscriptFixture } from '../types';

export const postgresGoldenFixtures: readonly GoldenTranscriptFixture[] = [
  {
    id: 'postgres-strong',
    topicId: 'postgres',
    quality: 'strong',
    title:
      'B-tree composite ordering, MVCC bloat/vacuum, and zero-downtime indexing',
    rationale:
      'Strong senior response: nails left-prefix composite B-tree column order with equality-before-range, connects MVCC xmin/xmax dead tuples and visibility maps to index-only scans and bloat, and explains CONCURRENTLY phase-2 lock implications.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.strong,
    expectedStrengthConceptIds: [
      'pg-indexing-btree',
      'pg-mvcc-mechanics',
      'pg-zero-downtime-migrations',
    ],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'We have a 200M-row orders table queried heavily with WHERE tenant_id = $1 AND status = $2 AND created_at >= $3 ORDER BY created_at DESC. How would you index this, and how does MVCC affect index performance?',
      },
      {
        role: 'user',
        content:
          'I would create a composite B-tree index on (tenant_id, status, created_at DESC). Putting the equality predicates first narrows the B-tree to a contiguous key range ordered by created_at DESC, allowing a single index scan with zero in-memory sort. Note that if status uses IN (...) with high cardinality, or if we omit columns from SELECT, Postgres can satisfy an index-only scan—provided the heap page has its all-visible bit set in the visibility map. Under MVCC, updates and deletes never overwrite tuples in place; they stamp xmax on the old tuple and append a new row version with a newer xmin. Until VACUUM marks dead tuples reusable and updates the visibility map, index-only scans must still fetch heap pages to verify transaction visibility, inflating random I/O.',
      },
      {
        role: 'assistant',
        content:
          'Suppose this table sees 3,000 updates/sec and p99 latency degrades over two weeks even though the row count stays flat. EXPLAIN ANALYZE shows 400,000 heap fetches during an index-only scan. What is happening and how do you fix it?',
      },
      {
        role: 'user',
        content:
          'Default autovacuum_vacuum_scale_factor (0.2) on a 200M-row table waits for ~40M dead tuples before triggering—meaning massive table and index bloat accumulates before vacuum even starts, and heap fetches stay high because pages are constantly dirtied out of the visibility map. I would lower per-table autovacuum_vacuum_scale_factor to 0.01–0.02 (or set autovacuum_vacuum_threshold with higher autovacuum_vacuum_cost_limit), check for long-running idle-in-transaction snapshots pinning xmin and blocking dead tuple cleanup, and verify HOT (Heap-Only Tuple) updates are firing by avoiding redundant updates to indexed columns and tuning fillfactor (~85) if needed. The tradeoff of aggressive autovacuum and lower fillfactor is higher background I/O and ~15% larger base table size in exchange for bounded bloat and fast index-only scans.',
      },
      {
        role: 'assistant',
        content:
          'How do you deploy that new composite index on a busy 200M-row table without taking an outage?',
      },
      {
        role: 'user',
        content:
          'Use CREATE INDEX CONCURRENTLY outside a transaction block. Standard CREATE INDEX holds a ShareLock blocking all writes for minutes or hours. CONCURRENTLY runs two table scans with ShareUpdateExclusiveLock, allowing concurrent reads and writes; the tradeoff is ~2x build time, extra I/O, and if a unique constraint fails or a build aborts it leaves an INVALID index in pg_index that must be dropped and rebuilt. Also watch for long transactions before phase-2 validation completes, because it waits for older snapshots to finish.',
      },
    ],
  },
  {
    id: 'postgres-mediocre',
    topicId: 'postgres',
    quality: 'mediocre',
    title:
      'Understands composite indexes and CONCURRENTLY but misses MVCC/vacuum mechanics',
    rationale:
      'Mediocre response: picks a reasonable composite index and knows CREATE INDEX CONCURRENTLY avoids write locks, but misses visibility map interaction, autovacuum scale-factor math, and gives vague tradeoff framing.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.mediocre,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'We have a 200M-row orders table queried heavily with WHERE tenant_id = $1 AND status = $2 AND created_at >= $3 ORDER BY created_at DESC. How would you index this, and how does MVCC affect index performance?',
      },
      {
        role: 'user',
        content:
          'I would add a composite index on (tenant_id, status, created_at) so Postgres can filter by tenant and status and then scan created_at quickly. For MVCC, Postgres keeps old versions of rows around when you update or delete them so concurrent transactions see a consistent snapshot, and vacuum cleans them up later.',
      },
      {
        role: 'assistant',
        content:
          'Suppose this table sees 3,000 updates/sec and p99 latency degrades over two weeks even though the row count stays flat. EXPLAIN ANALYZE shows 400,000 heap fetches during an index-only scan. What is happening and how do you fix it?',
      },
      {
        role: 'user',
        content:
          'That probably means there are a lot of dead tuples or stale statistics, so autovacuum might not be keeping up. We could run VACUUM ANALYZE manually or tune autovacuum to run more often so the table does not get bloated. Maybe also check if any queries are locking the table.',
      },
      {
        role: 'assistant',
        content:
          'How would you deploy the new index in production without downtime, and what tradeoffs come with that approach?',
      },
      {
        role: 'user',
        content:
          'You should run CREATE INDEX CONCURRENTLY so it does not lock writes on the table while building. The tradeoff is that it takes longer to build and uses more CPU and disk I/O while it runs.',
      },
    ],
  },
  {
    id: 'postgres-weak',
    topicId: 'postgres',
    quality: 'weak',
    title:
      'Wrong index strategy, ignores MVCC bloat, and blocks production writes',
    rationale:
      'Weak response: suggests 3 separate single-column indexes and a hash index for range queries, thinks VACUUM FULL is routine online maintenance, and proposes plain CREATE INDEX on a 200M-row live table.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.weak,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [
      'pg-indexing-btree',
      'pg-mvcc-mechanics',
      'pg-zero-downtime-migrations',
    ],
    transcript: [
      {
        role: 'assistant',
        content:
          'We have a 200M-row orders table queried heavily with WHERE tenant_id = $1 AND status = $2 AND created_at >= $3 ORDER BY created_at DESC. How would you index this, and how does MVCC affect index performance?',
      },
      {
        role: 'user',
        content:
          'I would add three separate indexes—one on tenant_id, one on status, and a hash index on created_at since hash indexes are O(1) and faster than B-trees. MVCC only matters if you change the isolation level, otherwise Postgres overwrites the row directly on disk.',
      },
      {
        role: 'assistant',
        content:
          'If p99 latency degrades over two weeks with flat row counts and high heap fetches, how would you diagnose and clean it up?',
      },
      {
        role: 'user',
        content:
          'I would schedule a cron job to run VACUUM FULL every night in production so Postgres compacts the table and fixes any slowness immediately.',
      },
      {
        role: 'assistant',
        content:
          'How do you roll out the new index on the 200M-row table safely in production?',
      },
      {
        role: 'user',
        content:
          'Put CREATE INDEX inside a database migration transaction so if anything fails it rolls back cleanly. Postgres automatically lets writes continue during a normal CREATE INDEX.',
      },
    ],
  },
];
