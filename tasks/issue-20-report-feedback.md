# Issue #20 — Report feedback capture

Branch: `20-report-feedback`  
Brief: GitHub Issue #20 · decisions: `docs/adr/0003-evaluator-trust.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0013-design-first-open-design.md`  
Design Pass: `DESIGN.md` §1, §2, §3, §6 · Tokens: Graphite / Cobalt (`src/app/globals.css`, `tasks/issue-2-design-system.md`)

---

## 0. Context & Architectural Principles

- **Second source of evaluator ground truth (Issue #20, [[adr-0003]]):** Real interview outcomes (#19) are sparse and slow. Capturing report-level agreement/disagreement (`feedbackVerdict`) plus an optional note (`feedbackNote`) on every report builds a queryable eval set pairing transcripts, evaluator judgements, and expert verdicts for rubric tuning.
- **No schema migration needed:** `prisma/schema.prisma` already defines `feedbackVerdict Boolean?` and `feedbackNote String?` on `model Report`.
- **Low-friction, single-click capture:** Thumbs up / thumbs down saves immediately on click; the optional note field expands inline only after a verdict is chosen, keeping the report reading surface uncluttered.
- **Queryable as a set:** Feedback is queryable via `GET /api/reports/feedback` and `/feedback` (filtering by disagreed/agreed/rated/unrated, topic, notes-only, plus JSON export with transcripts).

---

## 1. Decisions Taken Up Front

- **D-1 — Domain Service & Validation (`src/lib/report/`):**
  - `reportFeedbackInputSchema` validates `{ verdict: boolean | null, note?: string | null }` (max 2000 chars, rejects non-empty note when `verdict` is `null`, omits `note` when undefined so verdict-only toggles preserve existing notes).
  - `saveReportFeedback` persists verdict/note with strict session ownership verification and clears `feedbackNote` when `verdict` is `null`.
  - `queryReportFeedback` filters user reports by verdict (`all`, `rated`, `agree`, `disagree`, `unrated`), `topicId`, `hasNote`, optional `includeTranscript`, and `limit`, computing `summary` counts across the topic-scoped set before verdict filtering.
- **D-2 — API Endpoints:**
  - `PATCH /api/sessions/[id]/report/feedback` for saving or clearing report feedback.
  - `GET /api/reports/feedback` for querying the feedback set and exporting transcripts as JSON.
- **D-3 — Inline Report Control (`src/app/interview/[id]/report/`):**
  - `ReportFeedback` sits between Gaps/Strengths and the Verbatim Transcript in `ReportView`, persisting Agree/Disagree in 1 click with optimistic rollback on error and an inline optional note form.
- **D-4 — Queryable Feedback Surface (`/feedback`):**
  - Dedicated `/feedback` page with 4-cell telemetry strip (respecting small-sample discipline for `n < 2`), verdict filter tabs, topic selector, notes-only toggle, transcript JSON export link, and links to individual reports. Linked from `/` and `/history`.

---

## 2. Tasks

- [x] 1. Create feature branch `20-report-feedback` and `tasks/issue-20-report-feedback.md`.
- [x] 2. Update `src/lib/report/types.ts`, refactor shared parsing helpers in `src/lib/report/service.ts`, add `feedback-schema.ts`, `feedback.ts`, and `index.ts`, and write Tier-1 unit tests.
- [x] 3. Implement `PATCH /api/sessions/[id]/report/feedback` and `GET /api/reports/feedback` with Tier-1 route tests.
- [x] 4. Implement `ReportFeedback` inline control on `/interview/[id]/report`, integrate into `ReportView`, and write/update Tier-1 tests.
- [x] 5. Implement `/feedback` page and `FeedbackView`, wire links from `/` and `/history`, and write/update Tier-1 tests.
- [x] 6. Run `pnpm format`, `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`, and complete `## Review`.

---

## 3. Out of Scope

- Per-dimension or per-gap feedback.
- Automatic retraining or prompt adjustment from feedback.

---

## 4. Review

### Architectural Decisions & Implementation Details

1. **Report Feedback Domain Service & Validation (`src/lib/report/`):**
   - Extended `ReportViewData` in `src/lib/report/types.ts` with `feedbackVerdict` and `feedbackNote` and added `ReportFeedbackFilterVerdict`, `ReportFeedbackUpdateResult`, `ReportFeedbackRecord`, `ReportFeedbackSummary`, `ReportFeedbackSet`, and `ReportFeedbackQueryOptions`.
   - Extracted shared report-parsing helpers (`formatReportDate`, `resolveReportSessionMeta`, `parseDimensionScores`, `parseReportGaps`, `parseReportStrengths`) in `src/lib/report/service.ts` so `getReportViewData` and `queryReportFeedback` share one interpretation of session metadata and report payloads.
   - Created `src/lib/report/feedback-schema.ts` with `reportFeedbackInputSchema` (allowing `true` / `false` / `null` verdict, trimming optional notes up to 2000 chars, rejecting non-empty notes when `verdict === null`, and preserving omitted `note` as `undefined` for verdict-only updates) and `parseFeedbackSearchParams`.
   - Created `src/lib/report/feedback.ts` with `summarizeReportFeedback` (keeping `disagreementRatePercent: null` when `ratedCount < 2`), `saveReportFeedback` (session ownership checks via `ReportFeedbackError`, preserving existing note when `note` is omitted, clearing note when `verdict` is `null`), and `queryReportFeedback` (filtering by verdict, topic, `hasNote`, optional `includeTranscript`, and `limit`, computing summary counts on the topic-scoped set prior to verdict filtering).

2. **API Routes (`src/app/api/sessions/[id]/report/feedback/route.ts`, `src/app/api/reports/feedback/route.ts`):**
   - `PATCH /api/sessions/[id]/report/feedback` handles auth (`401`), JSON parsing/Zod validation (`400`), ownership & existence mapping (`403`/`404`), persistence (`200`), and masked `500` errors.
   - `GET /api/reports/feedback` handles auth (`401`), query parameter validation (`400`), set querying (`200`), and masked `500` errors.

3. **Inline Report Feedback Control (`src/app/interview/[id]/report/report-feedback.tsx`, `report-view.tsx`):**
   - Added `ReportFeedback` between Gaps/Strengths and the Verbatim Transcript on `/interview/[id]/report`.
   - Persists `Agree` (`true`) and `Disagree` (`false`) in one click with a monotonic request counter (`requestSeqRef`) and rollback on failure; expands the optional note field inline only after a verdict is set, supports `Ctrl+Enter` / `Cmd+Enter`, guards against accidental note loss on active-thumb clicks, and links directly to `/feedback`.

4. **Queryable Feedback Set Surface (`/feedback`, `src/app/dashboard.tsx`, `src/app/history/interview-history.tsx`):**
   - Added `/feedback` (`page.tsx`, `feedback-view.tsx`) with a 4-cell telemetry strip, verdict filter tabs (`All rated`, `Disagreed`, `Agreed`, `Unrated`, `All`), topic selector, `Notes only` toggle, JSON export link (`includeTranscript=true`), and direct links back to `/interview/[id]/report`.
   - Linked `/feedback` from `/` secondary navigation and `/history` header actions.

### Verification Evidence

- **`pnpm test`**: 84 test files passed, 791 tests passed (`src/lib/report/service.test.ts`, `src/lib/report/feedback-schema.test.ts`, `src/lib/report/feedback.test.ts`, `src/app/api/sessions/[id]/report/feedback/route.test.ts`, `src/app/api/reports/feedback/route.test.ts`, `src/app/interview/[id]/report/report-feedback.test.tsx`, `src/app/interview/[id]/report/page.test.tsx`, `src/app/feedback/feedback-view.test.tsx`, `src/app/feedback/page.test.tsx`, `src/app/page.test.tsx`, and `src/app/history/page.test.tsx`).
- **`pnpm lint`**: exited 0 with 0 errors and 0 warnings.
- **`npx tsc --noEmit`**: exited 0.
- **`pnpm build`**: Next.js 16.3.4 production build succeeded, registering `/feedback`, `/api/reports/feedback`, and `/api/sessions/[id]/report/feedback`.
- **Live Browser & Postgres Verification (`http://localhost:3000`, `pnpm dev`)**:
  - Seeded two temporary completed sessions/reports (`verify-issue20-sess-1`, `verify-issue20-sess-2`) in local Postgres and verified across `/`, `/interview/[id]/report`, `/feedback`, and `/history` in both dark and light themes with 0 failed network requests (`>= 400`) and 0 runtime/hydration errors.
  - Confirmed 1-click `Disagree` persistence, inline note saving (`"I quantified QPS and storage sizing in my second answer."`), reload persistence on `/interview/verify-issue20-sess-1/report`, `/feedback` 4-cell telemetry (`2 / 2` rated, `1` disagreed, `50% of rated`), `Disagreed` filter query + JSON export link (`verdict=disagree&includeTranscript=true`), and `"Evaluator feedback"` nav links on `/` and `/history`.
  - Confirmed the mutated row directly in Postgres (`feedbackVerdict = f`, saved `feedbackNote`), then deleted both temporary sessions (verified `0` remaining temporary reports/sessions) and stopped the dev server.
