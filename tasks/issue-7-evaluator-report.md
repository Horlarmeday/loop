# Issue #7 — Evaluator + report job: one pass per session, concept-bound output

Branch: `7-evaluator-report-job`  
Brief: GitHub Issue #7 · decisions: `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0011-two-tier-testing.md`

## Decisions taken up front

- **One pass per session ([[adr-0003]], [[adr-0008]]):** Evaluator runs strictly once per completed session over the full transcript, never per turn or message.
- **Dynamic `z.enum` over session-scoped concepts:** `conceptId` is constrained by a dynamic `z.enum` built from the concepts belonging to the session's topic (`getConceptsByTopic(topic)`). A hallucinated concept id cannot pass strict schema validation.
- **Defensive drop-and-log:** Any gap or strength that still fails to match a real concept after the retry attempt is dropped from the report and logged with a structured warning, ensuring valid dimensions, model answer, and valid concept findings persist without corrupting the database.
- **Bidirectional concept mapping ([[adr-0002]]):** Both `strengths` and `gaps` carry validated `conceptId` references, enabling positive performance to raise proficiency in future slices.
- **One-retry policy:** Invalid JSON or schema violations trigger exactly one retry with the specific validation error injected into the evaluator prompt. A second failure marks `ReportJob.status = FAILED`, retains error context, and leaves the session transcript intact.
- **Postgres job row with zero external queue ([[adr-0008]]):** `ReportJob` is written `PENDING` when the session completes. The request that ends the interview triggers async processing post-response via Next.js `after()`. A Vercel Cron sweep (`/api/cron/report-jobs`) recovers orphaned, timed-out, or pending rows.
- **Cache-stable prompt prefix ([[adr-0007]]):** Evaluator system prompt, anchored rubrics (1-10 on correctness, depth, tradeoffs, communication), and in-scope concept definitions are assembled first as cache-stable content; volatile interview transcript is appended last.
- **Provider routing & model adapter ([[adr-0007]]):** Evaluator routes to `anthropic`/`claude-opus-5`. We build `createAnthropicModel` in `src/lib/model/providers/anthropic.ts` adhering to `LanguageModel` interface, with fallback configuration support for `gemini` if `ANTHROPIC_API_KEY` is not present in development.
- **Whole-session and per-report spend accounting:** The evaluator pass increments the parent `Session.tokensIn`, `Session.tokensOut`, and `Session.costUsd` to preserve accurate whole-session tracking, and also records `tokensIn`, `tokensOut`, and `costUsd` directly on `Report` for independent evaluation observability.
- **Ground-truth capture in schema ([[adr-0003]]):** `Report` schema includes `feedbackVerdict Boolean?` and `feedbackNote String?` so user ratings (thumbs up/down) can be recorded against reports.

## Tasks

