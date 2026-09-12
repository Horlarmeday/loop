import { ConceptDefinition, TopicDefinition } from '../types';

export const nodejsTopic: TopicDefinition = {
  id: 'nodejs',
  title: 'Node.js',
};

export const nodejsConcepts: ConceptDefinition[] = [
  {
    id: 'node-event-loop-libuv',
    topicId: 'nodejs',
    title: 'Node.js Event Loop & Libuv Architecture',
    summary:
      'The multi-phase libuv event loop driving asynchronous I/O in Node.js: timers (setTimeout, setInterval), pending callbacks, idle/prepare, poll (I/O events), check (setImmediate), and close phases, plus nextTickQueue priorities.',
    dependsOn: [],
    interviewW: 1.2,
  },
  {
    id: 'node-process-thread-pool',
    topicId: 'nodejs',
    title: 'Libuv Worker Thread Pool & Blocking Operations',
    summary:
      'How Node.js offloads synchronous system operations (DNS resolution, fs file operations, crypto hashing) to the libuv thread pool, managing UV_THREADPOOL_SIZE, and avoiding thread pool exhaustion.',
    dependsOn: ['node-event-loop-libuv'],
    interviewW: 1.1,
  },
  {
    id: 'node-streams-backpressure',
    topicId: 'nodejs',
    title: 'Streams & Backpressure Management',
    summary:
      'Handling high-throughput data pipelines using Readable, Writable, Transform, and Duplex streams: respecting drain events, preventing memory buffer bloating via pipeline(), and stream chunking.',
    dependsOn: ['node-event-loop-libuv'],
    interviewW: 1.1,
  },
  {
    id: 'node-buffer-binary-data',
    topicId: 'nodejs',
    title: 'Buffers & Raw Binary Memory',
    summary:
      'Allocating and manipulating binary data outside the V8 heap using Buffer and Uint8Array: allocation security (Buffer.alloc vs Buffer.allocUnsafe), character encodings, and binary protocol parsing.',
    dependsOn: ['node-streams-backpressure'],
    interviewW: 0.9,
  },
  {
    id: 'node-memory-gc-debugging',
    topicId: 'nodejs',
    title: 'V8 Heap Structure, Garbage Collection & Memory Leaks',
    summary:
      'Understanding the V8 generational garbage collector (Scavenge vs Mark-Sweep-Compact), diagnosing heap growth, taking heap snapshots, and tracking down common memory leaks such as retained event listeners or unclosed sockets.',
    dependsOn: ['node-event-loop-libuv'],
    interviewW: 1.1,
  },
  {
    id: 'node-clustering-workers',
    topicId: 'nodejs',
    title: 'Multi-Process Concurrency: Cluster & Worker Threads',
    summary:
      'Scaling Node.js across multiple CPU cores: fork-based process clustering with IPC for stateless HTTP request sharing versus worker_threads with shared ArrayBuffers for CPU-bound computation.',
    dependsOn: ['node-process-thread-pool'],
    interviewW: 1.1,
  },
  {
    id: 'node-module-system',
    topicId: 'nodejs',
    title: 'Module Systems: CommonJS vs ES Modules',
    summary:
      'Interoperability mechanics between synchronous CommonJS (require, module.exports, synchronous module evaluation) and asynchronous ES Modules (import, export, top-level await), circular dependency resolution, and loader hooks.',
    dependsOn: ['node-event-loop-libuv'],
    interviewW: 0.9,
  },
  {
    id: 'node-error-handling-signals',
    topicId: 'nodejs',
    title: 'Asynchronous Error Handling & Process Lifecycle',
    summary:
      'Managing uncaught exceptions and rejected promises: difference between operational errors and programmer bugs, handling uncaughtException / unhandledRejection, and executing graceful shutdowns on SIGINT / SIGTERM.',
    dependsOn: ['node-event-loop-libuv'],
    interviewW: 1.1,
  },
  {
    id: 'node-async-context-tracking',
    topicId: 'nodejs',
    title: 'AsyncLocalStorage & Context Propagation',
    summary:
      'Propagating request-scoped execution state across asynchronous callback boundaries using AsyncLocalStorage and AsyncResource without passing context arguments explicitly through function parameters.',
    dependsOn: ['node-event-loop-libuv'],
    interviewW: 1.0,
  },
  {
    id: 'node-native-addons-napi',
    topicId: 'nodejs',
    title: 'Native Addons & Node-API (N-API)',
    summary:
      'Interfacing Node.js with native C/C++ or Rust libraries using Node-API (formerly N-API): ABI stability guarantees across Node versions, thread-safe functions, and passing memory pointers safely.',
    dependsOn: ['node-process-thread-pool'],
    interviewW: 0.8,
  },
];
