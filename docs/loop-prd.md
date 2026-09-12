# PRD — Loop

> Authoritative sources: `CONTEXT.md` (domain language), `DESIGN.md` (UI
> constraints), `docs/adr/0001`–`0013` (decisions).
> `docs/loop-implementation-plan.md` is **historical** and contradicted in ~8
> places — treat the ADRs as the source of truth wherever they disagree.

## Problem Statement

I am a senior fullstack engineer preparing for Senior Fullstack Engineer
interviews. I already know most of the material. What I lack is the ability to
**articulate a concept under pressure in about ninety seconds, naming tradeoffs
unprompted** — and nothing I have trains that.

Existing tools evaluate; they do not train. They also do not remember: each
session starts cold, so nothing routes me toward the things I am actually bad at,
and nothing tells me whether I am ready. I can read endlessly and still fail an
interview for reasons no article will name.

Worst of all, I cannot tell the difference between a topic I have never been
measured on and a topic I am mediocre at. Both feel the same from the inside.

## Solution

Loop is an AI interview coach with two engines sharing one memory.

The **Interviewer** runs realistic mock interviews by voice — one question at a
time, probing follow-ups, no feedback whatsoever during the session. The
**Evaluator** then reads the transcript once and produces a Report that maps
strengths and gaps to specific Concepts. Those concept-level writes update a
**Proficiency** model, which decides what I am drilled on next and drives an
explicit **Readiness Verdict** against a named external bar.

The **Tutor** coaches delivery with immediate feedback, branching on proficiency:
it asks me to articulate a concept the way I would to an interviewer when I
already know it, and falls back to teaching when I do not.

Loop is voice-first because voice is the only mode that tests the actual skill —
typing lets me edit, pause and re-read, none of which a real interview permits.

Loop is willing to tell me I am not ready, and records whether it was right.

## User Stories

### Onboarding and baseline

1. As a candidate, I want to select the topics I am preparing for, so that the
   dashboard and baseline cover the right ground. (Note: **active topics**, not a
   target role — the curriculum is authored per-role and nothing reads a stored
   role string, so `targetRole` is either removed from the schema or made honest.
   A field that looks like a feature in the schema and is unused in the code is a
   lie.)
2. As a candidate, I want a short baseline interview at onboarding, so that my
   initial proficiency reflects what I actually know rather than a default.
3. As a candidate, I want concepts I have never been measured on to read as
   **unknown** rather than as a middling score, so that I am not misled about
   where I stand.
4. As a candidate, I want the baseline interview to run at a fixed sensible
   difficulty, so that a measurement instrument is not itself adapting while it
   measures.
5. As a candidate, I want to start using Loop without creating an account, so
   that nothing stands between me and my first session.

### Running an interview

6. As a candidate, I want to choose topic, length and style before an interview,
   so that the session matches the kind of interview I am preparing for.
7. As a candidate, I want the system to choose the difficulty, so that I cannot
   flatter my own readiness score by picking easy sessions.
8. As a candidate, I want to run an easier session when I am tired or trying a
   topic cold, so that the tool stays pleasant to use daily.
9. As a candidate, I want those easier sessions marked as **Practice** and
   excluded from my readiness verdict, so that convenience does not corrupt the
   verdict.
10. As a candidate, I want to conduct the interview by voice, so that I train
    speaking under pressure rather than typing with time to edit.
11. As a candidate, I want a deliberate short pause before the interviewer
    responds, so that it reads as considered rather than mechanical.
12. As a candidate, I want to interrupt the interviewer mid-sentence, so that the
    conversation feels real.
13. As a candidate, I want the interviewer to probe my answers with follow-ups
    until my depth is exhausted, so that the session finds my actual edge.
14. As a candidate, I want no feedback, hints or correctness signals during the
    interview, so that the conditions match a real interview.
15. As a candidate, I want a visible indication that the system is listening, so
    that silence does not leave me wondering whether it is broken.
16. As a candidate, I want the live transcript hidden by default, so that I am
    not tempted to self-correct by reading my own words.
17. As a candidate, I want to reveal the transcript if I choose, so that I have
    the option when I need it.
