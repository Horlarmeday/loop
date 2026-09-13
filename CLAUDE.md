# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What Loop is

An AI interview coach for one user (the author). Two engines share one proficiency
memory: the **Interviewer** runs realistic no-feedback mock interviews, the
**Evaluator** reads the finished transcript once and emits a Report mapping
strengths and gaps to Concept ids, and those concept-level writes drive what the
user is drilled on next. The **Tutor** (deferred past phase 1) coaches delivery.

The repo is currently a walking skeleton: one verification route proving a request
travels through the model seam to Gemini and lands in Postgres. Most of the domain
described in the docs is **not built yet**.

## Documentation hierarchy — read this before trusting any doc

Precedence, highest first:

1. **`docs/adr/0001`–`0013`** — the decisions. These win over everything.
2. **`docs/loop-prd.md`** — current scope, module boundaries, testing strategy.
3. **`CONTEXT.md`** — domain glossary. Use these exact terms (Concept, Gap,
   Assessed, Practice, partial, Readiness Verdict) rather than inventing synonyms.
4. **`DESIGN.md`** — UI constraints, load-bearing rather than cosmetic.
5. **`docs/loop-implementation-plan.md`** — **SUPERSEDED and actively wrong.** It
   is contradicted by the ADRs in ~8 places (OpenAI routing, Inngest/Redis/Clerk,
   voice in phase 3, SM-2 in phase 1, curriculum as TS modules, flat ±5 scoring).
   It is retained as history. Do not implement from it.

ADRs cross-reference as `[[adr-0007]]`. `tasks/<issue>-*.md` holds the per-issue
plan plus a Review section written as work completes.

## ⚠️ BEFORE STARTING ANY NON-TRIVIAL TASK

Create a feature branch and do NOT commit to `main`:

```bash
git checkout -b <issue-number>-<short-name>
```

## Commands

```bash
pnpm dev                       # dev server (Turbopack) on :3000
pnpm build                     # production build; runs TypeScript checks
pnpm test                      # vitest run — full suite
pnpm test path/to/file.test.ts # single file
pnpm vitest run -t 'name'      # single test by name
pnpm test:watch
pnpm lint                      # eslint (enforces the vendor-SDK boundary)
pnpm format                    # prettier --write
npx tsc --noEmit               # typecheck alone
pnpm db:migrate                # prisma migrate dev
pnpm db:seed                   # seed the curriculum graph — required, see below
pnpm db:generate               # prisma generate (also runs postinstall)
```

`pnpm db:migrate` alone is not enough to run the app. `Message.conceptId` is a
foreign key to `Concept`, so interview routes fail on insert against an unseeded
database — run `pnpm db:seed` after migrating on a fresh clone.

Node is pinned to **22.22.2** (`.nvmrc`) — Prisma 7 rejects Node 23.x. Package
manager is pnpm. `psql` is not on `$PATH`; it lives at
`/opt/homebrew/opt/postgresql@18/bin`.

`.env` needs `DATABASE_URL`, `GEMINI_API_KEY`, `LOOP_USER_EMAIL` (see
`.env.example`). Special characters in the DB password must be URL-encoded.

## Architecture

### The model seam — the one hard rule

Every LLM call goes through `getModel(role)` from `@/lib/model`. Roles
(`interviewer`, `tutor`, `evaluator`, `planner`, `grader`) map to provider+model
in `src/lib/model/routing.ts`, so swapping a model is a one-line change.

**Vendor SDKs may only be imported inside `src/lib/model/providers/`.** This is
enforced by `no-restricted-imports` in `eslint.config.mjs` — an `@google/genai`
import anywhere else fails `pnpm lint`. Add new SDKs to `VENDOR_SDK_PATTERNS` when
introducing a provider.

Routing splits by role deliberately ([[adr-0007]]): the interactive path runs on a
cheap fast model, the Evaluator on the most capable one, because evaluator score
stability is what the whole proficiency model rests on. `evaluator` currently
routes to `anthropic`/`claude-opus-5` with **no adapter built** — `getModel('evaluator')`
throws a clear error by design, and a test asserts that.

`LanguageModel` (`src/lib/model/types.ts`):

```ts
generate(opts): Promise<{ text: string; usage: TokenUsage | null }>
stream(opts): AsyncGenerator<string, TokenUsage | null>
```

