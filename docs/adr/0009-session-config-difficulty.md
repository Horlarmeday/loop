# 9. Session config is typed, and the system owns difficulty

Date: 2026-09-12

## Status

Accepted

## Context

`Session.config` is declared `Json` in §4 of
`docs/loop-implementation-plan.md`, holding "topic, style, length, difficulty".
Two problems sit behind that one field.

**It is unvalidated.** Every read is a cast, and a config shape written weeks
earlier can silently break the interviewer. [[adr-0003]] already establishes zod
as the validation boundary for model output; config deserves the same treatment.

**Difficulty has two owners and no tiebreak.** §7.4's setup screen lets the user
choose topic, style (`startup` / `big tech` / `tough`) and length
(quick 3-4 / standard 5-7 / deep 8+), while §2.3 adds "adaptive interviewer
difficulty (config field driven by proficiency)". The plan never says which wins.

That ambiguity undermines [[adr-0006]]. Loop is committed to issuing a readiness
verdict the user says they would believe — but if the user can select
`startup / quick / 3 questions` on a bad day, they get an easy interview, a
flattering report and a proficiency bump. A tool built to deliver an
uncomfortable verdict cannot also hand the user the difficulty dial.

Against that: sometimes a gentle session is legitimate — warming up, tired, or
trying a topic cold. Forbidding it makes the tool unpleasant to use daily, and an
avoided tool trains nobody.

## Decision

**1. `SessionConfig` becomes a zod schema, parsed on read.** The column stays
`Json` in Postgres; the type boundary is enforced in code.

**2. The system owns difficulty.** The user selects topic, length and style;
difficulty is derived from proficiency in the concepts the interview draws on.
Style remains user-selectable as a flavour preference, noting that
`tough — challenges every claim` is partly difficulty in disguise and therefore
sits *alongside* the system's difficulty choice rather than overriding it.

**3. Practice mode preserves the freedom without costing the verdict.** A user
may still run a session below the system-chosen difficulty; it is marked
`practice: true` and excluded from the Readiness Verdict. Freedom for the user,
integrity for the verdict.

**4. The Baseline Interview runs at a fixed default difficulty.** Difficulty
derives from proficiency, and at onboarding there is none — the baseline is a
measurement instrument, not an adaptive one ([[adr-0002]]).

## Consequences

**Positive**

- Config changes fail loudly at the parse boundary instead of silently
  misconfiguring an interview.
- The readiness verdict cannot be farmed by selecting easy sessions, which is
  what makes [[adr-0006]]'s "I would believe it" defensible.
- Daily use stays pleasant: an easy session is always available, just labelled.

**Negative**

- Users cannot deliberately stress-test themselves above the system's difficulty
  and have it count either, unless an explicit over-difficulty path is added.
- Difficulty derivation needs a defined function over the concepts in scope, which
  does not exist yet and is another thing to tune.
- `practice: true` introduces a second class of session that every downstream
  consumer — dashboard, trends, proficiency deltas — must handle deliberately.
