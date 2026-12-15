# Issue #23 — Lesson UI + gap-to-drill link

Branch: `23-lesson-ui`  
Brief: GitHub Issue #23 · decisions: `docs/adr/0004-tutor-articulation-first.md`, `docs/adr/0002-proficiency-model.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0012-stopping-condition.md`, `DESIGN.md` §1, §3, §6

---

## Decisions taken up front

- **D-1 — One-click gap-to-drill launcher (`/lesson`) + live room (`/lesson/[id]`):**
  Report gaps and dashboard drill recommendations link directly to `/lesson?concept=<conceptId>&topic=<topicId>`. The Server Component validates query params read-only (zero LLM calls on GET/prefetch); the client launcher deduplicates concurrent `POST /api/lessons` requests in-flight (StrictMode-safe) and navigates via `router.replace('/lesson/[id]')` so Browser Back returns to the report.
- **D-2 — Instrument shell, warm coach inside the conversation (`DESIGN.md` §1):**
  Header, concept rail, inline grade readouts, and recap panel use the Graphite / Cobalt instrument register. Tutor dialogue turns use a warmer, softer surface with comfortable editorial measure (`64ch`) and peer-like speaker labels (`Tutor` / `You`), with zero celebratory copy, streaks, badges, or gamification.
- **D-3 — Honest streaming, failure recovery, and no leaked model answers:**
  `toLessonView` and `toLessonTurnView` strip `currentQuestion.modelAnswer` and internal grader prompt details, projecting `path`, `conceptIndex`, `currentPrompt`, `completionReason`, and `fellBackToExplain`. Turn submission streams `grade`, `delta`, and `done` SSE frames, keeps drafts intact on retryable failures (`502`/`503`), locks submission on `429`, and resyncs on `409`.

---

## Tasks

- [x] 1. Create feature branch `23-lesson-ui` and task log (`tasks/issue-23-lesson-ui.md`).
- [x] 2. Enrich Tutor view projections (`src/lib/tutor/view.ts`) and add Tier-1 tests (`src/lib/tutor/view.test.ts`).
- [x] 3. Build SSE streaming helper (`src/app/lesson/[id]/sse.ts`) and unit tests (`src/app/lesson/[id]/sse.test.ts`).
- [x] 4. Build Lesson room UI (`src/app/lesson/[id]/use-lesson.ts`, `components.tsx`, `lesson-room.tsx`, `live-lesson.tsx`, `page.tsx`).
- [x] 5. Build one-click Lesson launcher (`src/app/lesson/page.tsx`, `src/app/lesson/lesson-launcher.tsx`).
- [x] 6. Wire gap-to-drill links in Report (`src/app/interview/[id]/report/report-view.tsx`, `page.test.tsx`) and Dashboard (`src/lib/dashboard/service.ts`, `service.test.ts`).
- [x] 7. Add Tier-1 UI & page tests (`lesson-room.test.tsx`, `lesson/[id]/page.test.tsx`, `lesson/page.test.tsx`), run full verification (`pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm format`, `pnpm build`), and complete the `## Review` section.

---

## Review

### Changes Summary

1. **Tutor View Projections (`src/lib/tutor/view.ts`, `src/lib/tutor/view.test.ts`):**
   - Added `deriveCurrentPrompt`, `LessonPathSummary`, `LessonActivePrompt`, and additive fields (`path`, `conceptIndex`, `currentPrompt`, `completionReason`, `fellBackToExplain`) to `LessonView` and `LessonTurnView`, while preserving existing `currentConcept` shapes and stripping `modelAnswer` / internal summaries.
   - Updated `createdAt` types to `Date | string` for clean RSC and SSE JSON serialization.
2. **Lesson SSE Client (`src/app/lesson/[id]/sse.ts`, `src/app/lesson/[id]/sse.test.ts`):**
   - Built chunk-safe SSE parser (`consumeLessonSseStream`) and `submitLessonTurnStream` handling `grade`, `delta`, `done`, and `error` frames plus JSON fallback and HTTP `409`/`429`/`502`/`503` error mapping (`LessonSessionOver`, `LessonTurnFailed`).
3. **Lesson Room UI (`src/app/lesson/[id]/`):**
   - `use-lesson.ts`: client state hook managing draft preservation on retryable failures, non-retryable `429` lockout, streaming grade/delta updates, `409` server sync, and screen-reader announcements.
   - `components.tsx`: Graphite / Cobalt instrument header (`LessonHeader`), `ConceptRail`, warm-toned `ConversationThread` (`Tutor` / `You`, `InlineGradeReadout`), safe inline `**bold**` and `` `code` `` rendering (`renderInlineFormatting`) inside `TutorBubble`, `ActivePromptCard`, `LessonComposer` (`⌘ ↵` / `Ctrl+Enter`), `LessonRecapPanel` (`Known well`, `To review next`, `Drill again →`, `Start an interview`, `Return to dashboard`), `TerminalLessonBanner`, and `EndLessonDialog`.
   - `lesson-room.tsx`, `live-lesson.tsx`, `page.tsx`: RSC page loading `getLessonSession` (mapping `NOT_FOUND`/`FORBIDDEN` to `notFound()`), pure `LessonRoom`, and `LiveLesson` network/abort controller wrapper.
4. **One-Click Lesson Launcher (`src/app/lesson/page.tsx`, `src/app/lesson/lesson-launcher.tsx`):**
   - Read-only RSC validating `?concept=` via `getConcept` and `?topic=` via `TOPIC_IDS` with zero LLM calls on GET/prefetch; unknown concepts display an error banner with links to Proficiency Map and Dashboard.
   - Client `LessonLauncher` deduplicates concurrent `POST /api/lessons` requests in-flight (React StrictMode-safe) and navigates via `router.replace('/lesson/[id]')`, with retry/429 handling and a 6-topic picker when visited without query parameters.
