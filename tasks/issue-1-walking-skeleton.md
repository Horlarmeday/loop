# Issue #1 — Walking skeleton: scaffold, LanguageModel seam, first migration

Tracer bullet: a request travels through the provider seam to a real model and the
response lands in Postgres. Nothing more. Where `docs/loop-implementation-plan.md`
and the ADRs disagree, the ADRs win ([[adr-0007]], [[adr-0008]]).

## Decisions taken up front

- **Package manager:** pnpm (acceptance criteria name `pnpm lint` / `pnpm test`).
- **Provider adapter:** Gemini only for this slice — [[adr-0007]] routes the
  interviewer to Gemini 3.8 Flash and `GEMINI_API_KEY` is already in the env.
  Evaluator routes to a Claude entry in the table, but no Anthropic adapter is
  built yet (one adapter is enough for this slice, per the issue).
- **Database:** local Postgres 17.6 on 127.0.0.1:5432, database `loop_dev`
  (plus `loop_test`, unused this slice).
- **Auth:** `getCurrentUser()` single-user stub, no Clerk.
- **Test runner:** Vitest (named in the plan's §2; no e2e harness this slice).

## Tasks

- [x] 1. Scaffold Next.js 14+ App Router + TypeScript, pnpm, ESLint, Prettier. _(S)_
      AC: `pnpm dev` boots; `pnpm lint` and `pnpm build` pass on the bare scaffold.
- [x] 2. `no-restricted-imports` lint rule banning vendor SDKs outside
      `src/lib/model/providers/**`. _(S)_
      AC: an import of `@google/genai` in `src/app` fails `pnpm lint`; the same
      import inside the providers directory passes. Verified by deliberately
      adding a bad import, observing the failure, and removing it.
- [x] 3. The `LanguageModel` seam: types (`ModelRole`, `ChatMessage`,
      `GenerateOptions`, `LanguageModel`), routing table, `getModel(role)`. _(M)_
      AC: `getModel` is the only export the app imports; roles map to
      provider+model entries; unknown role is a type error.
- [x] 4. Gemini provider adapter implementing `generate` and `stream`, honouring
      `schema`, `signal`, `temperature`, and reporting token usage. _(M)_
      AC: adapter is the only file importing `@google/genai`; cache-stable prefix
      ordering (system first, volatile transcript last) per [[adr-0007]].
- [x] 5. Prisma + first migration: `User`, `Session`, `Message` only, with
      `userId` FKs and `tokensIn` / `tokensOut` on `Message`. _(M)_
      AC: `prisma migrate deploy` runs clean against a fresh database.
- [x] 6. Single-user stub `getCurrentUser()` returning a fixed, upserted row. _(S)_
- [x] 7. Verification route: POST sends a hardcoded prompt through
      `getModel('interviewer')` and persists the reply as a `Message` linked to a
      `Session` and `User`, recording both token counts. _(M)_
      AC: real call against the live model returns and rows are observable in psql.
- [x] 8. Unit test: swapping the routing table entry for a role changes the
      adapter returned, with no network call. _(S)_
      AC: `pnpm test` passes.
- [x] 9. Minimal UI trigger for the route (only what the issue allows). _(S)_
- [x] 10. End-to-end manual verification + review section below. _(S)_

## Out of scope (issue says so explicitly)

Rest of the schema, job runner, CI, Playwright, voice seam, any UI beyond the
trigger.

## Review

### Summary of implemented changes

A tracer bullet that goes UI button → route handler → `getModel('interviewer')` →
Gemini 3.8 Flash → three Postgres rows (`User`, `Session`, `Message`), with the
vendor SDK boundary enforced by lint.

- **Scaffold** — Next.js 16.3.4 (App Router, Turbopack) + React 19 + TypeScript,
  pnpm, ESLint, Prettier, Vitest.
- **Seam** — `src/lib/model/`: `types.ts` (contract), `routing.ts` (role table),
  `providers/gemini.ts` (only file importing `@google/genai`), `index.ts`
  exporting `getModel`.
- **Schema** — `User`, `Session`, `Message` only, `userId` FK on both children,
  `tokensIn` / `tokensOut` on `Message`.
- **Auth** — `getCurrentUser()` upserts one fixed row from `LOOP_USER_EMAIL`.
- **Route** — `POST /api/verify`; trigger page at `/` is one unstyled button.

### Technical decisions and rationale

- **`lastUsage()` added to the `LanguageModel` interface** (deviation from the
  snippet in the issue). The acceptance criteria require `tokensIn` / `tokensOut`
  on `Message` rows, and the adapter is the only layer that sees provider usage
  metadata. Kept off the return type so `generate` stays a plain `Promise<string>`
  as specified.
- **`getModel(role, table?)`** takes an optional routing table, defaulting to the
  real one. This is what makes the reroute test possible without module mocking or
  a network call.
- **`gemini-3.8-flash` verified against the live model list**, not assumed —
  ADR-0007 names it and `GET /v1beta/models` confirms it exists.
- **Evaluator routed to `anthropic` / `claude-opus-5` with no adapter built.**
  ADR-0007's routing intent is recorded in the table now; the issue says one
  adapter is enough. `getModel('evaluator')` throws a clear "no adapter
  registered" error, which is covered by a test — a later slice adds the adapter.
- **Cache-stable prefix ordering** per ADR-0007: system instruction is passed as
  `systemInstruction`, ahead of the volatile message list.
- **Prisma 7** requires `prisma.config.ts` and a driver adapter; `url` in the
  datasource block is no longer supported. Uses `@prisma/adapter-pg`.
- **Node pinned to 22.22.2** via `.nvmrc`. Prisma rejects Node 23.11.1 (supports
  20.19+, 22.12+, 24.0+ only) and that was the default on this machine.
- **`agentRules: false`** in `next.config.ts`. Next 16 generates its own
  `CLAUDE.md` / `AGENTS.md`, which would compete with the global instructions.
- **Prettier ignores `CONTEXT.md`, `DESIGN.md`, `docs/`, `tasks/`** — authored
  prose, not code to reformat.

### Testing evidence

| Acceptance criterion | Evidence |
|---|---|
| Route persists model response linked to Session + User | `POST /api/verify` → `{"provider":"gemini","model":"gemini-3.8-flash","tokensIn":44,"tokensOut":26,...}`; psql shows 1 `User`, 3 `Session`, 3 assistant `Message` rows |
| `pnpm lint` fails on a vendor SDK import outside the provider dir | Bad import in `src/lib/` → exit 1 with the `no-restricted-imports` message; same file moved into `providers/` → exit 0; file removed → exit 0 |
| Rerouting a role changes the adapter, no network | `src/lib/model/index.test.ts`, 3 tests pass |
| Migration runs clean on a fresh database | `loop_fresh_check` created, `prisma migrate deploy` applied `20260912170730_init_user_session_message` cleanly, database dropped |
| `Message` rows record `tokensIn` / `tokensOut` | `select count(*), count("tokensIn")` → 3 / 3 |
| `pnpm test` passes | 1 file, 3 tests passed |

Also verified in a real browser: clicked the button at `localhost:3000`, saw the
JSON render, console clean of errors and warnings. `pnpm build` passes with
TypeScript checks.

### Impact assessment

New project — nothing existing to affect. The lint rule is the one constraint
imposed on all future code: vendor SDKs only under `src/lib/model/providers/**`.

### Discovered limitations

- **`stream()` is implemented but not exercised** by this slice. The route uses
  `generate()`; the first streaming consumer is the interview turn slice (#4).
- **`schema` (structured mode) is implemented but untested** — no caller needs it
  until the evaluator slice (#7).
- **Token usage during streaming** is captured from the last chunk carrying
  `usageMetadata`; this should be re-checked when a streaming caller exists.
- **No adapter for the evaluator role**, by design (see above).
- **No CI** — the issue puts it out of scope; the gate is local for now.
- **`DATABASE_URL` password is URL-encoded** (`$` → `%24`) in `.env`; worth
  remembering when the connection string changes.

### Follow-up

- Anthropic adapter + the evaluator path (issue #7).
- The `LanguageModel` contract tests ADR-0007 mentions, once a second adapter
  exists to test against.
- Prompt caching is an ADR-0007 Phase 1 requirement; the prefix ordering is in
  place but no explicit cache control is configured yet.

## Post-review fixes (2026-09-12)

Code review of the walking skeleton raised four findings; all four are fixed.

- [x] **Route had no error handling** (`src/app/api/verify/route.ts`). The
  `Session` and `USER` `Message` were committed before `model.generate()`, so any
  provider failure orphaned an `ACTIVE` session and returned Next's HTML error
  page — which made the client's `response.json()` throw a `SyntaxError`, hiding
  the real cause. The generate-and-persist block is now wrapped in `try`/`catch`:
  failures mark the session terminal and return `502` with a JSON body; the
  success path marks it `COMPLETED` with `endedAt`.
- [x] **Empty model response was persisted as success**
  (`providers/gemini.ts`). `response.text ?? ''` turned a safety block or a
  MAX_TOKENS stop into a blank `ASSISTANT` row with HTTP 200. The adapter now
  throws `ModelResponseError` carrying `finishReason` / `blockReason` instead of
  coercing, and the route surfaces those fields.
- [x] **`tokensOut` undercounted billed output** (`providers/gemini.ts`).
  `thoughtsTokenCount` is disjoint from `candidatesTokenCount` per the SDK's own
  `totalTokenCount` definition, and `gemini-3.8-flash` is a thinking model with no
  `thinkingConfig` set. `toUsage()` now sums both.
- [x] **Streaming usage lost on early termination** (`providers/gemini.ts`).
  Usage arrives on the final chunk, so an aborted `for await` reported `null` for
  a billed request. A `finally` block now captures usage from the last chunk seen,
  and a stream that yields no text at all raises the same `ModelResponseError`.

### Technical decisions

- **`SessionStatus.FAILED` added** (migration
  `20260912172257_add_failed_session_status`, a bare `ALTER TYPE ... ADD VALUE`).
  Reusing `COMPLETED` for failures would make "finished successfully" and "died
  mid-turn" indistinguishable — the exact ambiguity the finding was about.
- **`ModelResponseError` lives in `types.ts`**, not the provider, so the route can
  narrow on it without importing a vendor adapter and crossing the lint boundary.
- **The session is still created before the provider call.** A failed attempt is
  worth recording, and `FAILED` now makes it legible. The alternative — creating
  the session only on success — would lose all trace of failed turns.
- **Usage is recorded even when the call fails.** Blocked and truncated responses
  are still billed, so `lastUsage()` is populated before the text check throws.

### Testing evidence

| Check | Evidence |
|---|---|
| Adapter unit tests | `providers/gemini.test.ts`, 6 tests: thinking-token sum, block → throw, MAX_TOKENS → throw, stream usage, early-break via `iterator.return()`, empty stream → throw |
| Full suite | `pnpm test` → 2 files, 9 tests passed |
| Lint / build | `pnpm lint` clean; `pnpm build` compiles, TypeScript passes |
| Migration | `prisma migrate dev` applied cleanly to `loop_dev` |
| Failure path (live) | Gemini returned a real transient 503 → HTTP 502, JSON body naming the cause; session row `FAILED` with `endedAt` set, confirmed via Prisma query |
| Success path (live) | HTTP 200, `tokensIn: 44`, `tokensOut: 422`; session `COMPLETED`, 2 message rows |
| Token undercount confirmed | Same request that previously recorded `tokensOut: 26` now records `422` — ~396 thinking tokens were being dropped |
| Browser | Clicked the button for both outcomes: error path renders readable JSON (previously a parse error), success path renders the turn; no application console errors |

### Follow-ups

- Three `ACTIVE` sessions from before the fix remain in `loop_dev` as orphans.
  Harmless in a dev database; worth a cleanup query if that data is ever used.
- The route retries nothing. Gemini 503s were frequent enough to hit twice during
  verification, so a bounded retry with backoff is worth a later slice.

## Second review round (2026-09-12)

A second code review raised four findings. Three are fixed here; the fourth
(`lastUsage()`) is deferred to its own change because it alters the
`LanguageModel` contract.

- [x] **No timeout or cancellation on the model call**
  (`src/app/api/verify/route.ts`). `generate()` was called without a `signal`
  even though `GenerateOptions.signal` existed and the adapter already forwarded
  it. A hung provider held the invocation until the platform killed it, so the
  `catch` never ran and the session stayed `ACTIVE` — re-creating the orphan
  state the first round fixed. Now bounded at 30s and composed with
  `request.signal` so a client disconnect also cancels.
- [x] **Raw exception text returned to the client** (same file). `error.message`
  was echoed for any throw, and the `try` spans Prisma writes, so a driver error
  could return connection details. Non-`ModelResponseError` failures now return
  `'model request failed'` and the full error goes to `console.error`.
- [x] **Bare `ALTER TYPE ... ADD VALUE`**
  (`prisma/migrations/20260912172257_add_failed_session_status`). Now
  `ADD VALUE IF NOT EXISTS`, making the migration idempotent and re-runnable.
- [x] **`lastUsage()` side-channel** (`src/lib/model/providers/gemini.ts`) —
  done, see "Third round" below.

### Technical decisions

- **The timeout signal is held in a local.** This is the non-obvious part.
  `AbortSignal.any([request.signal, AbortSignal.timeout(ms)])` **silently never
  fires**: the composite does not keep the timeout signal reachable, so it is
  garbage-collected before the deadline. The first version of this fix had that
  bug — it wired a timeout that never fired, and an end-to-end test caught it
  only because the route hung past 60s instead of returning at 30s. Isolated
  repro: composing a timeout with a plain `AbortController` signal aborts
  correctly, but composing with an undici `Request.signal` does not unless a
  reference to the timeout is retained. The code carries a `!` comment because
  the constraint is invisible at the call site.
- **30s is a constant, not configuration.** An env knob was tried and reverted —
  it read at module load and added a setting nobody asked for.
- **No GC-timing regression test.** A test that would actually catch the above
  has to depend on garbage-collection timing, which is flaky in CI. It was
  written, confirmed to pass against the *buggy* code, and deleted rather than
  kept as false assurance. The behaviour is covered by the comment and by the
  30s end-to-end run recorded below.

### Testing evidence

| Check | Evidence |
|---|---|
| New route tests | `src/app/api/verify/route.test.ts`, 4 tests: signal reaches provider, client disconnect aborts it, abort → session `FAILED`, error-text redaction, `ModelResponseError` fields preserved |
| Full suite | `pnpm test` → 3 files, 13 tests passed |
| Timeout fires end-to-end | Hanging provider + real timers → returned at **30.0s** with HTTP 502, body `model request failed`, session `FAILED`. Before the reachability fix the same test ran past 60s without returning |
| Leak redaction | Injected `connect ECONNREFUSED 127.0.0.1:5432 password=s3cr3t` → body `{"error":"model request failed","sessionId":"session-1"}`; asserts absence of `s3cr3t` and `5432` |
| Structured errors still work | `ModelResponseError` with `blockReason: 'SAFETY'` → body retains `error` naming SAFETY, plus `provider` / `model` / `blockReason` |
| Lint / typecheck / build | `eslint` clean, `tsc --noEmit` clean, `next build` compiles |
| Prettier | `route.ts` and `route.test.ts` both clean |

### Migration verified against a real database

Run on a throwaway `loop_migtest` database (server: PostgreSQL 17.6; `psql` at
`/opt/homebrew/opt/postgresql@18/bin`, not on `$PATH`):

| Check | Result |
|---|---|
| `prisma migrate deploy` on a fresh database | Both migrations applied cleanly |
| Enum contents | `ACTIVE`, `COMPLETED`, `FAILED` |
| `FAILED` is usable | `INSERT` of a `Session` row with `status='FAILED'` succeeded |
| Idempotency of the new form | Re-running `ADD VALUE IF NOT EXISTS` → `NOTICE: enum label "FAILED" already exists, skipping` |
| Old form for contrast | `ADD VALUE 'FAILED'` → `ERROR: enum label "FAILED" already exists` |
| `migrate deploy` re-run | `No pending migrations to apply.` |

Test database dropped afterwards; `loop_dev` untouched.

The transaction-block concern that motivated the change does not apply on this
server (17.6 ≥ 12). The idempotency win is real and demonstrated above; the
pre-12 protection remains theoretical for an older deploy target.

### Not verified

- **No live provider call.** The route tests mock `@/lib/model`; the 502/`FAILED`
  paths are proven against the real handler but a simulated provider.

### Follow-ups

- **`lastUsage()` → `generate()` returning `{ text, usage }`.** Usage is passed
  out-of-band through a closure variable that each call resets, so it is only
  correct while one call is in flight per instance. Not a live bug —
  `getModel()` builds a fresh adapter per call — but memoizing adapters or
  hoisting `getModel()` to module scope would silently record null token counts.
  Cheapest to change now, before the Anthropic adapter (#7) fixes the shape.
- **CI.** Three of this round's four findings are the kind a pipeline catches
  for free, and the migration risk is specifically "works locally, unknown on
  the deploy target".
- **Bounded retry with backoff** — build on the abort signal added here.

## Third review round (2026-09-12) — lastUsage()

`lastUsage()` is gone. Usage now travels with the call that produced it.

```ts
generate(opts): Promise<{ text: string; usage: TokenUsage | null }>
stream(opts): AsyncGenerator<string, TokenUsage | null>
```

The adapter holds no per-instance mutable state, so an adapter is now safe to
memoize, hoist to module scope, or share across concurrent requests.

### Technical decisions

- **`stream()` reports usage as the generator's return value.** Chosen over a
  `{ chunks, usage }` wrapper because `for await` keeps working unchanged and no
  new type is introduced. A caller that wants usage drives the iterator and
  reads the done-value.
- **Usage survives a consumer break via `return` inside `finally`.** This is the
  subtle part. `iterator.return()` forces the completion value, so a `finally`
  that merely *assigns* usage cannot deliver it — the caller gets `null`. An
  explicit `return` inside `finally` does override it. Verified directly against
  the language rather than assumed.
- **That `return` is guarded by a `failed` flag.** A bare `return` in `finally`
  also swallows in-flight exceptions: an upstream provider error ended the
  stream quietly with `null` instead of throwing. Caught by test, now guarded,
  and covered by a regression test.
- **`ModelResponseError` carries `usage`.** The first round deliberately recorded
  usage for blocked and truncated responses because they are still billed. A
  throwing `generate()` cannot return it, so the error carries it instead and
  that guarantee is preserved.

### Testing evidence

| Check | Evidence |
|---|---|
| Original bug fixed | One shared instance, two concurrent calls → A gets `{1,1}`, B gets `{999,999}`. Previously A read `null` |
| Interleaved calls | A's result stays intact after B starts and completes |
| Stream, normal end | Return value `{tokensIn:5, tokensOut:5}` |
| Stream, consumer break | `iterator.return()` → `{tokensIn:5, tokensOut:1}` (was `null` before the finally-return) |
| Stream, upstream error | Propagates `upstream exploded` instead of ending quietly |
| Stream, no text | Still throws `ModelResponseError` |
| Blocked/truncated usage | `MAX_TOKENS` error carries `usage: {tokensIn:10, tokensOut:500}` |
| Route persists tokens | 44/126 round-trips to the response body; `null` usage → null columns |
| Full suite | 3 files, 16 tests passed |
| Lint / typecheck / build | All clean |

### Not verified

- **No live provider call.** All adapter tests mock `@google/genai`; the contract
  change has not been exercised against real Gemini.
