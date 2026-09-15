# Issue #11 — Next-action dashboard, proficiency map, interview history

Branch: `11-next-dashboard`  
Brief: GitHub Issue #11 · decisions: `docs/adr/0001-hybrid-curriculum.md`, `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0006-readiness-verdict.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0012-stopping-condition.md`, `docs/adr/0013-design-first-open-design.md`  
Design Pass: `DESIGN-PROMPT.md` Pass 4 · Export: `designs/next-dashboard.html`

---

## Decisions taken up front

Settled with the user before implementation. Do not re-open these during implementation.

- **D-1 — Dedicated App Router routes (confirmed):**
  - `/` → Next-Action Dashboard (landing surface answering *what should I do right now?*).
  - `/start-interview` → Interview setup doorway (`StartInterview`), which automatically handles baseline onboarding if `hasBaseline: false`.
  - `/proficiency` → Full proficiency map page (with `← Dashboard` back navigation).
  - `/history` → Interview history page (with `← Dashboard` back navigation).
- **D-2 — Topic scope behavior (confirmed):**
  - On Day One (before baseline is completed or when `user.activeTopics` is empty), all 6 curriculum topics display under "Not yet measured".
  - Once baseline is completed and `user.activeTopics` are selected, "Topic readings" and "Trend sparklines" are scoped to `user.activeTopics`.
- **D-3 — Recommendation prioritization hierarchy (confirmed):**
  Single primary action derived deterministically in strict priority:
  1. **Baseline incomplete (`!hasBaseline`)**: *"Establish your interview baseline"* → "Start interview" (`/start-interview`).
  2. **Report pending**: Show status banner; if due reviews exist, *"Clear N due reviews"* → "Review due concepts" (`/proficiency`).
  3. **Regression detected** (active topic trend delta < -0.4): *"Review <Topic> <Concept>"* → "Open review context" (`/proficiency`).
  4. **Due reviews in queue** (assessed concepts with score < 70.0): *"Drill <Concept>"* → "Open drill context" (`/proficiency`).
  5. **Unmeasured active topic exists**: *"Measure <Topic>"* → "Start interview" (`/start-interview?topic=<id>`).
  6. **Routine default**: *"Start interview"* → "Start interview" (`/start-interview`).
- **D-4 — Phase 1 review queue definition (confirmed):**
  Assessed concepts with score < 70.0 qualify as due for review. The card displays the count and lists up to 3 lowest-scoring concept titles. If all assessed concepts are $\ge 70.0$ (or 0 concepts assessed), count is 0 (*"No concepts are due for review."*).
- **D-5 — Session score calculation (confirmed):**
  Overall session score is computed as the arithmetic mean of the 4 evaluator dimensions: `(correctness + depth + tradeoffs + communication) / 4`, formatted to 1 decimal place (e.g. `6.4`).
- **D-6 — Evidence grid layout (confirmed):**
  The 2-column evidence grid renders trend cards for all active topics that have measured sessions, plus the Review Queue card, wrapping cleanly in 2 columns on desktop and 1 column on mobile.
- **D-7 — Honest trend sparkline with regression ([[adr-0002]], [[adr-0003]], Pass 4 §4, confirmed):**
  - Plotted per active topic from completed interview reports in chronological order.
  - Excludes practice (`practice: true`) and partial (`partial: true`) sessions, with visible counter (`N measured sessions · M practice/partial, not counted`).
  - Pre-data state for 0 sessions: *"Trend appears after two measured sessions"*.
  - Single-point state for 1 session: dot indicator with score and explanation.
  - Sparklines for 2+ sessions: SVG sparkline with gridline, solid series for upward/flat (`.series`) with circle endpoint, and dashed series for downward (`.series.regress`) with square endpoint.
  - Variance tolerance: Movement within ±0.4 is labelled *"Within evaluator variance"* per ADR-0003; larger movement is labelled *"Across N sessions"*.
  - Accessible `role="img"` and complete `aria-label` on every trend chart.
- **D-8 — History row navigation (confirmed):**
  Each row in `/history` links to `/interview/[id]` so the completed session room and transcript can be reviewed.
- **D-9 — No manufactured urgency, gamification, or celebratory copy (`DESIGN.md` §1, confirmed):**
  Strictly zero streaks, XP, badges, confetti, progress rings, or congratulatory remarks.
- **D-10 — Dark-first with light theme toggle (`DESIGN.md` §3, confirmed):**
  Header includes theme toggle button switching `data-theme` between `dark` and `light`. Charts use graphite tokens authored for dark ground.

---

## Tasks

- [x] 1. Move Doorway to `/start-interview` & Update Route Tests:
      - Create `src/app/start-interview/page.tsx` hosting `StartInterview`.
      - Move/update `src/app/start-interview/page.test.tsx` verifying doorway loading and props.
      - Update finished interview leave route in `src/app/interview/[id]/live-room.tsx` (returns to `/` dashboard). _(S)_
