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
 * Hand-authored seed question bank tied to real Concept IDs from the curriculum graph.
 * Exactly 4 questions per topic across all 6 shipped topics (24 total), sized to
 * sustain Deep interviews (26 turns, probe budget 3) under full probing without
 * triggering unapproved lazy generation or half-weight proficiency penalties.
 */
export const SEED_QUESTIONS: SeedQuestion[] = [
  // ===========================================================================
  // System Design
  // ===========================================================================
  {
    id: 'seed-sys-cache-inv',
    topicId: 'system-design',
    conceptId: 'cache-invalidation',
    approved: true,
    prompt:
      'We are seeing stale data served to users after profile updates in our multi-region service. Walk me through how you would architect cache invalidation across distributed caches.',
    focalPoints: [
      'Write-through vs write-around vs write-back caching tradeoffs',
      'Race conditions between database commits and cache deletes',
      'Handling multi-region invalidation propagation and stampedes',
    ],
    modelAnswer:
      'To prevent stale reads across distributed regions:\n' +
      '1. Cache mutation strategy: Use cache-aside with explicit deletion (not update) upon database write. Deleting is idempotent and avoids race conditions where concurrent updates overwrite newer cache values with older payloads.\n' +
      '2. Dual-write race conditions: Instead of application-level dual-writes (where cache delete might happen before DB transaction commits), use Change Data Capture (CDC via Debezium/Kafka) reading the database write-ahead log to publish cache invalidation events reliably.\n' +
      '3. Cross-region replication: Broadcast invalidation events across regions via a distributed message bus (e.g. Kafka or AWS SNS/SQS). In the destination regions, consumers execute local cache invalidations.\n' +
      '4. Mitigating race windows and stampedes: Employ short safety TTLs on all cached profile keys as a backstop. When a cache key is invalidated, use single-flight locking (e.g. Redis mutex) or probabilistic early expiration (XFetch) so exactly one worker warms the cache while others await the update.',
  },
  {
    id: 'seed-sys-scaling-reads',
    topicId: 'system-design',
    conceptId: 'scaling-reads',
    approved: true,
    prompt:
      'Our primary database is saturated with read queries during peak traffic. How would you scale reads while accounting for replica lag and read-your-own-writes guarantees?',
    focalPoints: [
      'Read replica topologies and connection pooling',
      'Replication lag handling and routing strategies',
      'Session consistency (monotonic read / read-after-write)',
    ],
    modelAnswer:
      'Scaling database reads while maintaining consistency requires a layered approach:\n' +
      '1. Replica topology: Deploy multiple asynchronous or semi-synchronous read replicas behind connection poolers (PgBouncer/ProxySQL) to distribute SELECT traffic horizontally across replica instances.\n' +
      '2. Read-Your-Own-Writes consistency: Route user requests that follow recent mutations to the primary database for a configured time window (e.g. 5–10 seconds) or track the primary commit LSN / transaction ID in a client session cookie. If the replica LSN lags behind the session LSN, fall back to the primary.\n' +
      '3. Replication lag management: Monitor replica replication lag continuously. If a replica exceeds a safe lag threshold (e.g. >500ms), temporarily remove it from the read pool via health check probes to prevent serving severely stale data.\n' +
      '4. Offloading reads to caching: Place Redis/Memcached in front of heavy read paths for hot, read-heavy entities to absorb up to 90% of read volume before queries reach the database replicas.',
  },
  {
    id: 'seed-sys-api-contract-evolution',
    topicId: 'system-design',
    conceptId: 'api-design',
    approved: true,
    prompt:
      'Our core payment and ordering APIs are experiencing duplicate charge retries during network timeouts, and clients are struggling with deep page timeouts. How would you architect the API contracts and backend mechanisms for idempotency, cursor pagination, and non-breaking contract evolution?',
    focalPoints: [
      'Idempotency key state machine (in-flight lock vs cached response) with distributed storage and TTL',
      'Cursor / keyset pagination over mutable datasets instead of offset/limit',
      'Backward-compatible API evolution, versioning strategies, and deprecation telemetry',
    ],
    modelAnswer:
      'Designing robust distributed API contracts encompasses three key areas:\n' +
      '1. Idempotency layer: Require an Idempotency-Key header on mutating requests (POST/PUT). Store the key in Redis with an atomic SETNX locking pattern. On first receipt, set status to "in_progress" with a 120s lock. If a duplicate arrives while in progress, return 409 Conflict. Once processing completes, store the HTTP status and response payload with a 24-48h TTL, returning the cached response on retries. Validate that subsequent requests with the same key have matching request payload hashes (rejecting mismatches with 422).\n' +
      '2. Cursor/keyset pagination: Replace OFFSET/LIMIT with cursor pagination using deterministic, indexed sorting tuples like (created_at DESC, id DESC). Encode the last-seen tuple into an opaque Base64 cursor token. This ensures constant O(1) query performance and prevents skipped or duplicated records when rows are inserted or deleted during pagination.\n' +
      '3. Schema evolution & versioning: Follow additive evolution rules (fields can be added, never deleted or renamed). Use URI versioning (/v1) or header-based content negotiation for breaking contract shifts. Track client version usage via gateway telemetry, issue standard Deprecation and Sunset headers, and notify consumers before sunsetting legacy endpoints.',
  },
  {
    id: 'seed-sys-cache-stampede',
    topicId: 'system-design',
    conceptId: 'cache-stampede',
    approved: true,
    prompt:
      'During a flash sale, our homepage product catalogue cache expired, causing hundreds of concurrent app instances to hit the database simultaneously and crashing the primary replica. How would you architect the caching layer to prevent cache stampedes and thundering herd outages?',
    focalPoints: [
      'Probabilistic early expiration algorithms (XFetch) vs mutex/single-flight locking',
      'Background asynchronous cache warming and refresh-ahead policies',
      'Stale-while-revalidate serving patterns and graceful degradation under backend pressure',
    ],
    modelAnswer:
      'Preventing cache stampedes (thundering herd problem) requires multiple defensive techniques:\n' +
      '1. Probabilistic early expiration (XFetch algorithm): Instead of hard TTL expiration, compute whether to refresh the cache on read before expiry: -beta * delta * ln(rand()) > (TTL - time), where delta is computation duration. Higher-traffic keys trigger an asynchronous background recomputation before actual expiration, so the cache is almost never missing.\n' +
      '2. Distributed mutex / single-flight locking: When a cache miss occurs, require the application thread to acquire a short-lived distributed mutex (via Redis SET resource_key lock_value NX PX 5000) or use an in-process singleflight group. Only the lock winner queries the database and populates the cache; all other requests await the lock or return a stale cached value.\n' +
      '3. Stale-while-revalidate: Configure the cache to return stale data immediately if a key is expired while a background worker updates the underlying value.\n' +
      '4. TTL Jitter: Add randomized jitter (e.g. +/- 10-15%) to all cache expiration timestamps to avoid synchronized mass expirations across hot catalogue items.',
  },

  // ===========================================================================
  // Frontend Internals
  // ===========================================================================
  {
    id: 'seed-fe-event-loop',
    topicId: 'frontend-internals',
    conceptId: 'js-event-loop',
    approved: true,
    prompt:
      'Explain how the browser event loop coordinates macrotasks, microtasks, and animation frames when a user interaction triggers asynchronous state updates and DOM mutations.',
    focalPoints: [
      'Microtask queue execution timing vs macrotask execution',
      'requestAnimationFrame timing relative to style calculation and layout',
      'Long task impact on input delay (INP)',
    ],
    modelAnswer:
      'The browser single-threaded event loop coordinates work across several phases:\n' +
      '1. Call stack & synchronous execution: Synchronous JavaScript executes on the call stack until empty.\n' +
      '2. Microtask queue drain: Immediately after the call stack empties (and before any new macrotask or rendering step), the microtask queue (Promise reactions, queueMicrotask, MutationObserver) is drained completely. Microtasks scheduled by executing microtasks run in the same cycle.\n' +
      '3. Rendering pipeline: Before the browser repaints (typically synchronized to 60Hz/120Hz display refresh), it processes requestAnimationFrame callbacks, followed by style recalculation, layout (reflow), and painting into compositor layers.\n' +
      '4. Macrotask queue: Timers (setTimeout, setInterval), I/O events, and user input events sit in the task queue. The event loop picks exactly one macrotask per tick, followed immediately by draining the microtask queue.\n' +
      '5. Input delay (INP): Long-running synchronous JavaScript (>50ms) blocks the call stack, preventing both microtask drain and frame rendering, which delays user event dispatch and directly degrades Interaction to Next Paint (INP).',
  },
  {
    id: 'seed-fe-react-reconcile',
    topicId: 'frontend-internals',
    conceptId: 'react-reconciliation',
    approved: true,
    prompt:
      'How does React reconciliation decide whether to remount or update a component tree during state changes, and what are the performance implications of key selection on dynamic lists?',
    focalPoints: [
      'Fiber tree diffing rules and element type comparisons',
      'Stable vs unstable keys across renders',
      'Unintended component state reset during structural re-renders',
    ],
    modelAnswer:
      'React reconciliation (Fiber engine) diffs old and new element trees using heuristic rules:\n' +
      '1. Element identity comparison: If two elements have different types (e.g. <div> to <span> or ComponentA to ComponentB), React destroys the old Fiber subtree completely, unmounting child DOM nodes and wiping internal state, and mounts a fresh tree.\n' +
      '2. Same element type: When element types match, React retains the existing Fiber node and DOM element, diffing and mutating only the changed props and style attributes.\n' +
      '3. Keys in dynamic lists: Keys provide stable identity for children across renders. With stable keys (like entity IDs), React matches Fiber nodes across insertions, deletions, and reorderings, performing minimal DOM relocations.\n' +
      '4. Pitfalls of unstable keys: Using array indices as keys causes subtle bugs during item insertion or sorting, as React pairs Fiber nodes with incorrect array elements. Using random keys (e.g. Math.random()) forces React to destroy and remount the entire list on every render, resetting local state, losing input focus, and destroying performance.',
  },
  {
    id: 'seed-fe-rendering-pipeline',
    topicId: 'frontend-internals',
    conceptId: 'browser-rendering-pipeline',
    approved: true,
    prompt:
      'Users are reporting stutter and high input latency when scrolling through a real-time data table with interactive row expansions. How does the browser rendering pipeline process DOM updates, and how would you diagnose and fix layout thrashing?',
    focalPoints: [
      'Critical rendering path: JavaScript -> Style -> Layout (Reflow) -> Paint -> Composite',
      'Forced synchronous layout / layout thrashing from interleaved DOM reads and writes',
      'Using FastDOM, requestAnimationFrame, CSS containment, and GPU-composited properties (transform, opacity)',
    ],
    modelAnswer:
      'The browser rendering pipeline and layout thrashing mitigation:\n' +
      '1. Critical rendering path: Browser processing follows JavaScript -> Style recalculation -> Layout (computing geometry and positions) -> Paint (rasterizing vector instructions into pixel bitmaps) -> Compositing (assembling layers on the GPU).\n' +
      '2. Layout thrashing mechanism: When JavaScript writes to the DOM (e.g. modifying style or classes) and immediately reads computed geometry (e.g. offsetHeight, scrollTop, getBoundingClientRect), it forces the browser to synchronously recalculate layout before continuing. When repeated in a loop, this creates "layout thrashing" and severe frame drops.\n' +
      '3. Diagnostics: Use Chrome DevTools Performance panel to record scrolling. Look for purple "Forced reflow" / "Layout" warning flags inside long task bars.\n' +
      '4. Remediation: Batch all geometric reads together before executing writes; defer DOM writes to requestAnimationFrame; offload visual animations to GPU-composited properties (transform and opacity) which bypass layout and paint entirely; apply CSS containment (contain: content / layout) or content-visibility: auto to isolate table rows from causing page-wide reflows.',
  },
  {
    id: 'seed-fe-core-web-vitals',
    topicId: 'frontend-internals',
    conceptId: 'web-performance-vitals',
    approved: true,
    prompt:
      'Our web application is failing Core Web Vitals in the field, specifically LCP and INP on mobile devices with client-side rendered components. How would you audit, diagnose, and optimize LCP and INP?',
    focalPoints: [
      'LCP sub-parts: TTFB, resource load delay, resource load duration, element render delay',
      'INP optimization: breaking up long tasks, yield points via scheduler.yield() or setTimeout, reducing hydration overhead',
      'Prioritizing critical assets with preload, priority hints (fetchpriority="high"), and streaming SSR',
    ],
    modelAnswer:
      'Optimizing LCP and INP requires targeted interventions across the loading and runtime lifecycle:\n' +
      '1. Auditing: Inspect Chrome User Experience Report (CrUX) field metrics and reproduce locally using DevTools Performance panel with 4x CPU throttling and mobile network simulation.\n' +
      '2. LCP Optimization: Break LCP into TTFB, resource load delay, resource load duration, and element render delay. Eliminate render-blocking scripts; preload the hero image with <link rel="preload" as="image" fetchpriority="high">; optimize server response time (TTFB); and transition from client-side hydration to streaming SSR or Server Components so the critical DOM renders before heavy JS bundles finish evaluating.\n' +
      '3. INP Optimization: INP measures the worst latency of user interactions across page visits. Audit long tasks (>50ms) during user clicks and typing. Break long synchronous operations into smaller chunks by inserting yield points using scheduler.yield() or queueMicrotask/setTimeout; wrap non-urgent state updates in React startTransition; and defer non-critical third-party scripts (tag managers, analytics) to requestIdleCallback.',
  },

  // ===========================================================================
  // Postgres
  // ===========================================================================
  {
    id: 'seed-pg-btree-index',
    topicId: 'postgres',
    conceptId: 'pg-indexing-btree',
    approved: true,
    prompt:
      'A multi-column query on our transactions table is performing a sequential scan instead of using an index. How do B-tree column ordering rules and selectivity affect index scans vs bitmap scans?',
    focalPoints: [
      'Leading column requirement in composite B-tree indexes',
      'Selectivity threshold between Index Scan, Bitmap Scan, and Seq Scan',
      'Index-only scan prerequisites (visibility map and vacuuming)',
    ],
    modelAnswer:
      'Postgres B-tree index traversal and scan mechanics:\n' +
      '1. Leading column ordering: Composite B-tree indexes are sorted strictly from left to right (col1, col2, col3). A query filtering only on col2 or col3 cannot traverse the B-tree hierarchically and must skip the index or perform a costly index full scan. The most selective equality columns should typically come first.\n' +
      '2. Scan selection & selectivity: The query planner compares cost estimates based on row selectivity. For highly selective queries (<1-5% of table), it chooses an Index Scan (random disk I/O to fetch heap tuples). For moderate selectivity (5-20%), it chooses a Bitmap Index Scan, which gathers row pointers into an in-memory bitmap and sorts them physically to convert random I/O into sequential disk reads. For low selectivity (>20-30%) or small tables, a Sequential Scan is chosen because scanning every page sequentially is faster than hopping through index pointers.\n' +
      '3. Index-Only Scan: If all queried columns exist in the index (including payload columns added via INCLUDE), Postgres can return data directly from the index without visiting table heap pages, provided the pages are marked all-visible in the visibility map by autovacuum.',
  },
  {
    id: 'seed-pg-concurrency',
    topicId: 'postgres',
    conceptId: 'pg-concurrency-locking',
    approved: true,
    prompt:
      'We have a high-throughput inventory allocation endpoint where concurrent checkout requests cause deadlocks and serialization anomalies. How would you design locking in Postgres for this?',
    focalPoints: [
      'Explicit row locking (FOR UPDATE vs FOR NO KEY UPDATE vs SKIP LOCKED)',
      'Lock acquisition ordering to prevent deadlocks',
      'Optimistic concurrency control with version numbers vs pessimistic locking',
    ],
    modelAnswer:
      'Designing robust PostgreSQL concurrency control for high-throughput reservations:\n' +
      '1. Explicit row locking: Use SELECT ... FOR UPDATE to lock inventory rows pessimistically before modifying stock levels. Use FOR NO KEY UPDATE if foreign key columns are not updated, which allows concurrent references. For queue/reservation workers, use SELECT ... FOR UPDATE SKIP LOCKED so concurrent checkout workers immediately claim non-overlapping items without blocking or waiting.\n' +
      '2. Deadlock prevention via deterministic ordering: Deadlocks occur when transaction 1 locks Item A and requests Item B, while transaction 2 locks Item B and requests Item A. Eliminate deadlocks by sorting item IDs deterministically (e.g. ORDER BY id ASC) before acquiring locks in all transactions.\n' +
      '3. Optimistic Concurrency Control (OCC): When read-to-write contention is moderate, use an integer version column: UPDATE inventory SET stock = stock - 1, version = version + 1 WHERE id = :id AND version = :current_version AND stock >= 1. If 0 rows are updated, retry or fail cleanly without holding heavy pessimistic row locks.',
  },
  {
    id: 'seed-pg-query-planner-explain',
    topicId: 'postgres',
    conceptId: 'pg-query-planner-explain',
    approved: true,
    prompt:
      'A critical reporting query joining five large tables suddenly slowed down from 50ms to 12 seconds in production. How do you interpret EXPLAIN (ANALYZE, BUFFERS) output to identify planner misestimates, and how would you resolve them?',
    focalPoints: [
      'Comparing estimated rows vs actual rows and understanding cost formulas',
      'Identifying bad join algorithms (e.g., nested loop on millions of rows due to low estimate)',
      'Fixing issues via ANALYZE, adjusting default_statistics_target, extended statistics (CREATE STATISTICS), or work_mem',
    ],
    modelAnswer:
      'Diagnosing query plan regressions with EXPLAIN (ANALYZE, BUFFERS):\n' +
      '1. Interpreting EXPLAIN output: Run EXPLAIN (ANALYZE, BUFFERS, VERBOSE). Compare the planner’s estimated row count (rows=N) with the actual row count (actual rows=M). Look at Buffers: shared hit / read to identify where disk I/O bottlenecks occur.\n' +
      '2. Identifying bad join selections: When the planner severely underestimates rows (e.g. predicts 1 row, actually 50,000), it often chooses a Nested Loop Join instead of a Hash Join or Merge Join. Running a nested loop 50,000 times against a large table results in massive random I/O and catastrophic query degradation.\n' +
      '3. Resolving planner misestimates: Run ANALYZE on the joined tables to refresh pg_statistic; increase default_statistics_target (e.g. from 100 to 500 or 1000) for highly skewed columns to build more histogram buckets; create extended multi-column statistics (CREATE STATISTICS ... ON col1, col2) if query predicates involve correlated columns; and ensure work_mem is sized sufficiently so hash joins and sorts complete in memory without spilling to temporary disk files.',
  },
  {
    id: 'seed-pg-mvcc-vacuum-bloat',
    topicId: 'postgres',
    conceptId: 'pg-mvcc-mechanics',
    approved: true,
    prompt:
      'Our high-volume orders table is experiencing rapid disk growth and degraded query latency even though the row count is relatively stable. How does MVCC create dead tuples on updates and deletes, and how would you tune VACUUM to manage table and index bloat?',
    focalPoints: [
      'MVCC row versioning: xmin/xmax headers and why UPDATE creates a new physical tuple',
      'HOT (Heap-Only Tuples) optimization and fillfactor tuning',
      'Autovacuum settings: autovacuum_vacuum_scale_factor, cost limits, and transaction ID wraparound prevention',
    ],
    modelAnswer:
      'Managing PostgreSQL MVCC dead tuple bloat:\n' +
      '1. MVCC tuple lifecycle: In Postgres, UPDATE is implemented as an INSERT of a new physical tuple followed by marking the old tuple’s header with the updating transaction ID in xmax. The old tuple becomes a "dead tuple" once no active transaction snapshot can see it. Dead tuples remain on disk, causing table and index bloat until reclaimed.\n' +
      '2. Heap-Only Tuple (HOT) optimization: If an UPDATE does not alter any indexed columns and the target page has available space, Postgres performs a HOT update, linking the new tuple directly from the old tuple without adding new index pointers. Lowering the table fillfactor (e.g. from 100 to 80-90) reserves page space and drastically reduces index bloat.\n' +
      '3. Autovacuum tuning: By default, autovacuum triggers when dead tuples exceed 20% of the table (autovacuum_vacuum_scale_factor = 0.20). On large tables, this threshold is too loose. Tune table-specific settings: ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_cost_limit = 2000). This forces vacuuming to run frequently and complete quickly before dead tuples accumulate.\n' +
      '4. Reclaiming bloat: Autovacuum marks space for reuse within the table but does not return disk space to the OS. Use tools like pg_repack to rebuild bloated tables and indexes online without requiring an exclusive table lock.',
  },

  // ===========================================================================
  // Backend & REST APIs
  // ===========================================================================
  {
    id: 'seed-api-idempotency',
    topicId: 'backend-rest-apis',
    conceptId: 'api-idempotency',
    approved: true,
    prompt:
      'Design an end-to-end idempotency mechanism for payment charge requests that safely handles network retries, concurrent duplicate submissions, and payload mutations.',
    focalPoints: [
      'Idempotency key storage, expiration, and atomicity',
      'Handling in-flight concurrent requests with the same key',
      'Mismatched request payload validation for repeated keys',
    ],
    modelAnswer:
      'Architecting an end-to-end payment idempotency mechanism:\n' +
      '1. Request header & storage: Require an Idempotency-Key header from the client on payment endpoints. Store keys in Redis or a durable Postgres table with a TTL (e.g. 24 hours).\n' +
      '2. Atomic lock acquisition: Atomically insert the key with an "in_progress" state and request hash (e.g. SHA-256 of request path and body) using Redis SETNX or Postgres INSERT ... ON CONFLICT DO NOTHING. If another request is currently in progress with the same key, return HTTP 409 Conflict.\n' +
      '3. Payload validation: When a duplicate key arrives, compare its payload hash against the stored hash. If the payloads differ, reject the request with HTTP 422 Unprocessable Entity or 400 Bad Request to prevent accidental reuse of keys across different charge amounts.\n' +
      '4. Caching response: Once payment processing commits, update the idempotency record with the final HTTP status code and response body. Subsequent retries return the exact cached response body and status code immediately without re-executing payment processing.',
  },
  {
    id: 'seed-api-rate-limit',
    topicId: 'backend-rest-apis',
    conceptId: 'api-rate-limiting',
    approved: true,
    prompt:
      'How would you implement distributed rate limiting for our public API gateway to prevent abuse while accommodating legitimate sudden traffic bursts?',
    focalPoints: [
      'Token bucket vs sliding window counter algorithms',
      'Distributed counter synchronization and Redis atomicity',
      'Standard rate limit response headers and 429 Retry-After semantics',
    ],
    modelAnswer:
      'Implementing scalable distributed rate limiting at the API gateway:\n' +
      '1. Algorithm selection: Use the token bucket algorithm if bursts are permitted (tokens refill at a constant rate up to bucket capacity), or sliding window counter for smooth, rolling-window limits without boundary spikes.\n' +
      '2. Distributed state with Redis: Execute rate limiting checks inside Redis using atomic Lua scripts or Redis cell. A Lua script calculates tokens added since last timestamp, updates current tokens, and decrements atomically in a single round trip, eliminating race conditions between concurrent gateway nodes.\n' +
      '3. Response contract: On every request, return standard headers: RateLimit-Limit, RateLimit-Remaining, and RateLimit-Reset. When limits are exceeded, return HTTP 429 Too Many Requests with a Retry-After header indicating seconds until quota availability.\n' +
      '4. Tiered keys & fallbacks: Rate limit on a combination of API key / authenticated user ID for logged-in users, falling back to client IP for unauthenticated routes. In case of Redis unavailability, fail open with local in-memory fallback to avoid taking down public traffic.',
  },
  {
    id: 'seed-api-keyset-pagination',
    topicId: 'backend-rest-apis',
    conceptId: 'api-pagination-filtering',
    approved: true,
    prompt:
      'Our public REST API currently uses offset and limit pagination on a high-velocity activity feed endpoint, causing database CPU spikes on deep pages and duplicated items during active inserts. How would you redesign pagination and filtering for high throughput and consistency?',
    focalPoints: [
      'Offset pagination pitfalls: O(N) row scanning and page drift under concurrent mutations',
      'Keyset / cursor pagination design: composite index alignment on unique, immutable sort keys',
      'Opaque cursor encoding (Base64), bidirectional traversal, and filter parameter validation',
    ],
    modelAnswer:
      'Redesigning API pagination for high-velocity datasets:\n' +
      '1. Problems with offset/limit: OFFSET N requires the database engine to scan, count, and discard N rows before returning limit M rows, leading to O(N) execution time on deep pages. Furthermore, if new rows are inserted while a user browses, items shift across page boundaries, resulting in duplicated or skipped items.\n' +
      '2. Keyset (cursor) pagination design: Replace offset with a cursor based on an ordered, unique tuple such as (created_at, id). Queries filter directly on the indexed keyset: WHERE (created_at, id) < (:cursor_created_at, :cursor_id) ORDER BY created_at DESC, id DESC LIMIT :limit. This executes as an O(1) index seek regardless of page depth.\n' +
      '3. Cursor contract: Serialize and encode the cursor tuple into an opaque string (e.g. Base64 JSON) so client code does not couple to database column names. Return next_cursor and has_more boolean fields in response metadata.\n' +
      '4. Index backing: Ensure a composite index exists matching the exact sorting order: CREATE INDEX idx_activity_created_id ON activity_feed (created_at DESC, id DESC).',
  },
  {
    id: 'seed-api-jwt-revocation',
    topicId: 'backend-rest-apis',
    conceptId: 'auth-tokens-oauth',
    approved: true,
    prompt:
      'Our distributed microservices architecture uses stateless JWTs for API authentication, but security requires the ability to revoke user sessions immediately upon password reset or suspicious activity. How would you design token issuance, verification, and revocation across services?',
    focalPoints: [
      'Access token vs refresh token lifetimes and rotation mechanics',
      'Revocation strategies: token blocklists in distributed cache (Redis) vs user-level token version / issued-at invalidation',
      'Asymmetric signing (RS256/ES256) with JWKS rotation without microservice downtime',
    ],
    modelAnswer:
      'Architecting secure JWT issuance, verification, and real-time revocation:\n' +
      '1. Token lifetime separation: Issue short-lived access tokens (5–15 minutes) signed with asymmetric cryptography (RS256/ES256) paired with long-lived refresh tokens (7–30 days) stored securely in HttpOnly cookies or mobile keychains with refresh token rotation.\n' +
      '2. Asymmetric verification via JWKS: Expose public keys via a JSON Web Key Set (JWKS) endpoint at /.well-known/jwks.json. Services verify token signatures locally using cached public keys identified by the kid header, avoiding per-request network calls to the auth service.\n' +
      '3. Instant revocation mechanics: Maintain a fast distributed cache (Redis) storing revoked user states. When a password reset or session logout occurs, write a user token version (tokenVersion) or a validAfter timestamp to Redis with TTL equal to the maximum access token lifetime (e.g. 15 minutes). Services check this cache or rely on gateway validation.\n' +
      '4. Refresh token invalidation: Invalidate the refresh token in Postgres immediately upon revocation so no new access tokens can be issued after the current 15-minute window expires.',
  },

  // ===========================================================================
  // Node.js
  // ===========================================================================
  {
    id: 'seed-node-event-loop',
    topicId: 'nodejs',
    conceptId: 'node-event-loop-libuv',
    approved: true,
    prompt:
      'Explain the phases of the libuv event loop in Node.js and describe what happens to throughput when a route handler performs CPU-intensive crypto or JSON parsing.',
    focalPoints: [
      'Phases: timers, pending callbacks, poll, check (setImmediate), close',
      'process.nextTick and microtask starvation between phases',
      'Thread pool offloading vs blocking the event loop thread',
    ],
    modelAnswer:
      'The libuv event loop architecture in Node.js:\n' +
      '1. Loop phases: The loop runs continuously through distinct phases:\n' +
      '   - Timers: Executes callbacks scheduled by setTimeout and setInterval whose thresholds have expired.\n' +
      '   - Pending callbacks: Executes I/O callbacks deferred from previous iterations (e.g. some system errors).\n' +
      '   - Idle / Prepare: Internal libuv bookkeeping.\n' +
      '   - Poll: Retrieves new I/O events from the OS kernel (epoll/kqueue); blocks when no work is pending.\n' +
      '   - Check: Executes callbacks registered by setImmediate.\n' +
      '   - Close callbacks: Executes cleanup callbacks (e.g. socket.on("close")).\n' +
      '2. Microtask execution: Between each phase, Node.js empties the process.nextTickQueue followed by the microtask queue (Promise reactions). Recursive nextTick calls starve the event loop from ever advancing to the poll phase.\n' +
      '3. Impact of CPU-bound operations: The event loop is single-threaded. Running CPU-intensive synchronous crypto or massive JSON parsing directly on the main thread blocks execution completely. The thread cannot poll new network sockets or fire timers, causing latency to spike and HTTP request queues to saturate.',
  },
  {
    id: 'seed-node-streams-backpressure',
    topicId: 'nodejs',
    conceptId: 'node-streams-backpressure',
    approved: true,
    prompt:
      'A Node.js file export endpoint is crashing under production load due to out-of-memory errors when piping database query streams to HTTP responses. How does backpressure work across Readable and Writable streams, and how do you prevent buffer bloat?',
    focalPoints: [
      'Stream buffering mechanics: highWaterMark, drain event, and paused/flowing modes',
      'Avoiding memory exhaustion from mismatched producer and consumer speeds',
      'Safe pipeline composition using stream.pipeline() vs manual pipe() and error handling',
    ],
    modelAnswer:
      'Backpressure management and safe stream processing in Node.js:\n' +
      '1. Backpressure mechanism: Streams buffer data in memory up to highWaterMark (default 16KB for byte streams, 16 objects for objectMode). When consumer write speed is slower than producer read speed, the internal buffer fills up. At that point, writable.write(chunk) returns false, signaling to the readable stream to pause pushing data.\n' +
      '2. Resuming flow: When the writable finishes processing buffered chunks and empties its queue, it emits the "drain" event. The readable stream listens for "drain" and resumes reading.\n' +
      '3. Out-of-memory failure mode: If backpressure is ignored (e.g. pushing chunks into a stream without checking write() return value or using naive event listeners), unconsumed buffers accumulate in V8 heap memory until the process terminates with OOM.\n' +
      '4. Remediation with stream.pipeline: Avoid raw readable.pipe(writable) as it fails to properly clean up and close underlying streams on errors. Use stream.pipeline(dbStream, transformStream, res, (err) => { ... }) or stream/promises.pipeline, which handles backpressure automatically, tears down all streams on error, and prevents memory leaks.',
  },
  {
    id: 'seed-node-threadpool-exhaustion',
    topicId: 'nodejs',
    conceptId: 'node-process-thread-pool',
    approved: true,
    prompt:
      'Our Node.js API service experiences sudden HTTP request timeouts and delayed DNS lookups whenever multiple users upload avatar images that require bcrypt hashing and image resizing. Why does this happen in libuv, and how would you resolve it?',
    focalPoints: [
      'Libuv worker thread pool default size (UV_THREADPOOL_SIZE = 4) and which operations use it (crypto, fs, dns.lookup, zlib)',
      'Thread pool starvation blocking unrelated I/O (e.g. dns.lookup blocking HTTP outbound calls)',
      'Mitigation strategies: UV_THREADPOOL_SIZE tuning, offloading to worker_threads, or dedicated background microservices',
    ],
    modelAnswer:
      'Understanding and solving libuv thread pool starvation:\n' +
      '1. Libuv thread pool role: While network I/O is asynchronous and handled by kernel event notifications (epoll/kqueue), operations without non-blocking OS APIs are offloaded to libuv’s internal worker thread pool: fs.* file operations, crypto hashing (pbkdf2, bcrypt), compression (zlib), and dns.lookup.\n' +
      '2. Exhaustion root cause: The thread pool defaults to only 4 threads (UV_THREADPOOL_SIZE = 4). When concurrent avatar uploads trigger multiple bcrypt hashes or image processing tasks, all 4 worker threads become saturated with CPU-bound work. Because dns.lookup also relies on the thread pool, outbound database connection queries and HTTP requests are blocked waiting for an available thread, causing cascade timeouts.\n' +
      '3. Remediation:\n' +
      '   - Increase thread pool size at process start: UV_THREADPOOL_SIZE=16 or 32.\n' +
      '   - Use dns.resolve* instead of dns.lookup where possible (uses non-blocking c-ares).\n' +
      '   - Offload image processing and heavy CPU crypto to worker_threads (using Piscina thread pools) or decouple them completely to background worker processes via job queues.',
  },
  {
    id: 'seed-node-gc-memory-leaks',
    topicId: 'nodejs',
    conceptId: 'node-memory-gc-debugging',
    approved: true,
    prompt:
      'A long-running Node.js microservice shows a steady upward trend in resident set size (RSS) and heap used, eventually terminating with "JavaScript heap out of memory". How do you profile, identify, and fix common memory leaks in V8?',
    focalPoints: [
      'V8 generational garbage collector: New Space (Scavenger) vs Old Space (Mark-Sweep-Compact)',
      'Common Node.js leak vectors: retained closures, unbounded caches/maps, global event listeners, and timers',
      'Profiling techniques: heap snapshots via node --inspect / heapdump, comparing shallow vs retained size, and clinic.js / llnode',
    ],
    modelAnswer:
      'Profiling and resolving V8 memory leaks in Node.js:\n' +
      '1. V8 GC generational architecture: Memory is divided into New Space (young generation, collected frequently by Scavenger copying) and Old Space (tenured objects surviving multiple collections, collected by Mark-Sweep-Compact). A memory leak occurs when unused objects in Old Space remain referenced by root objects, escaping collection.\n' +
      '2. Common leak patterns: Unbounded in-memory caches (Maps without LRU eviction); dangling event listeners (emitter.on added per request without corresponding removeListener); uncleaned setInterval callbacks holding closures; and retained request contexts in global AsyncLocalStorage scopes.\n' +
      '3. Profiling strategy: Take three sequential heap snapshots under load using node --inspect and Chrome DevTools, or trigger programmatic snapshots using v8.writeHeapSnapshot(). Compare Snapshot 2 and Snapshot 3 in "Objects allocated between snapshots 1 and 2" view.\n' +
      '4. Analysis & fix: Inspect "Retained Size" (memory freed if object is deleted) versus "Shallow Size". Expand the Retainer tree to identify the root reference retaining the objects, and fix by introducing WeakMaps, explicit listener cleanup, and bounded LRU caches.',
  },

  // ===========================================================================
  // Behavioral & Leadership
  // ===========================================================================
  {
    id: 'seed-beh-conflict',
    topicId: 'behavioral',
    conceptId: 'conflict-resolution',
    approved: true,
    prompt:
      'Tell me about a time when you strongly disagreed with a peer or tech lead on a critical architectural decision. How did you navigate the disagreement, evaluate tradeoffs, and reach a resolution?',
    focalPoints: [
      'Objective criteria and prototype evidence over dogma',
      'Direct, respectful communication and active listening',
      'Disagree and commit or alignment on team goals',
    ],
    modelAnswer:
      'A structured behavioral answer using the STAR method:\n' +
      '1. Situation & Task: Describe a specific, high-stakes architectural disagreement (e.g. monolithic service vs microservice decomposition, or datastore selection) and the differing perspectives.\n' +
      '2. Action:\n' +
      '   - Depersonalize the discussion: Frame the disagreement around objective product requirements, latency SLAs, and operational complexity rather than personal opinions.\n' +
      '   - Evidence-based resolution: Propose a time-boxed proof-of-concept (POC) benchmark to test both approaches under realistic loads, letting data inform the outcome.\n' +
      '   - Active listening: Acknowledge the strengths of the opposing viewpoint and incorporate valid safeguards from their proposal.\n' +
      '3. Result & Learning: Highlight the collaborative outcome—either converging on the optimal architecture or committing fully ("disagree and commit") to avoid analysis paralysis, delivering the project on schedule with strong cross-functional trust.',
  },
  {
    id: 'seed-beh-incident-ownership',
    topicId: 'behavioral',
    conceptId: 'incident-ownership',
    approved: true,
    prompt:
      'Describe a situation where you led the response to a high-severity production outage or critical security incident. Walk me through your triage process, stakeholder communication, and how you drove the postmortem.',
    focalPoints: [
      'Incident command and operational triage: stopping the bleeding before root cause analysis',
      'Clear, timely stakeholder communications with executive transparency and calibrated updates',
      'Facilitating blameless postmortems that convert root causes into preventative systemic safeguards',
    ],
    modelAnswer:
      'Demonstrating incident leadership through STAR:\n' +
      '1. Situation: Describe a critical Sev-1 production outage (e.g. payment failure or data corruption) threatening customer SLA or revenue.\n' +
      '2. Triage & Mitigation: Establish immediate incident command. Prioritize restoring service ("stopping the bleeding" via rollback, feature flag toggle, or traffic diversion) over identifying root causes in real time.\n' +
      '3. Stakeholder Communication: Provide transparent, timestamped status updates every 15-30 minutes across executive, engineering, and customer support channels without assigning premature blame or speculating.\n' +
      '4. Postmortem Leadership: Facilitate a blameless postmortem analyzing the sequence of events, mean time to detect (MTTD), and mean time to resolve (MTTR). Identify systemic vulnerabilities (missing circuit breakers, inadequate canary testing) and track preventative action items with assigned owners.',
  },
  {
    id: 'seed-beh-ambiguous-initiative',
    topicId: 'behavioral',
    conceptId: 'driving-ambiguous-initiatives',
    approved: true,
    prompt:
      'Tell me about a time when you were tasked with leading an ambiguous, complex technical initiative with vague requirements and no clear roadmap. How did you define scope, align stakeholders, and drive execution?',
    focalPoints: [
      'Deconstructing ambiguous problems: interviewing stakeholders, discovering constraints, and defining boundaries',
      'Authoring technical RFCs/design docs with phased milestones and measurable success criteria',
      'Maintaining delivery momentum, managing scope creep, and adapting to emerging technical discoveries',
    ],
    modelAnswer:
      'Navigating ambiguity and driving execution:\n' +
      '1. Situation: Describe an underspecified business objective (e.g. "modernize the core ingestion platform" or "enter a new enterprise compliance market") with missing technical specs.\n' +
      '2. Discovering constraints: Conduct discovery interviews with product managers, security engineers, and external customers to identify hard operational constraints, success criteria, and non-goals.\n' +
      '3. Technical RFC & alignment: Author an RFC outlining the target architecture, tradeoff matrix, and phased delivery roadmap. Solicit cross-team feedback and achieve consensus.\n' +
      '4. Incremental delivery: Break the multi-quarter project into discrete, de-risked milestones with automated testing and canary deployments. Adapt pragmatically as hidden edge cases surface, keeping stakeholders informed and delivering measurable business impact.',
  },
  {
    id: 'seed-beh-technical-debt',
    topicId: 'behavioral',
    conceptId: 'managing-technical-debt',
    approved: true,
    prompt:
      'Tell me about a time when legacy technical debt was significantly slowing down your engineering team or causing reliability issues. How did you make the case to product leadership for refactoring, and how did you execute it without halting feature delivery?',
    focalPoints: [
      'Translating engineering technical debt into quantified business impact (velocity drag, outage risk, infrastructure costs)',
      'Negotiating dedicated capacity or weaving debt remediation incrementally into product feature roadmaps',
      'Safe refactoring practices: characterization testing, strangler fig pattern, and feature flagging',
    ],
    modelAnswer:
      'Pragmatic technical debt remediation:\n' +
      '1. Situation: Detail a legacy subsystem (e.g. tightly coupled billing monolith or unmaintainable state management) generating frequent regressions and slowing down release cycles.\n' +
      '2. Business case alignment: Avoid arguing for "clean code" in the abstract. Quantify the business impact: engineering velocity drag (PR cycle times doubled), customer-reported bugs, and infrastructure cost bloat. Partner with product managers to agree on a regular 20% capacity allocation or tie refactoring directly to high-priority upcoming epics.\n' +
      '3. Execution strategy: Use the Strangler Fig pattern to replace legacy code paths incrementally rather than attempting a risky big-bang rewrite. Write extensive characterization tests and deploy behind feature flags with shadow verification.\n' +
      '4. Results: Demonstrate measurable improvements post-refactoring: e.g. 50% faster feature turnaround times, zero regression outages, and improved developer morale.',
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
