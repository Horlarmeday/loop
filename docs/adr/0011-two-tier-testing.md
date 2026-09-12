# 11. Two-tier testing: correctness in CI, quality gates on demand

Date: 2026-09-12

## Status

Accepted

## Context

§11 of `docs/loop-implementation-plan.md` specifies unit tests (SM-2 math,
proficiency updates, state machine transitions, routing, zod schemas), contract
tests per `LanguageModel` adapter, prompt evals tracking dimension variance, and
Playwright e2e for the happy paths.

Every item tests that the machinery functions. None tests the product's claim,
which is that the user will be better prepared. A suite of this shape can be
fully green against a product that teaches nothing.

Decisions taken earlier in this session already introduced the real tests without
naming them as such: golden transcripts, the +/-1 variance gate and report
feedback capture ([[adr-0003]]), and real interview outcomes ([[adr-0006]]).

Two gaps remained. The **curriculum graph is never validated** — nothing checks
for cycles, orphan nodes, cross-topic dependencies, or concepts unreachable from
any root — and a malformed graph corrupts lesson ordering silently. And **the
core loop is never tested end to end**: Playwright proves the interview screen
renders, not that a user with a known weak concept gets routed to it, which is
the behaviour §1 calls the product's moat.

There is also a cost problem. [[adr-0003]]'s variance gate costs 5 evaluator
calls per gated transcript; at 3 transcripts across 4 topics that is 60 evaluator
calls per full run, roughly $15 at [[adr-0007]]'s Opus 5 rate. Acceptable
occasionally, absurd per-commit. Mixing these with unit tests means either CI is
slow and expensive, or the quality gates quietly stop running.

## Decision

**Split the suite into two tiers.**

**Tier 1 — Correctness.** Fast, deterministic, no LLM calls, runs on every
commit:

- Curriculum graph well-formedness: no cycles, no orphans, dependencies resolve
  within scope, every concept reachable.
- SM-2 math and the quality mapping ([[adr-0002]]).
- Proficiency delta functions, including the half-weight rule ([[adr-0001]]).
- State machine transitions, including abandonment and resumption
  ([[adr-0010]]).
- `SessionConfig` parsing ([[adr-0009]]) and all zod schemas.
- **Planner routing**: seed a proficiency state with a known weak concept, run
  the planner, assert the weak concept appears in the resulting path. This tests
  the core loop without a single model call.
- `LanguageModel` adapter contract tests, including the CLI adapter
  ([[adr-0007]]).

**Tier 2 — Quality gates.** Slow, costly, model-dependent, run deliberately:

- Evaluator score variance, +/-1 across 5 runs at temperature 0.
- Golden transcript ranking and banding.
- Rubric anchoring checks.

**Trigger for Tier 2:** any change under `domain/evaluation/*` or to the model
routing table, plus manual invocation. Not on every push.

**Stated honestly:** whether Loop actually improves interview performance has
exactly one real test — [[adr-0006]]'s real interview outcomes — and it sits at
n=0 for months. Everything above is a proxy. Green CI is not evidence that the
coaching works, and this is recorded so it is not mistaken for it.

## Consequences

**Positive**

- CI stays fast and free while the expensive gates still exist and have a defined
  trigger.
- The core feedback loop becomes testable deterministically, with no model call.
- Graph validation closes a silent-corruption path that nothing currently checks.

**Negative**

- Tier 2 not running per-commit means an evaluator regression can land and sit
  undetected until the next triggered run.
- The trigger is path-based and therefore fragile: a prompt change made outside
  `domain/evaluation/*` bypasses the gate.
- Golden transcripts need maintaining as the curriculum grows, and a stale
  transcript set gives false confidence.
- The product's central claim remains unmeasured for months, and no amount of
  test engineering changes that.