- [x] 2. Dashboard Service & Data Aggregation (`src/lib/dashboard/service.ts`, `types.ts`):
      - Define TypeScript interfaces for dashboard data: `TopicReadinessItem`, `RecommendationItem`, `TrendSeriesItem`, `ReviewQueueItem`, `ProficiencyMapData`, `HistorySessionItem`.
      - Implement pure helper functions:
        - `calculateSessionScore(report)`: arithmetic mean of dimensions.
        - `computeTrendSeries(sessions)`: calculates points, delta, evaluator variance ($|delta| \le 0.4$), regression detection, and exclusion counts.
        - `deriveRecommendation(params)`: pure rule engine matching settled priority hierarchy.
      - Implement database query functions:
        - `getDashboardData(userId: string)`: aggregates topic readiness, recommendation, trends, and review queue.
        - `getProficiencyMapData(userId: string)`: groups 61 concepts by the 6 curriculum topics with scores and progress track values.
        - `getInterviewHistoryData(userId: string)`: queries sessions with reports and messages, deriving classes (`normal`, `practice`, `partial`), durations, and scores.
      - Tier-1 unit tests in `src/lib/dashboard/service.test.ts`. _(L)_
- [x] 3. Shared UI Primitives (`src/components/ui/`):
      - Update `src/components/ui/practice-marker.tsx` or introduce `SessionMarker` supporting `normal`, `practice`, `partial` session classes.
      - Add `StatusBanner` component for pending report state with `··` mark.
      - Add theme toggle component / hook managing `data-theme` attribute and localStorage.
      - Add SVG `TrendSparkline` component rendering accessible SVG charts with gridline, solid/dashed lines, circle/square points, and descriptive `aria-label`.
      - Tier-1 tests for `SessionMarker`, `StatusBanner`, and `TrendSparkline`. _(M)_
- [x] 4. Dashboard Surface Component & Landing Page (`src/app/page.tsx`, `src/app/dashboard.tsx`):
      - Implement `src/app/dashboard.tsx`:
        - Header with wordmark "Loop" and Theme toggle.
        - Surface header: Eyebrow "Today", H1 "What to do now", lede.
        - Status banner if report is pending.
        - Error banner if data unavailable, with retry.
        - `TopicIndex` section: measured topics list (`X.Y / 10`) and unmeasured topics list (`.unknown-mark`).
        - `Recommendation` section: title, description, and primary action button (e.g. "Start interview" -> `/start-interview`).
        - `EvidenceGrid` section:
          - Trend card(s): 0 sessions pre-data, 1 session single point, or 2+ sessions SVG sparkline + delta + counted exclusions.
          - Review queue card: big number, concept list, dimension note.
        - Secondary routes navigation: links to `/proficiency` ("View proficiency map") and `/history` ("View interview history").
      - Wire `src/app/page.tsx` as server component fetching `getDashboardData` and rendering `Dashboard`.
      - Tier-1 tests in `src/app/page.test.tsx` covering all states: day-one, early, established, regression, pending, and error. _(L)_
- [x] 5. Proficiency Map Page (`src/app/proficiency/page.tsx`, `src/app/proficiency/proficiency-map.tsx`):
      - Surface header: Eyebrow "Proficiency map", H1 `${measured} of 61 concepts measured`, lede, back link `← Dashboard`.
      - Topic groups: header with topic title and `${measured} / ${total} measured`.
      - Concept rows:
        - Measured: concept name, progress track with `--value: X%`, score output `X.Y`.
        - Unmeasured: concept name, `.unmeasured-track`, `—` output with `aria-label="Not yet measured"`.
      - Respect reduced motion and dark/light tokens.
      - Tier-1 tests in `src/app/proficiency/page.test.tsx`. _(M)_
- [x] 6. Interview History Page (`src/app/history/page.tsx`, `src/app/history/interview-history.tsx`):
      - Surface header: Eyebrow "Interview history", H1 "Measured and excluded sessions", lede, back link `← Dashboard`.
      - Empty state if 0 sessions: "The list is empty. Complete or end an interview and its recorded class will appear here." with "Start interview" button.
      - History list:
        - Rows with topic title, prompt summary, relative time & duration, class marker (`normal`/`practice`/`partial`), score (`X.Y` or `"Excluded"`), and row arrow `›` linking to `/interview/[id]`.
        - Footnote on the 4 evaluator dimensions.
      - Tier-1 tests in `src/app/history/page.test.tsx`. _(M)_
- [x] 7. Verification & Review:
      - Run `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.
      - Browser verification: check all states (Day one, early, established, regression, map, history) in desktop and mobile viewports, both dark and light themes.
      - Fill out `## Review` section with changes summary and verification evidence. _(S)_

---

## Out of scope

