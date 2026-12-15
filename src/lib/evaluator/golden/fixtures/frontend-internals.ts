import { QUALITY_OVERALL_BANDS } from '../bands';
import type { GoldenTranscriptFixture } from '../types';

export const frontendInternalsGoldenFixtures: readonly GoldenTranscriptFixture[] =
  [
    {
      id: 'frontend-internals-strong',
      topicId: 'frontend-internals',
      quality: 'strong',
      title: 'Event loop drain order, Fiber scheduling, and INP optimization',
      rationale:
        'Strong senior response: accurately contrasts microtask checkpoint draining vs macrotask ticks, explains React Fiber double-buffering and lane priorities, and quantifies main-thread frame budgets (16.6ms / 200ms INP).',
      expectedOverallBand: QUALITY_OVERALL_BANDS.strong,
      expectedStrengthConceptIds: [
        'js-event-loop',
        'react-reconciliation',
        'web-performance-vitals',
      ],
      expectedGapConceptIds: [],
      transcript: [
        {
          role: 'assistant',
          content:
            'Walk through how the browser event loop schedules a user click handler, a resolved Promise, a setTimeout(0), and requestAnimationFrame, and how that affects INP in a React app.',
        },
        {
          role: 'user',
          content:
            'A click event dispatches as a macrotask. While the call stack executes that listener, any Promise.then or queueMicrotask callbacks go onto the microtask queue, while setTimeout(fn, 0) queues a future macrotask (often clamped to ~4ms if nested). As soon as the call stack empties, the engine drains the entire microtask queue—including newly queued microtasks—before yielding to rendering or the next macrotask. requestAnimationFrame runs just before style, layout, and paint in the rendering step, typically aligned to a 16.6ms 60Hz vsync cadence, whereas setTimeout(0) can run before or after a frame depending on timing. For INP, Google targets <=200ms from input to next paint; if a synchronous click handler or an unbounded microtask storm blocks the main thread for 300ms, the browser cannot commit layout or paint, directly spiking INP.',
        },
        {
          role: 'assistant',
          content:
            'How does React Fiber avoid locking the main thread during a large state update, and when does reconciliation still block paint?',
        },
        {
          role: 'user',
          content:
            'React maintains a current fiber tree and builds a work-in-progress tree using lane-based priorities. Urgent updates like discrete click or typing inputs run on SyncLane synchronously, whereas updates wrapped in startTransition get lower-priority transition lanes. In concurrent rendering, React yields back to the browser every ~5ms during the render phase if a higher-priority event or frame deadline arrives. However, the commit phase—mutating the DOM and running useLayoutEffect—is strictly synchronous and uninterruptible so the user never sees half-torn UI. That means if a transition still commits 5,000 DOM nodes at once, layout recalculation and paint still block INP unless you virtualize the list or chunk commits.',
        },
        {
          role: 'assistant',
          content:
            'What tradeoffs do you weigh between virtualization, React.memo, and useTransition when fixing a sluggish 3,000-row filterable table?',
        },
        {
          role: 'user',
          content:
            'useTransition keeps typing responsive on the input by decoupling the table filter work, at the cost of a brief stale table state and extra interrupted render work if the user types faster than 50ms per keystroke. React.memo prevents subtree re-renders only if prop identities are stable, which breaks easily with inline callbacks and adds shallow-compare overhead. Virtualizing the table so only ~30 visible rows mount cuts DOM node count by 100x and keeps commit + layout under ~4ms, trading off native browser find-in-page and dynamic variable row height complexity.',
        },
      ],
    },
    {
      id: 'frontend-internals-mediocre',
      topicId: 'frontend-internals',
      quality: 'mediocre',
      title:
        'Understands basic event loop order and React memoization without depth',
      rationale:
        'Mediocre response: knows Promises run before setTimeout and mentions Virtual DOM / React.memo, but is fuzzy on microtask drain semantics, Fiber yield/commit boundaries, and fails to quantify frame or INP tradeoffs.',
      expectedOverallBand: QUALITY_OVERALL_BANDS.mediocre,
      expectedStrengthConceptIds: [],
      expectedGapConceptIds: [],
      transcript: [
        {
          role: 'assistant',
          content:
            'Walk through how the browser event loop schedules a user click handler, a resolved Promise, a setTimeout(0), and requestAnimationFrame, and how that affects INP in a React app.',
        },
        {
          role: 'user',
          content:
            'In the event loop, synchronous code runs first on the call stack. Then Promises go to the microtask queue, which has higher priority than macrotasks like setTimeout(0). So the click handler runs, then the Promise callback runs, and then setTimeout runs. requestAnimationFrame runs when the browser is ready to repaint the screen. If the JavaScript takes too long, the page feels laggy and metrics like INP get worse.',
        },
        {
          role: 'assistant',
          content:
            'How does React Fiber avoid locking the main thread during a large state update, and when does reconciliation still block paint?',
        },
        {
          role: 'user',
          content:
            'React Fiber breaks rendering work into smaller units instead of doing the whole virtual DOM diff in one big recursive call. With concurrent features like useTransition, React can pause low-priority updates if the user clicks something urgent. I think reconciliation can still block if a component itself has a really slow loop or heavy calculation inside render.',
        },
        {
          role: 'assistant',
          content:
            'What tradeoffs do you weigh between virtualization, React.memo, and useTransition when fixing a sluggish 3,000-row filterable table?',
        },
        {
          role: 'user',
          content:
            'React.memo is easy to add so rows do not re-render when props do not change, though you have to be careful with callbacks. useTransition is good for keeping the search box smooth while filtering. Virtualization is more work to set up, especially with scrolling, so I would probably try React.memo and useTransition first before adding a virtualization library.',
        },
      ],
    },
    {
      id: 'frontend-internals-weak',
      topicId: 'frontend-internals',
      quality: 'weak',
      title:
        'Misunderstands JS threading, microtasks, and React reconciliation',
      rationale:
        'Weak response: claims JS executes Promises on background threads, asserts Virtual DOM is always faster than real DOM, and misses stale closure / rendering pipeline bottlenecks.',
      expectedOverallBand: QUALITY_OVERALL_BANDS.weak,
      expectedStrengthConceptIds: [],
      expectedGapConceptIds: [
        'js-event-loop',
        'react-reconciliation',
        'rendering-performance',
      ],
      transcript: [
        {
          role: 'assistant',
          content:
            'Walk through how the browser event loop schedules a user click handler, a resolved Promise, a setTimeout(0), and requestAnimationFrame, and how that affects INP in a React app.',
        },
        {
          role: 'user',
          content:
            'Promises run asynchronously on a separate JavaScript thread so they do not block the UI, while setTimeout(0) runs immediately at 0 milliseconds before everything else. requestAnimationFrame is just an older alternative to setTimeout for animations.',
        },
        {
          role: 'assistant',
          content:
            'If a resolved Promise runs an expensive calculation inside .then(), does the browser stay responsive to user clicks?',
        },
        {
          role: 'user',
          content:
            'Yes, because Promises are async, so the main thread keeps handling clicks and rendering at 60fps while the Promise finishes in the background.',
        },
        {
          role: 'assistant',
          content:
            'In React, if a 3,000-row table lags on every keystroke, how does React reconciliation help or hurt?',
        },
        {
          role: 'user',
          content:
            'React uses the Virtual DOM which is way faster than the browser DOM, so 3,000 rows is not an issue for React. If it lags, you should just wrap everything in useEffect or add more useState hooks so React caches the HTML.',
        },
      ],
    },
  ];