18. As a candidate, I want to end the session at any point with an obvious
    control, so that I am never trapped in an interview.
19. As a candidate, I want the session to continue in text if the voice provider
    fails mid-interview, so that an outage never destroys a session.

### Interruptions and recovery

20. As a candidate, I want a dropped voice connection to be resumable for a few
    minutes, so that a network blip does not cost me the session.
21. As a candidate, I want a session I deliberately ended to stay ended, so that
    the simulation stays honest about stopping.
22. As a candidate, I want to see plainly whether a session can still be resumed,
    so that I am not guessing.
23. As a candidate, I want an abandoned session with enough substance still
    evaluated, so that real evidence is not discarded for lack of a tidy ending.
24. As a candidate, I want partially-evaluated sessions marked as such and
    excluded from my verdict, so that thinner evidence is not treated as full
    evidence.
25. As a candidate, I want a session interrupted by a crash or deploy to be swept
    up and processed anyway, so that nothing silently disappears.

### Reports and feedback

26. As a candidate, I want a report after every completed interview, so that the
    session produces something I can act on.
27. As a candidate, I want the report to lead with a single specific takeaway, so
    that I know what to fix rather than only where I stand.
28. As a candidate, I want to see a model answer, so that I know what a strong
    response to that question sounds like.
29. As a candidate, I want dimension scores shown plainly and unsoftened, so that
    I can trust the instrument.
30. As a candidate, I want every gap tied to a specific Concept, so that a
    weakness becomes something drillable rather than a vague comment.
31. As a candidate, I want each gap to link directly to a drill, so that reading
    about a weakness is one click from addressing it.
32. As a candidate, I want a strong answer to raise my proficiency, so that
    interviews can improve my standing rather than only damage it.
33. As a candidate, I want to mark a report as wrong when I disagree with it, so
    that my judgement is captured rather than lost.
34. As a candidate, I want my transcript preserved even when report generation
    fails, so that a bad model run never costs me the session.

### Learning and drills

35. As a candidate, I want to be asked to explain a concept as I would to an
    interviewer when I already know it, so that I train articulation rather than
    re-confirm knowledge.
36. As a candidate, I want to be taught the concept when I genuinely do not know
    it, so that the tutor is useful across the whole range.
37. As a candidate, I want a critique of how I articulated something — what I
    missed, what a senior would have named, what to cut — so that my delivery
    improves.
38. As a candidate, I want the tutor to move on rather than lecture when I am
    still shaky, so that sessions stay short and I come back.
39. As a candidate, I want lesson paths to respect concept dependencies, so that
    I am not taught something before its prerequisites.
40. As a candidate, I want my next lesson to target my lowest-scoring assessed
    concepts, so that time goes where the weakness is.
41. As a candidate, I want never to be asked the same question twice, so that I
    am tested on reasoning rather than recall.

### Dashboard and readiness

42. As a candidate, I want the landing page to tell me what to do right now, so
    that opening Loop never requires a decision.
43. As a candidate, I want a quiet readiness line per topic including "not yet
    measured", so that I am never surprised by my own state.
44. As a candidate, I want a score trend per topic, so that I can see whether I am
    actually improving.
45. As a candidate, I want the trend to show regression as plainly as progress,
    so that the number is worth trusting.
46. As a candidate, I want my full proficiency map available behind a click, so
    that detail is there without dominating the page.
47. As a candidate, I want an explicit pass / not-ready verdict against a named
    external bar, so that I get an answer rather than a percentage.
48. As a candidate, I want the verdict to state the specific blocking reason, so
    that it is actionable.
49. As a candidate, I want the verdict labelled uncalibrated with its sample size
    while evidence is thin, so that I know how much to trust it.
50. As a candidate, I want the verdict to err toward "not ready", so that its
    errors fall on the safe side.
51. As a candidate, I want to record the outcome of a real interview I sat, so
    that Loop's predictions can be checked against reality.
52. As a candidate, I want to see Loop's prediction accuracy over time, so that
    the verdict becomes a claim with a track record.

### Review

