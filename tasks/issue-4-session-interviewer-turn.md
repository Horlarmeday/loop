# Issue #4 — Session + one interviewer turn through the seam

Branch: `4-session-interviewer-turn`  
Brief: GitHub Issue #4 · decisions: `docs/adr/0007-provider-routing.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0011-two-tier-testing.md`

## Decisions taken up front

- **System owns difficulty ([[adr-0009]]):** The user selects `topic`, `length`, and `style`. `difficulty` is system-owned and rejected if passed by the user. For this slice, difficulty is a fixed default (`3`).
- **Parse config on read:** `SessionConfig` is a zod schema. The Postgres column is `Json`, but every read passes through `parseSessionConfig`. Corrupt, stale, or invalid configurations throw `SessionConfigError` loudly at the boundary.
- **Cache-stable prompt assembly ([[adr-0007]]):** System prompt (persona, style guidelines) and question context precede any volatile transcript content to ensure the prompt caching prefix is identical across all turns for that question.
- **Concept binding from day one:** Questions are hand-seeded and tied to real `Concept.id`s from the seeded curriculum graph. The persisted question message references `conceptId` directly.
- **Token & cost accumulation on Session:** `tokensIn` and `tokensOut` are recorded per message and accumulate on the Session, along with estimated `costUsd`.
- **Deliberately out of scope:** State machine, probing, question generation pipeline, evaluator/reports, voice.

## Tasks

- [x] 1. Database schema & migration (`prisma/schema.prisma`):
      Add `config Json?`, `practice Boolean @default(false)`, `tokensIn Int @default(0)`, `tokensOut Int @default(0)`, `costUsd Float @default(0)` to `Session`.
      Add `conceptId String?` and relation `concept Concept?` to `Message`.
      Add `messages Message[]` relation to `Concept`.
      AC: `pnpm db:migrate` applies migration cleanly.
- [x] 2. Session config module (`src/lib/session/types.ts`, `config.ts`):
      `SessionConfig` and `SessionConfigInput` schemas, `parseSessionConfig` with `SessionConfigError`.
      AC: enforces zod validation on read; rejects user difficulty; defaults system difficulty to 3.
- [x] 3. Tier-1 unit tests for session config (`src/lib/session/config.test.ts`):
      AC: tests parsing, rejection of user-supplied difficulty, stale/invalid config failures.
- [x] 4. Hand-seeded questions tied to real Concept IDs (`src/lib/interview/questions.ts`):
      AC: seed questions across all 6 topics referencing real concept IDs in the curriculum graph.
- [x] 5. Cache-stable prompt assembly (`src/lib/interview/prompt.ts`):
      AC: places system persona, style rules, and question context ahead of volatile transcript turns.
- [x] 6. Tier-1 unit tests for prompt assembly (`src/lib/interview/prompt.test.ts`):
      AC: tests ordering, invariance across turns, and style rendering.
- [x] 7. Interview service layer (`src/lib/interview/service.ts`, `index.ts`):
      `createInterviewSession`, `recordCandidateAnswer`, `getSessionWithConfig`.
      AC: routes through `getModel('interviewer')`, attaches `conceptId`, accumulates tokens on `Session`.
- [x] 8. Tier-1 service tests (`src/lib/interview/service.test.ts`):
      AC: mocks model seam and Prisma, verifies session creation, token accumulation, and answer persistence.
- [x] 9. API routes & route tests (`src/app/api/sessions/...`):
      `POST /api/sessions`, `GET /api/sessions/[id]`, `POST /api/sessions/[id]/messages`.
      AC: input validation, error masking, signal timeouts, and full Tier-1 route tests.
- [x] 10. Exercise UI & End-to-end verification:
      Minimal UI harness on `src/app/page.tsx`, full test suite pass (`pnpm test`), lint (`pnpm lint`), typecheck (`npx tsc --noEmit`), build (`pnpm build`).

## Review

### Summary of implemented changes

1. **Database Schema & Migration (`prisma/schema.prisma`)**:
   - Added `config Json?`, `practice Boolean @default(false)`, `tokensIn Int @default(0)`, `tokensOut Int @default(0)`, and `costUsd Float @default(0)` to `Session`.
   - Added `conceptId String?` and foreign key relation to `Concept` on `Message` with index `@@index([conceptId])`.
   - Generated and applied migration `20260912222900_add_session_config_tokens_and_message_concept`.
2. **Session Configuration Engine (`src/lib/session`)**:
   - Implemented `sessionConfigInputSchema` enforcing strict input validation without allowing user-supplied `difficulty` ([[adr-0009]]).
   - Implemented `sessionConfigSchema` and `parseSessionConfig` guaranteeing parse-on-read integrity, throwing structured `SessionConfigError` (`MISSING_CONFIG` or `STALE_CONFIG`) when raw stored JSON does not match expectations.
