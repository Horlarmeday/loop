import { ConceptDefinition, TopicDefinition } from '../types';

export const frontendInternalsTopic: TopicDefinition = {
  id: 'frontend-internals',
  title: 'Frontend Internals',
};

export const frontendInternalsConcepts: ConceptDefinition[] = [
  {
    id: 'js-event-loop',
    topicId: 'frontend-internals',
    title: 'JavaScript Event Loop & Concurrency',
    summary:
      'The browser single-threaded concurrency runtime: coordinating call stack execution, microtask drain order (Promise reactions, MutationObserver, queueMicrotask), and macrotask scheduling (timers, UI events) to avoid main thread starvation.',
    dependsOn: [],
    interviewW: 1.1,
  },
  {
    id: 'closures-scope',
    topicId: 'frontend-internals',
    title: 'Closures, Lexical Scope & Garbage Collection',
    summary:
      'Lexical environment record chains, identifier lookups across nested scopes, and heap retention semantics where long-lived closures inadvertently prevent unreferenced DOM trees or large arrays from being garbage collected.',
    dependsOn: ['js-event-loop'],
    interviewW: 1.0,
  },
  {
    id: 'prototypes-this',
    topicId: 'frontend-internals',
    title: 'Prototypes, Inheritance & Dynamic This Binding',
    summary:
      'Object delegation along the [[Prototype]] chain, prototype pollution risks, ES6 class syntactic sugar mechanics, and dynamic resolution of "this" across constructor invocation, call/apply/bind, and lexical arrow functions.',
    dependsOn: ['closures-scope'],
    interviewW: 0.9,
  },
  {
    id: 'browser-rendering-pipeline',
    topicId: 'frontend-internals',
    title: 'Browser Rendering Pipeline & Critical Rendering Path',
    summary:
      'Step-by-step transformation from HTML/CSS/JS to displayed pixels: DOM and CSSOM construction, render tree calculation, layout geometry (reflow), painting bitmaps, and GPU compositing layers.',
    dependsOn: ['js-event-loop'],
    interviewW: 1.1,
  },
  {
    id: 'web-performance-vitals',
    topicId: 'frontend-internals',
    title: 'Core Web Vitals & Runtime Performance',
    summary:
      'Auditing and optimizing field user experience metrics: Largest Contentful Paint (LCP) for loading speed, Interaction to Next Paint (INP) for main-thread responsiveness, and Cumulative Layout Shift (CLS) for visual stability.',
    dependsOn: ['browser-rendering-pipeline'],
    interviewW: 1.1,
  },
  {
    id: 'react-reconciliation',
    topicId: 'frontend-internals',
    title: 'React Fiber & Reconciliation Engine',
    summary:
      'How React determines DOM updates: double-buffered fiber trees, element key identity during list diffs, commit phase DOM mutations, and cooperative scheduling between urgent interactions and low-priority transitions.',
    dependsOn: ['js-event-loop'],
    interviewW: 1.2,
  },
  {
    id: 'react-hooks-pitfalls',
    topicId: 'frontend-internals',
    title: 'React Hook Semantics & Stale Closures',
    summary:
      'Internal mechanics of React hooks: linked-list state slots, reference stability in dependency arrays, debugging stale closures inside asynchronous callbacks, and avoiding cyclic useEffect triggers.',
    dependsOn: ['react-reconciliation', 'closures-scope'],
    interviewW: 1.1,
  },
  {
    id: 'rendering-performance',
    topicId: 'frontend-internals',
    title: 'Component Rendering & DOM Virtualization',
    summary:
      'Mitigating redundant render cascades using memoized selectors, React.memo, pure component boundaries, fine-grained state colocation, and windowing/virtualization for large datasets.',
    dependsOn: ['react-reconciliation'],
    interviewW: 1.0,
  },
  {
    id: 'client-state-architecture',
    topicId: 'frontend-internals',
    title: 'Client State Architecture & Server Cache',
    summary:
      'Structuring frontend state domains: isolating asynchronous server-state caches (e.g. TanStack Query) with background revalidation from transient client UI state and global stores.',
    dependsOn: ['react-reconciliation'],
    interviewW: 1.0,
  },
  {
    id: 'network-security-browser',
    topicId: 'frontend-internals',
    title: 'Browser Security Models & Network Sandboxing',
    summary:
      'Browser security enforcement boundaries: Same-Origin Policy, CORS preflight checks and headers, Content Security Policy (CSP) mitigating XSS, and modern cookie isolation attributes (SameSite, HttpOnly).',
    dependsOn: ['browser-rendering-pipeline'],
    interviewW: 0.9,
  },
];