53. As a candidate, I want a queue of concepts due for review, so that I do not
    have to decide what to revisit.
54. As a candidate, I want quick drills rather than full sessions for review
    items, so that reviewing is low-friction.
55. As a candidate, I want review scheduling to spread over time as I improve, so
    that I am not re-drilled on things I have mastered.

### Cost, operation, trust

56. As a candidate, I want a per-session and per-day cost cap, so that a runaway
    loop cannot produce a surprising bill.
57. As a candidate, I want cost per session visible, so that I understand what I
    am spending.
58. As a candidate, I want the evaluator to be swappable by configuration, so
    that I can move to a better or cheaper model without a rewrite.
59. As a candidate, I want prompt-injection attempts in my own answers to fail, so
    that the interviewer cannot be talked into giving away answers.
60. As a candidate, I want the app to be dark by default and comfortable at night,
    so that it fits when I actually prepare.
61. As a candidate, I want the interface to feel calm and uncluttered, so that I
    open it daily rather than avoiding it.

## Implementation Decisions

### Modules

Eight modules, sliced so that the decision-bearing logic is pure and testable
without a model call.

**Curriculum graph** — `getPath(topic, proficiencies)`, `validate(graph)`.
Concept nodes, `dependsOn` edges, ordering and path selection. `validate` checks
well-formedness: no cycles, no orphans, dependencies resolve in scope, every
concept reachable. Pure.

**Proficiency** — `applyQuizOutcome`, `applyReportOutcome`, `readiness(topic)`.
Owns scoring arithmetic: proportional deltas, the half-weight rule for unapproved
questions, `assessed` state, bidirectional interview writes. Pure, no I/O.

**Question store** — `getQuestion(conceptId, kind, userId)`. Hides the approval
gate, exposure tracking, lazy generation fallback and caching behind one call.

**Interview machine** — `next(state, event) → state`. ASKING / ANSWERED /
PROBING* / SCORING plus abandonment, resumption and partial-evaluation
thresholds. Pure reducer.

**Evaluator** — `evaluate(transcript, conceptsInScope) → Report`. Dynamic
`z.enum` over in-scope concept ids, one retry with the validation error injected,
drop-and-log for unmatched ids. All the fragility behind one function.

**Verdict** — `verdict(topic, proficiencies, outcomes) → Verdict`. Named bar,
calibration state, sample size, session-class exclusions. Kept separate from
Proficiency so its bias and calibration rules are testable in isolation.

**LanguageModel seam** — `getModel(role)`. Role-based routing; vendor SDKs
confined to provider adapters. Adds a CLI adapter used only for offline batch.

**Job runner** — `enqueue`, `sweep`. Postgres-backed.

### Architecture

- **Curriculum is data, not code.** The concept graph is authored by hand (ids,
  dependencies, summaries, weights) and seeded into the database. Questions are
  LLM-generated from node summaries, cached in a first-class `Question` table
  with `kind`, `difficulty`, `source` and `approved`.
- **Question generation is build-time with lazy fallback.** A seeding script
  pre-generates for shipped topics; an unseeded concept generates on first use.
  Sessions draw unapproved questions only when no approved one exists, and any
  proficiency delta from an unapproved question applies at half weight.
- **Provider routing splits by role.** Interviewer and voice run on a fast, cheap
  model from a provider that also offers realtime speech-to-speech; the Evaluator
  defaults to the most capable model available, switchable via the routing table.
  Downgrading the evaluator is permitted only if the quality gate still passes.
- **Runtime inference uses HTTP APIs.** Local coding-agent CLIs are used for
  offline batch only (question generation, eval runs, seeding) — they cannot be
  deployed, lose streaming and structured output, and add spawn latency.
- **Prompt caching is a requirement, not an optimisation.** Input outweighs
  output roughly 30:1 because the transcript is resent each turn. Cache-stable
  content (system prompt, question context) must precede volatile transcript
  content from the first implementation.
- **No Inngest, no Redis, no Clerk in the first phase.** The evaluator runs as a
  Postgres job row, triggered by the request that ends the interview with a cron
  sweep as safety net. Auth is a single-user stub. `userId` foreign keys exist
  from the first migration so multi-tenancy is a config change, not a refactor.
