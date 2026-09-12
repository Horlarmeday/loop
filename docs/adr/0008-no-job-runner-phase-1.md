# 8. No Inngest, no Redis: a Postgres job row in Phase 1

Date: 2026-09-12

## Status

Accepted

## Context

§2 of `docs/loop-implementation-plan.md` commits the stack to Inngest for
background jobs, Redis (Upstash) for "cache / session state", and Clerk for auth —
three managed services before a single interview has been run.

Examining what each actually does in Phase 1, after the decisions taken in this
session:

- **The daily spaced-repetition scheduler** has nothing to schedule: [[adr-0002]]
  deferred SM-2 to Phase 2.
- **The evaluator pass** is one background call per completed interview — perhaps
  once a day at the intended usage. It must survive the request ending and retry
  on failure. That is the entirety of the requirement.
- **Redis "session state"** is never defined in the plan. Sessions already persist
  to Postgres (`Session`, `Message`); interview state machine data belongs on the
  session row. [[adr-0007]] identified prompt caching — provider-side, not Redis —
  as the actual performance lever.
- **Clerk** was already deferred to a single-user stub by the positioning
  decision recorded in `CONTEXT.md`.

So Inngest would run one job type and Redis would have no defined purpose, while
both sit in the critical path during the riskiest phase of the project
([[adr-0005]] put the voice integration in Phase 1).

## Decision

**Drop Inngest and Redis from Phase 1. Keep Postgres.**

The evaluator runs as a `ReportJob` row: written `PENDING` when an interview
ends, picked up, retried on failure, marked done or failed. Roughly 40 lines,
debuggable locally, identical behaviour on a laptop and on Vercel, and no webhook
signing or vendor dashboard to learn. §10's required failure handling — one retry
with the validation error injected, then mark failed and keep the transcript — is
more direct to express in an owned loop than in a third party's retry semantics.

**Triggering:** the request that ends the interview starts the work after
responding, with a **Vercel Cron sweep** as the safety net for rows left `PENDING`
by a crash or timeout. One cron entry, no new vendor.

Vercel's function execution limit was considered and judged not a real constraint
for a single evaluator call over a ~100K-token transcript.

**Redis is cut entirely** until something names a purpose for it. "We will need a
cache" is an unjustified dependency; the plan never said what it would cache.

**Inngest is reconsidered in Phase 2**, when SM-2 ships and the scheduler has
actual work, and when concurrency is real. Adding it then costs about a day.

## Consequences

**Positive**

- Three fewer moving parts during the phase that already carries the hardest
  integration.
- Local development matches production; no webhook tunnelling to run an
  interview end-to-end.
- Retry and failure semantics for the evaluator are owned and explicit, which
  matters because [[adr-0003]] makes that path's correctness load-bearing.

**Negative**

- The trigger path is hand-rolled, so an interview that ends during a deploy or a
  crash relies on the cron sweep rather than a managed queue's guarantees.
- A polled sweep adds latency between interview end and report availability
  compared with an event-driven runner.
- Concurrency is unhandled by design; two simultaneous interviews are not a
  Phase 1 scenario but would need care before they are.
- If Phase 2 brings Inngest back, the hand-rolled job path is rewritten rather
  than extended — accepted as a deliberate trade against carrying it now.
