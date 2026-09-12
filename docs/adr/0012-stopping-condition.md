# 12. A stated stopping condition

Date: 2026-09-12

## Status

Accepted

## Context

Every decision in this series assumes Loop gets built. None addresses the risk
that building an interview preparation tool substitutes for doing interview
preparation — the author is a candidate first and the product's only user, and
there is no stated condition under which the project would be parked.

[[adr-0005]] supplies a partial answer by making "I used Loop to prepare for a
real interview" the week-3 milestone, replacing the absent deadline. That
addresses *pace*, not *worth*.

Three plausible ends were considered. The author gets a job, at which point the
question is whether Loop continues as a product or stops. Voice overruns
[[adr-0005]]'s two-week ceiling and the text-only fallback proves uninspiring.
Or — most likely, and hardest to admit — ten real sessions in, the reports say
nothing the author did not already know. That last one arrives after
considerable investment, which is precisely when sunk cost argues loudest for
adding features instead of stopping.

## Decision

**After ten real interview sessions, write down whether Loop taught anything that
would not have been learned otherwise.**

A "no" is the stopping signal. It is not a prompt to add features, extend the
curriculum, or try another model — those are the moves that convert a clear
answer into another six weeks.

The preceding ADRs are written so that stopping stays cheap: no vendor lock-in
([[adr-0007]] routes through a seam), no auth system to unwind
([[adr-0008]] deferred Clerk, Inngest and Redis), no half-built intelligence
layer ([[adr-0002]] deferred SM-2), and a curriculum that is data rather than
code ([[adr-0001]]).

## Consequences

**Positive**

- The project has an explicit exit, decided while disinterested rather than while
  invested.
- The review lands at ten sessions — late enough for real signal, early enough
  that the sunk cost is weeks rather than months.
- Deferred dependencies mean abandonment costs little beyond the time already
  spent.

**Negative**

- Ten sessions is a small sample, and a genuinely useful tool could plausibly
  fail to prove itself that early.
- "Taught me something I would not have learned otherwise" is a judgement call by
  the person most motivated to answer yes.
- Nothing enforces the review actually happening.