- **Voice ships in the first phase**, built against the voice seam from the first
  commit, with text over the same persona as the fallback path. If voice is not
  working by end of week 3, work stops to fix it, with a hard two-week ceiling;
  past that, text ships and the decision is formally superseded rather than
  silently ignored.

### Schema

Beyond the original sketch:

- `Question` — id, conceptId, kind (QUIZ | INTERVIEW), prompt, modelAnswer,
  difficulty, source, approved.
- `UserQuestionExposure` — userId, questionId, lastSeenAt. Prevents repeats.
- `UserConceptProficiency` gains `assessed: Boolean`. SM-2 columns (`reps`,
  `easeFactor`, `intervalDays`, `nextReviewAt`) are kept from the first migration
  although the scheduler ships later.
- `Session` gains `practice: Boolean` and resumption state; `Report` gains
  `partial: Boolean` and user feedback (verdict agreement plus optional note).
- `RealInterviewOutcome` — the result of an actual interview, recorded against
  the standing verdict.
- `ReportJob` — sessionId, status, attempts. Replaces the external job runner.
- `Session.config` stays a JSON column but is parsed through a `SessionConfig`
  zod schema on every read.

### Scoring

Proficiency moves a fraction of the distance to the bound rather than a flat
step — `score += (100 - score) * k` on a positive outcome, `score -= score * k`
on a negative one — with `k` scaled by evidence strength and halved for
unapproved questions. Gains are easy at 50 and hard at 85, which removes the
incentive to farm easy quizzes.

The SM-2 quality mapping, when the scheduler ships:

| Outcome | Quality |
|---|---|
| Quiz correct, first try | 5 |
| Quiz correct after re-explain | 3 |
| Quiz wrong | 1 |
| Interview gap, low severity | 3 |
| Interview gap, medium severity | 2 |
| Interview gap, high severity | 1 |

### Session lifecycle

| Mode | Abandonment window | Measured from |
|---|---|---|
| Voice | 3 minutes | transport loss |
| Text | 30 minutes | last message |

Abandoned sessions with at least three substantive answers are evaluated and
produce a `partial` Report. Voice sessions are resumable within the window
regardless of cause — a drop and a walk-away are indistinguishable for the first
three minutes, and guessing wrong in the punishing direction is worse. A session
deliberately ended is not resumable.

### UI

`DESIGN.md` is the brief. Load-bearing points: instrument shell with warmth only
inside the dialogue; dark-first with charts designed for dark rather than
inverted; a next-action landing page with an honest return mechanism (trend and
queue, never streaks or badges); a focused dark interview room with transcript
hidden by default; a report ordered takeaway → model answer → scores → gaps, with
every gap linked to a drill.

UI is designed up front in Open Design, exported as HTML/CSS and transformed into
Next.js by a coding agent. Behaviour remains ordinary implementation work.

## Testing Decisions

A good test here asserts external behaviour through a module's public interface —
given this proficiency state, this path; given this transcript, this report shape
— and never reaches into internals. Tests that assert on intermediate state or
private structure will break on every refactor and are not worth writing.

The suite splits in two, because mixing the tiers means either CI is slow and
expensive or the quality gates quietly stop running.

**Tier 1 — Correctness.** Fast, deterministic, no model calls, every commit.

Fully tested:

- **Curriculum graph** — well-formedness (cycles, orphans, unresolved
  dependencies, unreachable concepts) and path selection given a proficiency
  state.
- **Proficiency** — proportional deltas at range boundaries, the half-weight
  rule, assessed transitions, bidirectional interview writes, readiness averages
  excluding unassessed concepts.
- **Interview machine** — every transition including abandonment thresholds,
  resumption eligibility, and the three-substantive-answer partial rule.
- **Verdict** — bar evaluation, calibration labelling, sample-size reporting, and
  exclusion of practice and partial sessions.

Lighter integration coverage:

- **Question store** — approval gate precedence, exposure filtering, lazy
  generation fallback.