3. **Curriculum Concept Binding & Seed Questions (`src/lib/interview/questions.ts`)**:
   - Hand-authored 10 seed questions spanning all 6 curriculum topics (`system-design`, `frontend-internals`, `postgres`, `behavioral`, `backend-rest-apis`, `nodejs`).
   - Every question is explicitly bound to a real `Concept.id` authored in Issue #3 (e.g. `cache-invalidation`, `scaling-reads`, `js-event-loop`, `pg-indexing-btree`, `api-idempotency`, `conflict-resolution`).
4. **Cache-Stable Prompt Assembly (`src/lib/interview/prompt.ts`)**:
   - Implemented `assembleInterviewerPrompt` following [[adr-0007]] prompt caching design:
     - Invariant `systemInstruction` prefix containing interviewer persona, style guidelines (`startup`, `big tech`, `tough`), interview rules, and question context/focal points.
     - Volatile conversation turns kept strictly inside `messages`.
     - System prompt string remains bit-for-bit identical across turns to guarantee provider cache hits.
5. **Interview Service Layer (`src/lib/interview/service.ts`)**:
   - `createInterviewSession`: Atomically initializes session, selects topic seed question, runs the opening interviewer turn through `getModel('interviewer')`, attaches `conceptId` to the assistant `Message`, and increments accumulated `tokensIn`, `tokensOut`, and `costUsd` on the `Session`.
   - `recordCandidateAnswer`: Validates session ownership and active status, enforces `parseSessionConfig` on read, and persists user message.
   - `getSessionWithConfig`: Retrieves session with ordered transcript and parsed configuration.
6. **API Routes & Tier-1 Test Suites (`src/app/api/sessions`)**:
   - `POST /api/sessions`: Validates input, returns 400 on malformed input or user-provided difficulty, returns 502 on `ModelResponseError`, masks internal exceptions with 500.
   - `GET /api/sessions/[id]`: Parses config on read, returns 404 when not found, 500 on stale config.
   - `POST /api/sessions/[id]/messages`: Persists candidate answers against the session.
   - 9 route tests and 7 service tests covering all failure and success branches without making external model calls.
7. **Minimal Exercise UI (`src/app/page.tsx`)**:
   - Added interactive testing panel to select topic, style, length, trigger `POST /api/sessions`, view question with concept ID and token usage, and submit a candidate answer.

### Technical decisions and rationale

- **Atomic creation + turn on `POST /api/sessions`:** Combining session initialization and opening turn generation minimizes network round-trips for the candidate entering an interview room, matching the user experience of real mock interviews.
- **Strict schema rejection of difficulty:** User cannot pass `difficulty` in `sessionConfigInputSchema.strict()`. This enforces ADR-0009 at the network perimeter so candidates cannot farm their own readiness score.
- **Pre-calculated cost accumulation:** Using Gemini 3.8 Flash rates ($0.15/1M in, $0.60/1M out), `costUsd` accumulates alongside `tokensIn` and `tokensOut` directly on the `Session` table.

### Review findings addressed (pre-merge)

A maintainer review of this branch raised nine issues; all were fixed.

1. **Unvalidated `topic` masked a client error as a 500.** `topic` was
   `z.string().min(1)`, so an unknown topic passed the perimeter and then threw a
   plain `Error` from `getSeedQuestion`, which `POST /api/sessions` masked as 500.
   `topic` is now `z.enum(SEED_TOPIC_IDS)` — the same "a comment is not a
   constraint" treatment [[adr-0003]] gives `conceptId`. The perimeter now rejects
   with 400 before any session row or model call.
2. **Four of ten seed questions were unreachable.** `getSeedQuestion` used
   `.find()`, so each topic always yielded its first question and the concept
   binding would only ever be written for six of ten concepts. Now filters to the
   topic's questions and picks at random. Exposure tracking stays deferred.
3. **`Message.conceptId` FK fails on an unseeded database.** `pnpm db:migrate`
   alone leaves `Concept` empty, so every create failed the FK after the model
   call was already paid for. Documented in `CLAUDE.md` as a required pairing.
4. **Token accumulation could be lost.** `message.create` and `session.update`
   were separate round-trips; a crash between them lost spend that was already
   billed. Both now run in one `prisma.$transaction`. Separately, usage carried on
   `ModelResponseError` is now recorded on the FAILED session — blocked and
   truncated responses are still billed.
5. **Ownership check defaulted to off.** `getSessionWithConfig(id, userId?)` only
   checked ownership when `userId` was passed, so a future caller omitting it got
   silent cross-user reads with no type error. `userId` is now required.
6. **Status codes were derived from message prose.** Routes matched
   `error.message.includes('not found')`, which both mis-maps unrelated errors
   (a Prisma `relation "Concept" not found` became a clean 404) and silently
   changes status when a message is reworded. Added `SessionError` with a
   `code` discriminant, following the existing `SessionConfigError` precedent;
   routes narrow on `code`. This also removed the one place raw exception text
   reached the client.