- Full readiness verdict calculation and display (owned by Issue #18).
- SM-2 spaced repetition scheduler (deferred to Phase 2 per [[adr-0002]]).
- Detailed per-report feedback viewer screen (separate issue).
- In-depth drill practice mode engine (separate tutor/drill issue).
- Voice interview sessions or resumable voice session marker ([[adr-0010]]).

---

## Review

### Changes Summary
1. **Doorway Relocation (`/start-interview`)**:
   - Relocated interview setup from `/` to `/start-interview` (`src/app/start-interview/page.tsx`).
   - Added support for `searchParams.topic` via `initialTopic` prop on `StartInterview`.
   - Verified that finishing or leaving an interview redirects to the dashboard root `/`.
2. **Dashboard Domain & Aggregation Service (`src/lib/dashboard/`)**:
   - Created `service.ts`, `types.ts`, and `index.ts`.
   - Implemented pure arithmetic scoring (`calculateSessionScore`), SVG sparkline computation with evaluator variance bounds ($|\Delta| \le 0.4$), regression detection, and exclusion counting (`computeTrendSeries`).
   - Implemented pure priority rule engine (`deriveRecommendation`) strictly matching the 6-stage hierarchy: Baseline incomplete $\rightarrow$ Report pending $\rightarrow$ Regression detected $\rightarrow$ Due reviews $\rightarrow$ Unmeasured active topic $\rightarrow$ Routine start.
   - Built aggregation functions `getDashboardData`, `getProficiencyMapData`, and `getInterviewHistoryData` using Prisma queries.
3. **Shared UI Primitives (`src/components/ui/`)**:
   - `SessionMarker`: Supports `normal` (filled square), `practice` (hatched circle), and `partial` (dashed square) classes.
   - `StatusBanner`: Rendered for pending background evaluation with the `··` mark.
   - `ThemeToggle`: Implemented with `useSyncExternalStore` observing `document.documentElement.dataset.theme` and `localStorage`, zero cascading render warnings.
   - `TrendSparkline`: Accessible SVG component with coordinate scaling, 0/5/10 axis lines, solid/dashed trend lines, and ARIA labels.
   - CSS tokens added in `src/app/globals.css` for `.unknown-mark`, `.track`, and `.unmeasured-track`.
4. **App Router Surfaces**:
   - Landing Dashboard (`/`, `src/app/dashboard.tsx` & `src/app/page.tsx`): Topic index with measured readings (`X.Y / 10`) and unmeasured marks, primary recommendation CTA, 2-column evidence grid (trends + review queue), and secondary route navigation.
   - Proficiency Map (`/proficiency`, `src/app/proficiency/page.tsx` & `proficiency-map.tsx`): Groups 61 concepts by curriculum topics, rendering progress tracks for assessed concepts and explicit unknown markers for unassessed ones.
   - Interview History (`/history`, `src/app/history/page.tsx` & `interview-history.tsx`): Displays unified session list with class markers, scores / "Excluded" tags, durations, and deep links to `/interview/[id]`, plus empty state.

### Verification Evidence
- `pnpm lint`: Passed cleanly (0 errors, 0 warnings).
- `npx tsc --noEmit`: Passed with 0 type errors.
- `pnpm test`: 45 test files, 466 tests passed (all Tier-1 unit and integration tests passing).
- `pnpm build`: Production build succeeded via Next.js 16 (webpack), generating static and dynamic routes (`/`, `/history`, `/proficiency`, `/start-interview`, `/interview/[id]`).

### Maintainer Review Findings Resolved
1. **Trend delta badge direction**: Added explicit `direction: 'up' | 'down' | 'flat'` to `TrendSeriesItem` and `computeTrendSeries`. Non-regression downward movements (e.g. $|\Delta| \le 0.4$) now render `↓` with negative delta styling instead of pointing up.
2. **Abandoned session invariant alignment**: Updated state parsing to check `completionReason === 'MANUAL_END'` and `status === 'FAILED'`, aligning with the state machine contract rather than phantom `exitReason === 'ABANDONED'`.
3. **Partial session counting**: Added `status: { in: ['COMPLETED', 'FAILED'] }` to `getDashboardData` session queries so abandoned/failed sessions are captured in `partialCount`.
4. **Baseline session topic mapping**: Distributed baseline sessions across active topics so initial baseline reports provide trend evidence for active topics.
5. **Interview history query bounding & partial scoring**: Added `take: limit` (default 50) and `status: true` to `getInterviewHistoryData` query, properly marking aborted sessions as `partial` with score `Excluded`.
6. **Doorway keying on topic switch**: Added `key={initialTopic ?? 'default'}` to `StartInterview` in `src/app/start-interview/page.tsx` so navigating between topic links resets local form state.
7. **Error retry hard document request**: Rendered native document reload on error retry with eslint waiver, and enforced dark-theme SSR initialization with `data-theme="dark"` and inline localStorage sync in `src/app/layout.tsx`.

### Discovered Constraints & Limitations
- Pending evaluation state disables trend line mutations until the background report job completes, keeping previous readings stable.
- Practice and partial sessions record in history with "Excluded" indicators and do not contribute to trend deltas, strictly preserving readiness score integrity per ADR-0002.

