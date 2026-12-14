# Issue #19 — Real interview outcome capture

Branch: `19-real-interview-outcomes`  
Brief: GitHub Issue #19 · decisions: `docs/adr/0006-readiness-verdict.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0013-design-first-open-design.md`  
Design Pass: `DESIGN.md` §1, §3, §7 · Tokens: Graphite / Cobalt (`src/app/globals.css`, `tasks/issue-2-design-system.md`)

---

## 0. Context & Architectural Principles

- **Only external ground truth in Loop (Issue #19, [[adr-0006]]):** Proficiency scores and Readiness Verdicts are model-derived proxies. Recording actual interview results against Loop's standing verdict turns the verdict from an unverified opinion into a falsifiable claim with a measurable hit rate.
- **Immutable standing verdict snapshot at record time:** When the user records an interview outcome, the server reads Loop's current standing verdict for each covered topic and freezes both per-topic snapshots (`topicVerdicts`) and the combined `standingVerdict` (`PASS` iff every covered topic passed; otherwise `NOT_READY`). Subsequent mock sessions or proficiency changes never rewrite historical predictions.
- **Honest small-sample discipline:** Real interview data accumulates slowly (`n = 0`, `n = 1`, `2 <= n < 5`, `n >= 5`). Every accuracy figure displays sample size `n` alongside it, and `n = 1` never presents `100%` or `0%` as a hit rate.
- **Asymmetric error framing ([[adr-0006]]):** False passes (Loop predicted `PASS`, actual did not pass) are explicitly tracked alongside conservative misses (false not-ready).

---

## 1. Decisions Taken Up Front

- **D-1 — Prisma `RealInterviewOutcome` Model (`prisma/schema.prisma`):**
  - Stores `topicIds String[]`, `date DateTime`, `passed Boolean`, `standingVerdict VerdictStatus`, `topicVerdicts Json`, `notes String?`, scoped by `userId`.
- **D-2 — Pure Accuracy & Schema Validation (`src/lib/outcomes/`):**
  - `recordOutcomeInputSchema` validates `topicIds` (non-empty, deduplicated `TOPIC_IDS`), strict calendar `date` (not >24h in future), `passed`, and optional `notes`, stripping any client-supplied verdict fields.
  - Pure `calculatePredictionAccuracy` computes `sampleState` (`empty`, `single`, `small_sample`, `calibrated`), raw counts, `falsePasses`, `falseNotReadies`, chronological `timeline` (`cumulativeAccuracyPercent: null` for `n < 2`), and `byTopic` breakdown.
- **D-3 — Verdict Service Integration (`src/lib/verdict/service.ts`):**
  - `getTopicVerdict` and `getUserVerdicts` load stored `RealInterviewOutcome` records (in a single query when listing user verdicts) and project each topic's frozen snapshot verdict into `calculateTopicVerdict`.
- **D-4 — Dedicated `/outcomes` Surface & Navigation:**
  - `/outcomes` houses the outcome submission form (with live standing-verdict preview), prediction accuracy telemetry, epistemic caveat, dark-ground `AccuracyTimelineChart`, per-topic breakdown, and recorded outcomes log.
  - Linked from `/verdict` (header, calibration cell, and per-card `"Record real outcome"` link with `?topic=<id>`) and `/` secondary routes nav.

---

## 2. Tasks

- [x] 1. Update `prisma/schema.prisma` with `VerdictStatus` and `RealInterviewOutcome` and run migration `add_real_interview_outcome`.
- [x] 2. Implement `src/lib/outcomes/` (`types.ts`, `schema.ts`, `accuracy.ts`, `service.ts`, `index.ts`) and Tier-1 tests (`schema.test.ts`, `accuracy.test.ts`, `service.test.ts`).
- [x] 3. Wire stored `RealInterviewOutcome` records into `src/lib/verdict/service.ts` and update `src/lib/verdict/service.test.ts`.
- [x] 4. Implement `GET` & `POST /api/outcomes` (`src/app/api/outcomes/route.ts`, `route.test.ts`).
- [x] 5. Implement `AccuracyTimelineChart` (`src/components/ui/accuracy-timeline-chart.tsx`) and `/outcomes` route (`src/app/outcomes/page.tsx`, `outcomes-view.tsx`, tests).
- [x] 6. Update `/verdict` (`page.tsx`, `verdict-view.tsx`, `verdict-card.tsx`) and `/` (`dashboard.tsx`) navigation and tests.
- [x] 7. Run `pnpm format`, `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`, and complete `## Review`.

---

## 3. Out of Scope

- Automatic detection of interviews from a calendar or email.
- Analytics beyond the simple prediction accuracy timeline and per-topic breakdown.
- Editing or deleting historical predictions to alter the standing verdict.

---

## 4. Review

### Architectural Decisions & Implementation Details

1. **Database Schema & Migration (`prisma/schema.prisma`, `prisma/migrations/20261213221614_add_real_interview_outcome`):**
   - Added `enum VerdictStatus` (`PASS`, `NOT_READY`) and `model RealInterviewOutcome` storing `topicIds`, `date`, `passed`, `standingVerdict`, `topicVerdicts` (JSON snapshot), and optional `notes` scoped by `userId`.

2. **Immutable Standing Verdict Capture & Accuracy Engine (`src/lib/outcomes/`):**
   - `recordOutcomeInputSchema` validates `topicIds` (non-empty deduplicated `TOPIC_IDS`), strict calendar `date` (rejecting impossible dates and dates > 24h in the future), `passed`, and optional `notes`, while stripping any client-supplied verdict fields.
   - `recordRealInterviewOutcome` captures `getTopicVerdict(userId, topicId, db)` per covered topic at write time, locks `topicVerdicts` as a JSON map, and sets combined `standingVerdict` to `PASS` iff every covered topic passed (erring toward `NOT_READY` per `ADR-0006`).
   - `listRealInterviewOutcomes` and `getPredictionAccuracyData` read only persisted snapshot columns and never recompute verdicts.
   - Pure `calculatePredictionAccuracy` computes `sampleState` (`empty`, `single`, `small_sample`, `calibrated`), `falsePasses` vs `falseNotReadies`, chronological `timeline`, and per-topic `byTopic` breakdown, keeping `hitRatePercent` and `cumulativeAccuracyPercent` strictly `null` when `sampleSize < 2`.

3. **Verdict Service Integration (`src/lib/verdict/service.ts`):**
   - `getTopicVerdict` and `getUserVerdicts` load stored `RealInterviewOutcome` rows (single `findMany` query across all topics in `getUserVerdicts`), projecting each topic's frozen `topicVerdicts[topicId].status` into `calculateTopicVerdict`.

4. **API & Surface UI (`src/app/api/outcomes/route.ts`, `src/app/outcomes/`, `src/components/ui/accuracy-timeline-chart.tsx`, `/verdict`, `/`):**
   - `GET` and `POST /api/outcomes` handle auth (`401`), Zod validation (`400`), server-side verdict locking (`201`), and masked `500` errors.
   - `/outcomes` renders the 4-cell accuracy telemetry strip, epistemic caveat strip, record outcome form with live standing-verdict preview, dark-ground `AccuracyTimelineChart` (dashed until `n >= 5`, no percentage rendered at `n = 1`), per-topic breakdown table, and chronological outcomes log.
   - `/verdict` links to `/outcomes` from the header, calibration cell, and per-card `"Record real outcome"` links (`?topic=<id>`), using distinct `recordedOutcomeCount` in the summary. `/` adds `"Real interview outcomes"` to the secondary nav.

### Verification Evidence

- **`pnpm test`**: 77 test files passed, 744 tests passed (`outcomes/schema.test.ts`, `outcomes/accuracy.test.ts`, `outcomes/service.test.ts`, `api/outcomes/route.test.ts`, `accuracy-timeline-chart.test.tsx`, `outcomes/outcomes-view.test.tsx`, `outcomes/page.test.tsx`, plus updated `verdict/service.test.ts`, `verdict/page.test.tsx`, `verdict/verdict-view.test.tsx`, and `page.test.tsx`).
- **`pnpm lint`**: exited 0 with 0 errors and 0 warnings.
- **`npx tsc --noEmit`**: exited 0.
- **`pnpm build`**: Next.js 16.3.4 production build succeeded, generating dynamic routes `/outcomes` and `/api/outcomes`.
- **Limitations / Follow-ups**: Live browser visual inspection of `/outcomes` in dark/light themes was not executed in this turn.