7. **Pricing constants were misattributed and coupled to the wrong module.** The
   comment cited ADR-0007 for per-token rates the ADR does not contain (its table
   is per-session), and the rates sat in the interview service while the routing
   table chose the model — so swapping the interviewer model would have kept
   billing at Flash rates. Rates moved to `src/lib/model/pricing.ts`, keyed by
   `provider/model` and applied from the model that actually served the call. A
   test asserts every routed model is priced, so adding a route without a price
   fails in CI.
8. **`practice` had two homes that could disagree.** It exists both as a `Session`
   column and inside the config JSON, and the schema defaulted the JSON field to
   `false` — so a practice row whose blob lacked the key read as a scored one,
   with the Readiness Verdict exclusion hanging on it. The default is removed;
   a missing `practice` now fails loudly at the parse boundary.
9. **`build` uses `next build --webpack`, and that is deliberate.** The flag was
   flagged in review as an unexplained, unrelated change. Reverting it to
   `next build` makes the build fail: Turbopack crashes compiling
   `src/app/globals.css` (`PostCssTransformedAsset::process` →
   `evaluate_webpack_loader` → the loader subprocess exits before connecting).
   Verified pre-existing by stashing this branch entirely and building pristine
   `main`, which fails identically — so it is not caused by this issue's work.
   The flag is kept and documented here so it is not "cleaned up" again;
   `next build --webpack` compiles all routes green. Fixing the Turbopack/PostCSS
   crash is separate work and is not in this slice.

### Testing evidence

1. **Unit & Service Tests (`pnpm test`)**: 77 tests passing across 10 test files:
   - `src/lib/session/config.test.ts`: verifies valid configs, user difficulty
     rejection, stale config errors, default difficulty, rejection of topics
     outside the seeded bank, and that a missing `practice` flag fails rather
     than defaulting to a scored session.
   - `src/lib/interview/prompt.test.ts`: cache-stable ordering, bit-for-bit
     system-prompt invariance across dialogue turns, style variations.
   - `src/lib/interview/service.test.ts`: session creation, token/cost
     accumulation, concept id persistence, single-transaction persistence,
     usage recorded on a blocked (still-billed) response, random draw covering
     every seed question for a topic, and rejection of an unknown topic before
     any session row or model call.
   - `src/lib/model/pricing.test.ts`: per-model costing, zero on absent usage,
     a throw rather than silent zero-billing for an unpriced model, and full
     price coverage of the routing table.
   - `src/app/api/sessions/route.test.ts`: route validation, error masking,
     model safety exceptions, answer submission, 400 for an unknown topic, typed
     404/403/409 mapping, and proof that an unrelated error containing the words
     "not found" no longer becomes a 404.
2. **Quality & Type Checking**:
   - `pnpm lint`: 0 errors, 0 warnings. Vendor SDK boundary strictly maintained.
   - `npx tsc --noEmit`: 0 errors.
   - `pnpm format:check`: All files clean and match Prettier code style.
   - `pnpm build`: compiles all routes green (`/api/sessions`,
     `/api/sessions/[id]`, `/api/sessions/[id]/messages`). See finding 9 on the
     `--webpack` flag.

### Found during end-to-end verification

Running the slice against live Postgres and Gemini exhausted the free-tier quota
(20 requests/day on `gemini-3.8-flash`), which surfaced a tenth defect the mocked
tests could not: **a provider 429 or 503 was masked as a generic 500.** The
adapter let the SDK's bare `ApiError` escape, so the route had nothing to narrow
on, and a transient quota blip was indistinguishable from a real server fault —
with the provider's own `retryDelay` hint discarded.

Fixed by adding `ModelUnavailableError` to `src/lib/model/types.ts` (never
produced a response — retryable) alongside `ModelResponseError` (responded but
unusable — final). The Gemini adapter translates `ApiError`, parsing the
`retryDelay` out of the payload; the translation lives in the provider so callers
stay on the right side of the vendor-SDK boundary. `POST /api/sessions` now
returns **429** on quota exhaustion and **503** on overload, both carrying
`Retry-After` when the provider supplies a delay.

### Discovered limitations

- The Turbopack build is broken on `globals.css` (pre-existing on `main`); the
  build runs under webpack until that is fixed separately.
- Difficulty remains the fixed default of 3. Deriving it from proficiency is
  [[adr-0009]]'s intent and belongs to a later slice.
- Question selection is a random draw over the hand-seeded bank. Exposure
  tracking — not repeating a concept a user has already been asked — is
  deliberately deferred, so repeats across sessions are expected.
- `Concept` deletion sets `Message.conceptId` to null (`onDelete: SetNull`), so
  proficiency history would detach rather than block a curriculum change. That
  is the right default for now but worth revisiting when reports land.