Usage travels with the call that produced it — adapters hold no per-instance
mutable state, so they are safe to memoize or share across concurrent requests.
An adapter that cannot produce usable text throws `ModelResponseError` (carrying
`finishReason` / `blockReason` / `usage`) rather than returning `''`; blocked and
truncated responses are still billed, so usage is recorded even on failure.
`ModelResponseError` lives in `types.ts`, not in a provider, so route handlers can
narrow on it without crossing the lint boundary.

**Prompt caching is a requirement, not an optimisation** ([[adr-0007]]). Input
outweighs output ~30:1 because the transcript is resent every turn. Cache-stable
content (system prompt, question context) must precede volatile transcript
content — the Gemini adapter passes the system prompt as `systemInstruction`.

### Current layout

```
src/lib/model/     the seam: types, routing, providers/, index (getModel)
src/lib/db/        Prisma client singleton (globalThis-cached off production)
src/lib/auth/      getCurrentUser() single-user stub, no auth provider
src/app/api/verify route handler proving the whole path end to end
```

Schema is `User`, `Session`, `Message` only. `userId` foreign keys exist on
everything from the first migration so multi-tenancy is later a config change
rather than a refactor.

### Deliberately absent

No Inngest, no Redis, no Clerk ([[adr-0008]]). The evaluator will run as a
Postgres `ReportJob` row swept by cron. Do not add a job runner, cache layer or
auth provider without a decision that names the need — "we'll need a cache" was
explicitly rejected. Dependencies are added when something demands them.

## Conventions that carry meaning

These are semantics, not style. Getting them wrong corrupts the product's claims.

- **Unknown is not zero and not fifty.** Unassessed concepts are the common early
  state and must read as *unmeasured*, excluded from readiness averages
  ([[adr-0002]]).
- **Three session classes look alike and count differently**: normal, Practice
  (below system difficulty), partial (abandoned but evaluated). Practice and
  partial train and record but are excluded from the Readiness Verdict.
- **The system owns difficulty**, the user owns topic/length/style ([[adr-0009]]).
- **Interviews write proficiency in both directions** — a strong answer raises it.
  A strictly-negative signal was a defect in the original plan.
- **`conceptId` is constrained by a dynamic `z.enum`** over in-scope concepts, not
  a bare string ([[adr-0003]]). A comment is not a constraint.
- Sessions that fail get `SessionStatus.FAILED`, never `COMPLETED` — "finished
  successfully" and "died mid-turn" must stay distinguishable.
- Route handlers bound model calls with a timeout composed with `request.signal`,
  and never echo raw exception text to the client.

## Testing

Two tiers ([[adr-0011]]), and the split is the point:

- **Tier 1 — correctness.** Fast, deterministic, **no model calls**, every commit.
  Vitest, node environment, `src/**/*.test.ts`. Vendor SDKs and `@/lib/db` are
  mocked with `vi.mock` followed by a dynamic `await import()` of the subject.
- **Tier 2 — quality gates.** Evaluator variance (±1 across 5 runs at temperature
  0), golden transcripts, rubric anchoring. Slow and costly (~60 evaluator calls
  per run), triggered by changes to evaluation code or the routing table — not on
  every push. The Evaluator gets no unit tests; its correctness is a property of
  judgement, not code paths.

Test external behaviour through a module's public interface, never internals. The
important Tier 1 test is planner routing: seed a proficiency state with a known
weak concept, run the planner, assert that concept appears in the path — the core
feedback loop, with no model call.

Green CI is not evidence the coaching works. The only real test is recorded real
interview outcomes, and it sits at n=0.

## Comments

Comments only where genuinely necessary. Notes that must survive are prefixed
`! ` and explain a constraint invisible at the call site — see the
`AbortSignal.any` reachability note in `src/app/api/verify/route.ts` and the
`finally`-return note in `providers/gemini.ts`, both of which document real bugs
that were hit. Narrative explanation belongs in `tasks/<issue>-*.md`, not in code.

## Workflow

Branch per issue before starting work — do not implement on `main` and branch
afterwards. Write the plan to `tasks/<issue>-<name>.md` with checkboxes, then keep
a Review section recording decisions, testing evidence and discovered limitations
as work lands. `next.config.ts` sets `agentRules: false` so Next 16 does not
generate a competing `CLAUDE.md` / `AGENTS.md`.
