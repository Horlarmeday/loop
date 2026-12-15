import { QUALITY_OVERALL_BANDS } from '../bands';
import type { GoldenTranscriptFixture } from '../types';

export const systemDesignGoldenFixtures: readonly GoldenTranscriptFixture[] = [
  {
    id: 'system-design-strong',
    topicId: 'system-design',
    quality: 'strong',
    title: 'Multi-region read-heavy catalog cache & stampede protection',
    rationale:
      'Strong senior response: structures assumptions up front, computes QPS and working set math unprompted, details write-through vs cache-aside invalidation with bounded staleness, and solves thundering herd via singleflight + XFetch.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.strong,
    expectedStrengthConceptIds: [
      'cache-invalidation',
      'cache-stampede',
      'capacity-estimation',
      'system-tradeoffs',
    ],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'Design the read-heavy caching layer for an e-commerce product catalog serving 50,000 requests per second at peak, where inventory counts update frequently.',
      },
      {
        role: 'user',
        content:
          'First, let me separate the data by freshness requirement: product metadata (titles, descriptions, images) changes rarely and tolerates 30–60s staleness, whereas inventory availability is write-heavy and cannot oversell. At 50k QPS with an average 4 KB serialized payload, raw bandwidth is ~200 MB/s. Assuming 10M SKUs with a 20% hot working set, 2M active keys take ~8 GB in Redis, which comfortably fits in a sharded Redis cluster with read replicas. I would use cache-aside for metadata with explicit invalidation on catalog publish plus a 5-minute TTL safety net, and keep authoritative inventory decrements in Postgres with short 2-second TTL or write-through updates so checkout always verifies the primary.',
      },
      {
        role: 'assistant',
        content:
          'Suppose a flash-sale SKU expires from Redis right at peak traffic and 8,000 concurrent requests miss the key simultaneously. How does your design behave?',
      },
      {
        role: 'user',
        content:
          'Without stampede protection, all 8,000 misses pile onto the Postgres primary and exhaust connection pools within milliseconds. To prevent that, I would combine two layers: first, per-instance request coalescing (singleflight) so each API pod sends at most one DB query per key, paired with a short Redis SET NX PX distributed lease (~100ms) for cross-pod deduplication. Followers either wait briefly on pub/sub or serve a stale-while-revalidate copy if present. Second, for hot keys I would apply probabilistic early expiration (XFetch), recomputing slightly before TTL expiry when delta * beta * ln(rand) crosses the remaining TTL. The tradeoff is slightly higher background compute and stale-by-seconds reads in exchange for deterministic tail latency and protecting the database from cascading failure.',
      },
      {
        role: 'assistant',
        content:
          'What happens to read-your-own-writes consistency if a merchant updates a product price and immediately refreshes their dashboard against a read replica?',
      },
      {
        role: 'user',
        content:
          'Asynchronous replication lag—say 200ms to 2 seconds—can serve the old price and trick the merchant into retrying. For merchant-mutated entities, I would pin reads for that merchant or SKU to the primary for a short session window (e.g., 5 seconds via a sticky cookie or version token) or compare the replica WAL LSN against the write response LSN before serving. That adds primary load strictly for recent writers while keeping 99% of buyer read traffic on replicas.',
      },
    ],
  },
  {
    id: 'system-design-mediocre',
    topicId: 'system-design',
    quality: 'mediocre',
    title: 'Basic Redis caching without quantitative bounds or stampede depth',
    rationale:
      'Mediocre response: understands basic cache-aside and replication concepts, but skips capacity estimation, mentions tradeoffs only when prompted without numbers, and gives surface-level answers to stampede and replication lag.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.mediocre,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'Design the read-heavy caching layer for an e-commerce product catalog serving 50,000 requests per second at peak, where inventory counts update frequently.',
      },
      {
        role: 'user',
        content:
          'Yeah, so for 50,000 requests per second we definitely cannot hit the database every time. I would put Redis in front of Postgres using a cache-aside pattern. When a user requests a product, the service checks Redis first. If it is a cache hit we return it immediately, and if it is a miss we query Postgres, write the product back into Redis with a TTL like 60 seconds, and return it to the user. That way Redis absorbs most of the read load.',
      },
      {
        role: 'assistant',
        content:
          'Suppose a flash-sale SKU expires from Redis right at peak traffic and 8,000 concurrent requests miss the key simultaneously. How does your design behave?',
      },
      {
        role: 'user',
        content:
          'Right, that would cause a lot of load on Postgres if they all miss at once. To handle that, we could probably add a mutex or a lock so only one request queries the database and updates Redis while the others wait a little bit. Or we could just make the TTL longer or pre-warm the cache before the flash sale starts so the key does not expire during peak traffic.',
      },
      {
        role: 'assistant',
        content:
          'What tradeoffs are involved with locking or extending TTLs, and how would you handle stale reads if you add database read replicas?',
      },
      {
        role: 'user',
        content:
          'Well, locking adds a bit of latency because other requests have to wait, and longer TTLs mean users might see slightly older prices or inventory for longer. For read replicas, replication lag could cause stale data right after an update, so maybe we just read from the master for important things or accept eventual consistency for normal catalog browsing.',
      },
    ],
  },
  {
    id: 'system-design-weak',
    topicId: 'system-design',
    quality: 'weak',
    title: 'Flawed mental model of cache consistency and replication',
    rationale:
      'Weak response: treats Redis as a magic silver bullet, proposes dangerous dual-writes without failure handling, confuses replication lag with network caching, and ignores interviewer probing on stampede and consistency.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.weak,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [
      'cache-invalidation',
      'cache-stampede',
      'replication-lag',
      'system-tradeoffs',
    ],
    transcript: [
      {
        role: 'assistant',
        content:
          'Design the read-heavy caching layer for an e-commerce product catalog serving 50,000 requests per second at peak, where inventory counts update frequently.',
      },
      {
        role: 'user',
        content:
          'Just put everything in Redis forever and remove the TTL so there are never cache misses. Whenever the product updates, the app updates Postgres and Redis at the exact same time, so both are always 100% consistent and we get zero database load and zero latency.',
      },
      {
        role: 'assistant',
        content:
          'What happens if the write to Postgres succeeds and the update to Redis fails or two updates race? Also, what happens if Redis restarts cold during peak traffic?',
      },
      {
        role: 'user',
        content:
          'Redis is in-memory and super fast so it basically never fails, and if you use a cluster it handles races automatically. If it restarts cold the database will just handle the traffic for a second until Redis fills back up.',
      },
      {
        role: 'assistant',
        content:
          'At 50,000 requests per second, walk through what happens to your database if Redis restarts cold, and how you handle replication lag across DB nodes.',
      },
      {
        role: 'user',
        content:
          'We can just add more database replicas and put a CDN in front of the database so replication lag does not happen. That solves both scaling and consistency without needing complicated locking.',
      },
    ],
  },
];