5. **Gap-to-Drill Links (`src/app/interview/[id]/report/report-view.tsx`, `src/lib/dashboard/service.ts`):**
   - Updated report gap links (`Drill this concept →`) and dashboard Priority 4 recommendation (`Start drill`) to target `/lesson?concept=<conceptId>&topic=<topicId>`.
6. **Lesson Timeout & Hot-Path Question Generation Fix (`src/lib/model/types.ts`, `src/lib/model/index.ts`, `src/lib/model/providers/cli-utils.ts`, `src/lib/questions/generate.ts`, `src/lib/questions/service.ts`, `scripts/seed-questions.ts`, `src/lib/tutor/service.ts`, `src/app/api/lessons/route.ts`, `src/app/api/lessons/[id]/messages/route.ts`):**
   - Added per-call timeout helpers (`getModelTimeoutMs`: 90s for `*-cli` providers, 30s for direct HTTP APIs, overridable via `MODEL_TIMEOUT_MS`; `createModelTimeoutSignal`; `isTimeoutError`) and preserved `TimeoutError` in `cli-utils.ts` instead of coercing to `AbortError`.
   - Split sequential LLM calls in `createLessonSession` (`planner` + `tutor`) and `advanceLessonSession` (`grader` + `planner` + `tutor`) onto independent per-call timeouts, keeping `ACTIVE` lessons alive on retryable tutor timeouts and mapping timeouts to `HTTP 504` (`maxDuration = 120` on `POST /api/lessons`).
   - Trimmed hot-path lazy question generation in `getAvailableQuestionForConcept` to generate only 1 question of the requested `kind` (`QUIZ` or `INTERVIEW`) instead of 4, and updated `scripts/seed-questions.ts` to check counts per `kind` so concepts with authored `INTERVIEW` questions still get `QUIZ` questions seeded.

### Verification Evidence

- **`pnpm test`:** Passed **106 test files (106), 934 tests (934)** with zero model calls (including new Tier-1 suites `src/lib/tutor/view.test.ts`, `src/app/lesson/[id]/sse.test.ts`, `src/app/lesson/[id]/lesson-room.test.tsx` with inline bold/code & XSS-escape coverage, `src/app/lesson/[id]/page.test.tsx`, and `src/app/lesson/page.test.tsx`, plus timeout/single-kind tests in `src/lib/model/index.test.ts`, `src/lib/model/providers/agy-cli.test.ts`, `src/lib/questions/{generate,service}.test.ts`, `src/lib/tutor/service.test.ts`, `src/app/api/lessons/route.test.ts`, and `src/app/api/lessons/[id]/messages/route.test.ts`).
- **`pnpm lint`:** Passed with 0 errors and 0 warnings (vendor-SDK import boundary intact).
- **`npx tsc --noEmit`:** Passed with 0 errors.
- **`pnpm build`:** Next.js production build compiled cleanly, registering `/lesson` and `/lesson/[id]`.
- **Live Browser Verification — Pass 1 (`http://localhost:3001`, `agy-cli/gemini-4-carbon-low`, `EXPLAIN` mode):**
  - Verified `/lesson` topic picker, `/lesson?concept=does-not-exist`, and `/lesson?concept=cache-invalidation&topic=system-design` → `POST /api/lessons` (`201` in 36.4s) → `/lesson/[id]` redirect across dark mode, light mode, and `390×844` mobile with zero overflow or console/hydration errors.
  - Submitted an answer (`POST /api/lessons/[id]/messages` → `200` in 27.3s), verified inline `Check-in` grade readout and follow-up `Second check-in` prompt, then ended the lesson via confirmation dialog (`POST /api/lessons/[id]/end` → `200`) and visually verified `LessonRecapPanel` (`Ended early`, `To review next (1)`, `Drill again →`).
- **Live Browser Verification — Pass 2 (`http://localhost:3000`, `agy-cli/gemini-4-carbon-low`, Report → Gap-to-Drill → `ARTICULATE`-first → Natural Completion):**
  - Temporarily seeded a completed `Report` (`smoke-report-session`) and assessed `cache-invalidation` proficiency (`62`, `assessed = true`).
  - Clicked `Drill this concept →` directly from `/interview/smoke-report-session/report` → `/lesson?concept=cache-invalidation&topic=system-design` → `POST /api/lessons` (`201` in 33.3s) → redirected to `/lesson/[id]`.
  - Verified `ARTICULATE`-first UI (`Concept drill · Cache Invalidation & Freshness Policies · Articulate first`, `Articulation prompt · ~90s`, `Your explanation`) across dark mode, light mode, and `390×844` mobile with zero overflow, zero literal `**asterisks**`, and zero console/hydration errors.
  - Submitted a senior articulation (`POST /api/lessons/[id]/messages` → `200` in 31.8s), verified inline `Articulation · Solid` readout, and visually verified natural completion into `LessonRecapPanel` (`All concepts covered`, `Known well (1)`, `To review next (0)`).
  - Cleaned up all temporary smoke-test DB rows (`Session`, `Report`, `Message`, `UserQuestionExposure`, `Question`, `UserConceptProficiency`).
- **Instrument & Warmth Guard:** `expectNothingForbidden()` verified absence of celebratory copy, exclamation marks in visible text, badges, streaks, XP, or progressbars across all `LessonRoom` states.
