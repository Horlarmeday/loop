import { QUALITY_OVERALL_BANDS } from '../bands';
import type { GoldenTranscriptFixture } from '../types';

export const backendRestApisGoldenFixtures: readonly GoldenTranscriptFixture[] =
  [
    {
      id: 'backend-rest-apis-strong',
      topicId: 'backend-rest-apis',
      quality: 'strong',
      title:
        'Idempotent payments, keyset pagination, and sliding-window rate limits',
      rationale:
        'Strong senior response: distinguishes atomic idempotency key state machine (in-flight lock, payload hash conflict 422/409, replay), explains keyset cursor pagination stability over offset, and quantifies token-bucket/sliding-window tradeoffs.',
      expectedOverallBand: QUALITY_OVERALL_BANDS.strong,
      expectedStrengthConceptIds: [
        'api-idempotency',
        'api-pagination-filtering',
        'api-rate-limiting',
      ],
      expectedGapConceptIds: [],
      transcript: [
        {
          role: 'assistant',
          content:
            'Design the POST /v1/charges endpoint for a high-throughput payments API so network retries never double-charge a customer, and design GET /v1/charges to paginate millions of rows reliably.',
        },
        {
          role: 'user',
          content:
            'For POST /v1/charges, I require an Idempotency-Key header (UUIDv4) scoped per merchant_id. Inside a Postgres transaction—or Redis lease + Postgres unique constraint on (merchant_id, idempotency_key)—we record the request payload SHA-256 hash and an IN_PROGRESS state before calling the payment processor. If a concurrent retry arrives while IN_PROGRESS, we return 409 Conflict with Retry-After rather than running two charges. If the key exists with a different payload hash, we return 422 Unprocessable Entity so client bugs reusing keys fail loudly. Once the processor responds, we atomically persist the status code and response body with a 24-hour TTL and replay that exact response on subsequent retries. For GET /v1/charges, I avoid OFFSET/LIMIT because at offset 1,000,000 Postgres scans and discards 1M rows, and concurrent inserts cause row drift/duplicates. Instead I use opaque base64 keyset cursors encoding (created_at, id) with WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT $3, backed by a composite index.',
        },
        {
          role: 'assistant',
          content:
            'What happens if your server crashes after charging the external payment provider but before committing the completed idempotency record to Postgres?',
        },
        {
          role: 'user',
          content:
            'That is the classic distributed commit gap. First, pass the same deterministic idempotency key downstream to the external payment provider so even if our own state remains IN_PROGRESS and a worker or retry hits the provider again, the provider deduplicates the charge. Second, treat the DB record as a two-phase recovery log: an IN_PROGRESS row older than 30 seconds triggers a reconciliation check against the provider API by key before either finalizing the receipt or marking it failed. The tradeoff is slightly higher p99 latency (~1 extra DB update) for strict exactly-once billing semantics.',
        },
        {
          role: 'assistant',
          content:
            'How would you rate-limit POST /v1/charges per merchant across 20 stateless API pods?',
        },
        {
          role: 'user',
          content:
            'I would use a Redis-backed token bucket via an atomic Lua script keyed by merchant tier (e.g., 100 req/s steady, burst 250), returning HTTP 429 with RateLimit-Remaining, RateLimit-Reset, and Retry-After headers. Compared to a fixed-window counter—which allows 2x burst spikes at window boundaries—token bucket handles brief legitimate bursts smoothly while bounding sustained rate with O(1) memory per key (2 integers vs sliding-window log storing every timestamp). If Redis is momentarily unreachable, I fail open with a local per-pod fallback cap (~20 req/s) for payments rather than dropping 100% of merchant checkout traffic.',
        },
      ],
    },
    {
      id: 'backend-rest-apis-mediocre',
      topicId: 'backend-rest-apis',
      quality: 'mediocre',
      title:
        'Knows idempotency keys and cursors at surface level without failure modes',
      rationale:
        'Mediocre response: names Idempotency-Key and cursor pagination, but misses payload-mismatch detection, concurrent in-flight races, crash recovery between provider and DB, and fixed-window boundary bursts.',
      expectedOverallBand: QUALITY_OVERALL_BANDS.mediocre,
      expectedStrengthConceptIds: [],
      expectedGapConceptIds: [],
      transcript: [
        {
          role: 'assistant',
          content:
            'Design the POST /v1/charges endpoint for a high-throughput payments API so network retries never double-charge a customer, and design GET /v1/charges to paginate millions of rows reliably.',
        },
        {
          role: 'user',
          content:
            'For POST /v1/charges, the client should send an Idempotency-Key header. On the server, we check Redis or the database to see if we already saw that key. If we did, we return the saved response instead of charging the card again. For GET /v1/charges, cursor pagination is better than offset pagination because offset gets slow on large tables and can skip items if new charges come in.',
        },
        {
          role: 'assistant',
          content:
            'What happens if two identical retries hit two different API servers at the exact same millisecond before the first request finishes?',
        },
        {
          role: 'user',
          content:
            'If they arrive at the exact same time, both might miss the check and charge the customer twice. So we could put a unique constraint in the database on the idempotency key or use a Redis lock so only one request processes it.',
        },
        {
          role: 'assistant',
          content:
            'How would you rate-limit POST /v1/charges per merchant across multiple API pods, and what tradeoffs exist between algorithms?',
        },
        {
          role: 'user',
          content:
            'We can store request counts per merchant in Redis with a 1-minute expiry using INCR and return 429 Too Many Requests when they go over the limit. A sliding window or token bucket is more accurate than a fixed counter, though a simple Redis INCR is easier to implement and fast.',
        },
      ],
    },
    {
      id: 'backend-rest-apis-weak',
      topicId: 'backend-rest-apis',
      quality: 'weak',
      title:
        'Confuses HTTP semantics, uses offset pagination, and stores rate limits in memory',
      rationale:
        'Weak response: thinks POST is naturally idempotent or relies on client-side disabling, uses deep OFFSET/LIMIT, and uses per-pod in-memory maps for rate limiting.',
      expectedOverallBand: QUALITY_OVERALL_BANDS.weak,
      expectedStrengthConceptIds: [],
      expectedGapConceptIds: [
        'api-idempotency',
        'api-pagination-filtering',
        'api-rate-limiting',
      ],
      transcript: [
        {
          role: 'assistant',
          content:
            'Design the POST /v1/charges endpoint for a high-throughput payments API so network retries never double-charge a customer, and design GET /v1/charges to paginate millions of rows reliably.',
        },
        {
          role: 'user',
          content:
            'To avoid double charges, the frontend should disable the Pay button after clicking it, and on the backend we can use PUT /v1/charges instead of POST because PUT is idempotent by HTTP spec. For GET /v1/charges, standard ?page=1&limit=50 with SQL OFFSET and LIMIT handles millions of rows cleanly.',
        },
        {
          role: 'assistant',
          content:
            'Does changing the HTTP verb from POST to PUT stop a mobile client from double-charging on a timeout retry, and what happens to SQL OFFSET at page 50,000?',
        },
        {
          role: 'user',
          content:
            'HTTP handles PUT retries safely at the protocol layer so the server only runs it once. For OFFSET, as long as there is an index on the table, Postgres jumps straight to row 2.5 million in O(1).',
        },
        {
          role: 'assistant',
          content:
            'How would you enforce a 100 req/s rate limit across 20 API servers?',
        },
        {
          role: 'user',
          content:
            'Keep a JavaScript Map in each Node process counting requests per merchant IP and return HTTP 500 when they exceed 100. That avoids needing any external service like Redis.',
        },
      ],
    },
  ];