- [x] 1. Database schema & migration (`prisma/schema.prisma`):
      Add `ReportJobStatus` enum (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`).
      Add `ReportJob` model (`id`, `sessionId` @unique, `status`, `attempts`, `lastError`, `lockedAt`, timestamps).
      Add `Report` model (`id`, `sessionId` @unique, `userId`, `overall`, `dimensions` Json, `strengths` Json, `gaps` Json, `modelAnswer`, `partial`, `feedbackVerdict`, `feedbackNote`, timestamps).
      Add relations to `Session` and `User`.
      AC: `pnpm db:migrate` applies migration cleanly.
- [x] 2. Dynamic concept schema & validator (`src/lib/evaluator/schema.ts`, `types.ts`):
      Implement `createReportSchema(conceptIds)` generating dynamic `z.enum(conceptIds)` for strengths and gaps.
      Implement `sanitizeReport(rawReport, conceptIds)` that drops hallucinated concept IDs, logs warnings, and enforces max 5 strengths.
      AC: Invalid concept IDs fail strict schema validation and are dropped & logged during sanitization.
- [x] 3. Tier-1 unit tests for evaluator schema (`src/lib/evaluator/schema.test.ts`):
      Verify dynamic `z.enum` validates in-scope concept IDs.
      Verify a fabricated / hallucinated concept ID fails strict parse.
      Verify `sanitizeReport` drops and logs hallucinated concept IDs while preserving valid concepts.
      Verify dimension range (1-10) and overall score constraints.
- [x] 4. Evaluator prompt assembly with cache-stable prefix (`src/lib/evaluator/prompt.ts`):
      Author anchored scoring rubrics (correctness, depth, tradeoffs, communication 1-10).
      Format in-scope curriculum concepts (id, title, summary).
      Assemble cache-stable prefix first (instructions + rubrics + concept catalog), transcript last.
- [x] 5. Tier-1 unit tests for prompt assembly (`src/lib/evaluator/prompt.test.ts`):
      Assert cache-stable prefix is byte-for-byte identical across sessions with different transcripts for the same topic.
      Verify rubrics and format instructions include all required fields.
- [x] 6. Anthropic provider adapter (`src/lib/model/providers/anthropic.ts`):
      Add `@anthropic-ai/sdk` dependency.
      Implement `createAnthropicModel` matching `LanguageModel` (`generate`, `stream`).
      Support system prompt, temperature, abort signals, token usage mapping, and error translation (`ModelUnavailableError`, `ModelResponseError`).
      Register in `src/lib/model/providers/index.ts`.
- [x] 7. Tier-1 tests for Anthropic provider adapter (`src/lib/model/providers/anthropic.test.ts`):
      Mock `@anthropic-ai/sdk` and verify message formatting, token usage extraction, timeout/abort handling, and error mapping.
- [x] 8. Core evaluator service & retry loop (`src/lib/evaluator/evaluator.ts`):
      Implement `evaluateSession(opts)`:
      - Loads session messages and in-scope concepts for topic.
      - Assembles prompt and invokes model.
      - Implements 1-retry with validation error feedback on parse/schema failure.
      - Drops and logs any remaining hallucinated concept IDs.
      - Persists `Report` and updates `Session` tokens/cost.
- [x] 9. Tier-1 evaluator service tests (`src/lib/evaluator/evaluator.test.ts`):
      Deterministic tests with mocked `LanguageModel`:
      - Successful first-pass evaluation.
      - Successful recovery on retry with injected validation error.
      - Second failure marks report job failed, preserves transcript, records error.
      - Dropped hallucinated concept ID test asserting warning log and clean report persistence.
- [x] 10. Job runner & cron sweep (`src/lib/evaluator/jobs.ts`, `service.ts`):
      `enqueueReportJob(sessionId)` creates `PENDING` job row.
      `processReportJob(jobId)` executes evaluator, transitions status (`PROCESSING` -> `COMPLETED` / `FAILED`), increments attempts.
      `sweepReportJobs()` queries stuck/pending jobs and processes them safely with timeout lock detection.
- [x] 11. Tier-1 job runner tests (`src/lib/evaluator/jobs.test.ts`):
      Test enqueue, state transitions, retry counter, stuck job recovery in sweep, idempotency.
- [x] 12. API route integration:
      - Trigger `ReportJob` enqueue and post-response execution in `src/app/api/sessions/[id]/messages/route.ts` upon interview completion.
      - Add `GET /api/sessions/[id]/report` (`src/app/api/sessions/[id]/report/route.ts`) returning report and job status.
      - Add `GET/POST /api/cron/report-jobs` (`src/app/api/cron/report-jobs/route.ts`) with `CRON_SECRET` authorization for Vercel Cron.
      - Add `vercel.json` with cron schedule.
- [x] 13. Route integration tests (`src/app/api/sessions/[id]/report/route.test.ts`, `src/app/api/cron/report-jobs/route.test.ts`):
      Verify report fetch, unauthorized cron rejection, authorized sweep execution.
- [x] 14. Full verification suite:
      Run `pnpm test`, `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.

## Review

### 1. Architectural Decisions & Implementation Details

- **Database Schema & Migrations (`prisma/schema.prisma`):**
  - Added `ReportJobStatus` enum (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`).
  - Added `ReportJob` model with `sessionId` foreign key, `attempts` counter, `lastError`, and `lockedAt` timestamp for detecting orphaned jobs during sweeps.
  - Added `Report` model with `sessionId` and `userId` foreign keys (`onDelete: Cascade`), dimensions JSON, concept-bound strengths and gaps JSON, model answer, `feedbackVerdict` (thumbs up/down) and `feedbackNote` for ADR-0003 ground truth, and dedicated `tokensIn`, `tokensOut`, and `costUsd` metrics.
  - Migration `20260913134228_add_report_and_report_job` applied cleanly.

- **Dynamic `z.enum` & Drop-and-Log Handling (`src/lib/evaluator/schema.ts`):**
  - `createReportSchema(conceptIds)` builds dynamic `z.enum(conceptIds)` for `conceptId` in both `strengths` and `gaps`, guaranteeing that hallucinated concept IDs fail strict schema validation.
  - `sanitizeReport(data, conceptIds)` defensively extracts valid dimension scores and filters out any remaining hallucinated concept IDs with structured console warnings, ensuring valid concept strengths/gaps and dimensions persist without tripping database foreign keys or corrupting downstream proficiency.
  - Enforced dimension bounds (1-10 integer scores) and maximum 5 strengths.

- **Cache-Stable Evaluator Prompt Assembly (`src/lib/evaluator/prompt.ts`):**
  - Anchored rubric definitions for all 4 dimensions (Correctness, Depth, Tradeoffs, Communication) and Overall score (1-10) with explicit behavioral anchors (e.g. unprompted identification and quantification of tradeoffs).
  - Placed cache-stable prefix first (evaluator role instructions, rubrics, and in-scope concept catalog), followed by the volatile session transcript turns last, maximizing LLM prompt cache hit rates per ADR-0007.
  - Built `assembleRetryMessage` to inject previous response and validation errors into retry attempts.

- **Anthropic Provider Adapter & Model Routing (`src/lib/model/providers/anthropic.ts`, `src/lib/model/index.ts`):**
  - Built `createAnthropicModel` using `@anthropic-ai/sdk` adhering to the `LanguageModel` interface (`generate`, `stream`).
  - Implemented error translation from Anthropic `APIError` to `ModelUnavailableError` with `quotaExhausted` detection and `retry-after` header parsing.
  - Restricted vendor SDK imports strictly within `src/lib/model/providers/`.
  - Registered `anthropic` in provider map and implemented development fallback to Gemini when `ANTHROPIC_API_KEY` is not present in local dev.

- **Core Evaluator Service & Retry Policy (`src/lib/evaluator/evaluator.ts`):**
  - `evaluateSession` runs strictly once per session.
  - Two-tier retry loop:
    - Attempt 1: Strict parse with dynamic `z.enum(conceptIds)`.
    - On failure: Retries once with formatted Zod error feedback injected into the prompt.
    - Attempt 2: If structurally valid, drops and logs any remaining hallucinated concept IDs via `sanitizeReport`. If structurally broken (malformed JSON or invalid dimensions), transitions `ReportJob.status = FAILED`, records `lastError`, bills accumulated tokens/spend, and preserves the session messages.
  - Atomically records `Report`, updates `ReportJob` to `COMPLETED`, and increments cumulative session tokens/spend in a Prisma transaction.
  - Idempotent: returns existing report if already generated.

- **Job Runner & Vercel Cron Sweep (`src/lib/evaluator/jobs.ts`, `src/app/api/cron/report-jobs/route.ts`, `vercel.json`):**
  - `enqueueReportJob(sessionId)` writes `ReportJob` in `PENDING` status upon interview completion.
  - `processReportJob(jobId)` acquires atomic processing lock (`lockedAt`, `attempts: { increment: 1 }`), executes `evaluateSession`, and handles errors.
  - Post-response triggering: `POST /api/sessions/[id]/messages` uses Next.js 16 `after()` from `next/server` to fire the evaluator immediately post-response without delaying the client.
  - `sweepReportJobs()` queries `PENDING` jobs and `PROCESSING` jobs with expired locks (`lockedAt` older than 5 minutes) and sequentially re-processes them.
  - `GET/POST /api/cron/report-jobs` secured with `Authorization: Bearer <CRON_SECRET>` and scheduled in `vercel.json` every 5 minutes (`*/5 * * * *`).
  - `GET /api/sessions/[id]/report` provides authenticated report and job status retrieval.

### 2. Post-Review Findings & Hardening Applied

All 12 code review findings were systematically addressed across Correctness, Security, Reliability, and Multi-tenancy contracts:

1. **Atomic Job Locking & Race Condition Prevention (`src/lib/evaluator/jobs.ts`):**
   - Implemented atomic lock acquisition using Prisma `updateMany` (`where: { id: jobId, status: { in: ['PENDING', 'PROCESSING'] } }`). Concurrent worker attempts to lock the same job cleanly return `null` instead of running parallel model calls.
   - Handled duplicate `Report.sessionId` `@unique` violations (`P2002`) during report creation to return the existing report instead of failing the job.
2. **Existing Report Detection (`src/lib/evaluator/jobs.ts`):**
   - Check if a completed `Report` already exists before acquiring a lock or initiating expensive Claude Opus 5 calls; transitions job to `COMPLETED` immediately.
3. **`enqueueReportJob` State Protection (`src/lib/evaluator/jobs.ts`):**
   - Prevented active (`COMPLETED`, `PROCESSING`, `PENDING`) jobs from being reset or having attempts wiped.
4. **Transient Retry vs. Terminal Failure Policy (`src/lib/evaluator/jobs.ts`):**
   - Distinguished transient provider/network errors from deterministic failures. Jobs retry with `status = 'PENDING'` when `attempts < 3`, and only mark `FAILED` upon reaching `MAX_JOB_ATTEMPTS = 3`.
5. **Poison-Pill Sweep Protection (`src/lib/evaluator/jobs.ts`):**
   - `sweepReportJobs` marks stuck expired jobs with `attempts >= 3` directly as `FAILED` to eliminate infinite cron retry loops. Reduced batch size to 3 and integrated `AbortSignal` checking.
6. **Provider Abort Propagation (`src/lib/model/providers/anthropic.ts`):**
   - Preserved `APIUserAbortError` / `AbortError` as cancellations rather than wrapping them into `ModelUnavailableError(HTTP undefined)`.
7. **ADR-0010 Partial Session Flagging (`src/lib/evaluator/evaluator.ts`):**
   - Derived `isPartial = session.status !== 'COMPLETED'` so non-completed / abandoned sessions are flagged `partial: true` per ADR-0010.
8. **Removed Double Attempt Increments (`src/lib/evaluator/evaluator.ts`):**
   - Removed duplicate `attempts: { increment: 1 }` in evaluator upsert since `processReportJob` already manages job attempt counts.
9. **Multi-Tenancy Foreign Key Contract (`prisma/schema.prisma`):**
   - Added `userId` column, relation to `User` with `onDelete: Cascade`, and index `[userId, createdAt]` to `ReportJob` per `GEMINI.md`.
10. **Fail-Closed Cron Authorization & Constant-Time Comparison (`src/app/api/cron/report-jobs/route.ts`):**
    - Enforced that missing `CRON_SECRET` returns 401 in production (`NODE_ENV === 'production'`). Used `crypto.timingSafeEqual` for constant-time bearer token validation.
11. **Execution Timeouts for Vercel Serverless (`src/app/api/cron/report-jobs/route.ts`, `src/app/api/sessions/[id]/messages/route.ts`):**
    - Added `export const maxDuration = 300;` to prevent Vercel functions from being killed before long Claude Opus 5 evaluation passes complete.
12. **Information Disclosure Prevention & Error Sanitization (`src/app/api/cron/report-jobs/route.ts`, `src/app/api/sessions/[id]/report/route.ts`):**
    - Wrapped route handlers in try/catch returning generic sanitized messages (`'Internal server error'`, `'Failed to execute report job sweep'`). Sanitized `job.lastError` in the client-facing report endpoint to prevent leaking database or provider error details.

### 3. Verification Evidence

- **Tier-1 Unit Tests:** 172 tests passing across 18 test suites (`pnpm test`) with zero network model calls:
  - `src/lib/evaluator/schema.test.ts`: 14 tests passing (dynamic `z.enum`, rejection of fabricated concept IDs, drop-and-log handling, code fences/preamble parsing, dimension bounds).
  - `src/lib/evaluator/prompt.test.ts`: 6 tests passing (cache-stable prefix invariance, rubric anchors, catalog formatting, retry prompt token deduplication).
  - `src/lib/evaluator/evaluator.test.ts`: 7 tests passing (first-pass success, 1-retry recovery, terminal failure with transcript preservation, hallucinated ID drop-and-log, idempotency, partial session flagging).
  - `src/lib/evaluator/jobs.test.ts`: 9 tests passing (enqueue, atomic locking, race rejection, transient retry, terminal failure, poison-pill sweep recovery).
  - `src/lib/model/providers/anthropic.test.ts`: 7 tests passing (Anthropic SDK mocking, token extraction, error translation, user abort propagation).
  - `src/lib/model/index.test.ts`: 5 tests passing (Anthropic routing, dev fallback, unmapped provider error).
  - `src/app/api/sessions/[id]/report/route.test.ts`: 6 tests passing (404 on missing session, 403 on other user, 200 on completed report, job status polling, sanitized error masking).
  - `src/app/api/cron/report-jobs/route.test.ts`: 6 tests passing (dev mode unauthenticated, fail-closed production 401, timing-safe bearer token check, authorized execution, masked sweep errors).
  - `src/app/api/sessions/route.test.ts`: 19 tests passing (session turn advancement with background evaluator job enqueue).
- **ESLint Boundary:** `pnpm lint` passed with 0 errors and 0 warnings, verifying `@anthropic-ai/sdk` is strictly confined within `src/lib/model/providers/`.
- **TypeScript:** `npx tsc --noEmit` passed with 0 errors.
- **Production Build:** `pnpm build` succeeded in 2.0s compiling static and dynamic routes (`/api/cron/report-jobs`, `/api/sessions/[id]/report`, `/api/sessions/[id]/messages`, etc.).


