import { QUALITY_OVERALL_BANDS } from '../bands';
import type { GoldenTranscriptFixture } from '../types';

export const nodejsGoldenFixtures: readonly GoldenTranscriptFixture[] = [
  {
    id: 'nodejs-strong',
    topicId: 'nodejs',
    quality: 'strong',
    title:
      'Libuv phases, stream backpressure, thread pool starvation, and cluster vs workers',
    rationale:
      'Strong senior response: accurately orders nextTick/microtask drains between libuv phases, explains stream highWaterMark and drain backpressure with pipeline(), diagnoses UV_THREADPOOL_SIZE contention, and distinguishes cluster vs worker_threads.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.strong,
    expectedStrengthConceptIds: [
      'node-event-loop-libuv',
      'node-process-thread-pool',
      'node-streams-backpressure',
      'node-clustering-workers',
    ],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'A Node.js API streams 500 MB CSV exports from Postgres to S3 while also handling bcrypt password logins and health checks. Under load, health checks stall and RSS memory spikes before OOM. Diagnose the likely causes and how you would architect this cleanly.',
      },
      {
        role: 'user',
        content:
          'Two distinct bottlenecks are hitting simultaneously. First, RSS spiking to OOM during 500 MB exports is classic broken stream backpressure: if you push chunks into a Writable faster than S3 socket upload drains—or ignore writable.write() returning false—Node buffers unbounded chunks in RAM above the 16 KB default highWaterMark. Wrapping the Readable -> Transform -> Writable chain in stream.pipeline() automatically pauses upstream reads on backpressure until the drain event fires, caps memory at a few megabytes, and destroys all streams on premature client abort to prevent descriptor leaks. Second, bcrypt.hash runs on the libuv thread pool, which defaults to UV_THREADPOOL_SIZE=4. Concurrent logins plus fs/dns.lookup calls saturate all 4 worker threads, queueing I/O callbacks and delaying health checks. Increasing UV_THREADPOOL_SIZE up to core count helps only up to a point before CPU contention degrades event-loop tick latency.',
      },
      {
        role: 'assistant',
        content:
          'Why can a health check endpoint still stall even if you move bcrypt off the main thread, and how do process.nextTick and Promises interact with libuv event loop phases?',
      },
      {
        role: 'user',
        content:
          'Every libuv tick moves through timers, pending callbacks, idle/prepare, poll (where network I/O and incoming HTTP health checks wait), check (setImmediate), and close callbacks. However, Node drains process.nextTickQueue and then the V8 microtask queue (Promises) after every single callback phase transition—not just once per full loop iteration. Recursive process.nextTick calls or unbounded Promise chains starve the poll phase completely, so incoming health-check sockets sit unaccepted. Synchronous CSV parsing or JSON.stringify on large buffers also blocks the single JS thread directly during poll. Moving CPU-bound CSV transform or bcrypt to worker_threads (with a bounded pool and SharedArrayBuffer or structured clone) keeps the main loop poll phase under a few milliseconds, whereas cluster forks separate processes with independent V8 heaps for stateless HTTP scaling.',
      },
      {
        role: 'assistant',
        content:
          'What tradeoff do you weigh between increasing UV_THREADPOOL_SIZE to 64 vs offloading work to a bounded worker_threads pool or separate worker service?',
      },
      {
        role: 'user',
        content:
          'Bumping UV_THREADPOOL_SIZE to 64 on a 4-vCPU container causes severe OS context-switching and 64x per-thread native memory overhead while giving dns.lookup no isolation from expensive crypto. A bounded worker_threads pool sized to ~cores - 1 keeps CPU work isolated with explicit queue depth limits (returning 503 load-shedding when full), while offloading 500 MB exports to an async background worker process protects interactive API p99 latency at the cost of extra deployment/queue complexity.',
      },
    ],
  },
  {
    id: 'nodejs-mediocre',
    topicId: 'nodejs',
    quality: 'mediocre',
    title:
      'Identifies streams and clustering generally, fuzzy on libuv phases and thread pool',
    rationale:
      'Mediocre response: knows streams avoid loading whole files into memory and mentions worker threads/clustering, but cannot explain backpressure mechanics (highWaterMark/drain), libuv phase transitions, or UV_THREADPOOL_SIZE contention.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.mediocre,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [],
    transcript: [
      {
        role: 'assistant',
        content:
          'A Node.js API streams 500 MB CSV exports from Postgres to S3 while also handling bcrypt password logins and health checks. Under load, health checks stall and RSS memory spikes before OOM. Diagnose the likely causes and how you would architect this cleanly.',
      },
      {
        role: 'user',
        content:
          'Memory is probably spiking because the CSV data is being buffered in memory faster than it is being uploaded, or someone used .pipe() without proper error handling. Using Node streams properly with stream.pipeline helps manage memory so you do not hold the whole 500 MB at once. For bcrypt, hashing passwords is CPU-intensive, so if too many logins happen at once it can slow down the server and delay health checks.',
      },
      {
        role: 'assistant',
        content:
          'Under the hood, why does async bcrypt still cause bottlenecks in Node, and how do worker_threads compare to Node cluster mode here?',
      },
      {
        role: 'user',
        content:
          'Even async bcrypt uses Node internal threads—I think there is a small thread pool—so heavy hashing can block things up. To fix it, we could use cluster mode to spawn a Node process per CPU core so more requests run in parallel, or move heavy work into worker_threads so the main event loop stays free.',
      },
      {
        role: 'assistant',
        content:
          'What tradeoffs exist between scaling with cluster vs worker_threads vs moving the export job out of the API process?',
      },
      {
        role: 'user',
        content:
          'Cluster duplicates memory for each process, while worker threads share the same process and are lighter weight for CPU tasks. Moving the 500 MB export to a background job is cleaner for reliability, though it means the user cannot download it synchronously in one HTTP call.',
      },
    ],
  },
  {
    id: 'nodejs-weak',
    topicId: 'nodejs',
    quality: 'weak',
    title: 'Confuses Node event loop with OS threads and ignores backpressure',
    rationale:
      'Weak response: thinks Node runs JS callbacks in parallel threads, assumes Promise.all solves CPU bottlenecks and memory spikes, and confuses process.nextTick with setImmediate.',
    expectedOverallBand: QUALITY_OVERALL_BANDS.weak,
    expectedStrengthConceptIds: [],
    expectedGapConceptIds: [
      'node-event-loop-libuv',
      'node-streams-backpressure',
      'node-process-thread-pool',
    ],
    transcript: [
      {
        role: 'assistant',
        content:
          'A Node.js API streams 500 MB CSV exports from Postgres to S3 while also handling bcrypt password logins and health checks. Under load, health checks stall and RSS memory spikes before OOM. Diagnose the likely causes and how you would architect this cleanly.',
      },
      {
        role: 'user',
        content:
          'If health checks stall, you should wrap the login and export handlers in async/await and Promise.all so Node runs them asynchronously in the background without blocking the main thread. For the memory issue, just pass --max-old-space-size=8192 or use Buffer.allocUnsafe so buffers are faster.',
      },
      {
        role: 'assistant',
        content:
          'Does wrapping a stream or CPU-heavy loop in async/await stop memory from growing when S3 uploads slower than Postgres sends rows?',
      },
      {
        role: 'user',
        content:
          'Yes, async/await lets Node pause the function automatically and switch to other requests, and V8 garbage collection frees the buffers right away as soon as await resolves.',
      },
      {
        role: 'assistant',
        content:
          'How do process.nextTick, setImmediate, and the libuv thread pool affect when callbacks run in Node?',
      },
      {
        role: 'user',
        content:
          'process.nextTick defers work to the next event loop tick after I/O finishes, whereas setImmediate runs right away before anything else. Node gives every async function its own libuv thread so they never wait on each other.',
      },
    ],
  },
];