- **Job runner** — enqueue, retry, sweep of orphaned rows.

Also in Tier 1: `SessionConfig` and all zod schema parsing, and a shared contract
suite every `LanguageModel` adapter must pass, including the CLI adapter.

**The planner routing test is the important one.** Seed a proficiency state with a
known weak concept, run the planner, assert the weak concept appears in the
resulting path. This exercises the core feedback loop — the thing the product
claims as its value — with no model call at all.

**Tier 2 — Quality gates.** Slow, costly, model-dependent, run deliberately.

- Evaluator score variance: ±1 across 5 runs at temperature 0. This is expected
  to fail initially against an unanchored rubric; the fix is concrete rubric
  anchors, never a looser threshold.
- Golden transcripts: three per topic at known quality (strong, mediocre, weak),
  asserting correct ranking and banding.
- Rubric anchoring checks.

Triggered by changes to evaluation code or the model routing table, plus manual
invocation — not on every push, because a full run costs roughly sixty evaluator
calls.

**The Evaluator gets no unit tests**, only Tier-2 gates. Its correctness is a
property of judgement, not of code paths.

**Stated honestly:** whether Loop improves real interview performance has exactly
one test — recorded real interview outcomes — and it sits at n=0 for months.
Everything above is a proxy, and green CI is not evidence that the coaching
works.

## Out of Scope

- Mobile apps; responsive web only.
- Multiplayer or human-to-human mock interviews.
- Company-specific question banks.
- Payments and subscription tiers.
- Multi-tenancy beyond `userId` foreign keys; no auth provider in the first
  phase.
- Input sanitisation, rate limiting, and anything modelling the user as hostile.
  With a single user these are not real threats. What *is* real is **persona
  robustness** — the interviewer must never answer a question the candidate asks
  ("is it write-through or write-behind?" is a legitimate answer containing a
  question, and will happen constantly without anyone attacking anything), and
  interviewer output must not contain solution content before the report. Both
  are core interview behaviour and ship with the interview state machine rather
  than as security work.
- SM-2 scheduling and the review queue in the first phase — schema columns exist,
  the scheduler ships later.
- The Tutor engine in the first phase; the Interviewer, Evaluator and Report come
  first.
- An external job runner and a cache layer until something demands them.
- An approval-queue **UI**; approval ships as a CLI script alongside question
  generation. Shipping the gate without a path through it would leave every
  concept unapproved, which silently makes the half-weight proficiency rule the
  permanent default rather than a rare fallback. An in-session "flag this
  question" control is the better long-term instrument — a bad question is spotted
  far more reliably while being asked it than while skimming a list — and is
  deferred.
- Generated curricula for arbitrary target roles.

## Further Notes

**The milestone replaces the deadline.** There is no interview date, so the
forcing function is "I used Loop to prepare for a real interview", targeted at
week 3. Everything beyond the interviewer, evaluator, report and voice is
deferred until ten real sessions have happened, on the grounds that ten sessions
will teach more about what Loop should be than six weeks of hypothesised
features.

**There is a stated stopping condition.** After ten real sessions, the question is
whether Loop taught anything that would not have been learned otherwise. A "no"
means stop — not add features. The architecture is deliberately cheap to abandon:
no vendor lock-in, no auth system, no half-built intelligence layer.

**Two defects in the original plan were the origin of several decisions here.**
Interviews were a strictly negative signal, so the dashboard could only trend
downward as the user improved. And `conceptId` was typed as a bare string with a
comment asserting it must be a real id — a comment is not a constraint, and
hallucinated ids would have written proficiency rows for concepts that do not
exist.

**Cost was investigated and is not a constraint** at this usage — a full interview
plus evaluation runs between roughly nine cents and sixty-one cents depending on
model. The original plan's premise that provider choice was a cost decision was
wrong; the real lever is prompt caching, and the evaluator should be chosen on
judgement quality rather than price.

**Publishing:** no issue tracker or label vocabulary is configured for this
project, and the repository is not under version control. This PRD is written to
`docs/loop-prd.md`; publishing it and applying the `ready-for-agent` label needs a
tracker to be set up first.
