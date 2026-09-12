# Loop — Domain Context

AI interview coach with two engines sharing one proficiency memory: the **Tutor**
coaches delivery with immediate feedback, the **Interviewer** tests it under
realistic no-feedback conditions. See `docs/loop-implementation-plan.md` for the
implementation plan and `docs/adr/` for decisions that revise it.

## Positioning

**Product, user is customer #1.** Built to scratch the author's own interview-prep
need first, but architected so a second customer is a config/seeding change rather
than a refactor. Practically: `userId` foreign keys everywhere from day one;
auth deferred (single-user stub) until multi-tenancy is actually needed;
curriculum is data, not code. Dependencies are added when something demands them,
not in advance — Phase 1 is Postgres and two model providers, nothing else
([[adr-0008]]).

## Glossary

### Concept
A single teachable idea and the atomic unit of the proficiency model — e.g.
`cache-invalidation`. Has a `summary` (1-2 sentences, the teaching seed), a set of
`dependsOn` concepts that must precede it, and an `interviewW` weight. Every
proficiency score, report gap, and review item references a Concept id. This is
the bridge between the Tutor and the Interviewer.

### Curriculum (hybrid, [[adr-0001]])
The concept graph is **authored** by hand (ids, dependencies, summaries — the
skeleton and its taste). The quiz and interview **questions** are **generated** by
an LLM from each node's summary, then cached. Neither purely hand-written content
nor fully runtime-improvised.

### Topic
A named cluster of Concepts forming one interview surface — `system-design`,
`frontend-internals`, `postgres`, `behavioral`. The unit a user selects at
onboarding and the unit the dashboard reports readiness against.

### Proficiency ([[adr-0002]])
A per-user, per-Concept score (0-100) plus an `assessed` flag and
spaced-repetition state (SM-2: reps, easeFactor, intervalDays, nextReviewAt).
Moves proportionally — a fraction of the distance to the bound, so gains are easy
at 50 and hard at 85 — scaled by evidence strength and halved for unapproved
Questions. Written by tutor quiz outcomes and by interview Reports **in both
directions**. Drives the next lesson path and the review queue.

### Assessed
Whether a user's proficiency in a Concept has ever been measured. Unassessed
concepts are **unknown**, not 50: they are excluded from readiness averages and
from lesson-path ordering. The Baseline Interview is what marks concepts assessed.

### Session
One continuous interaction of a single type — LESSON or INTERVIEW. Owns its
transcript (Messages) and, for interviews, exactly one Report.

### Report
The output of the Evaluator, produced **once** per completed interview Session
(never per message). Scores four dimensions 1-10 and maps both **strengths and
weaknesses** to real Concept ids — that concept-level mapping, in both
directions, is what feeds the proficiency model.

### Gap
A weakness in a Report, bound to a Concept id with a severity (low/medium/high).
Gaps are the interview engine's write path into the shared memory.

### Question
A single quiz or interview prompt bound to one Concept, with a model answer and a
difficulty (1-5). Lives in the database, not in source. Carries `source`
("generated" | "authored") and an `approved` flag: sessions draw approved
Questions, falling back to unapproved ones only when a Concept has none. A
proficiency delta derived from an unapproved Question counts at half weight.

### Exposure
The record that a given user has already been asked a given Question. Prevents
repeats, which would otherwise inflate scores by testing recall instead of
reasoning — a real risk for a daily user of a small question pool.

### Baseline Interview
A short interview run at onboarding whose purpose is measurement, not training:
it marks Concepts `assessed` and seeds their initial scores, replacing the
fiction that everyone starts at 50. Ships in Phase 1 — the dashboard and lesson
planner have no usable signal without it.

### Evaluator ([[adr-0003]])
The single LLM pass that turns a completed interview transcript into a Report.
Runs once per Session, never per message. Its concept references are constrained
to real Concept ids at the schema level, its score stability is gated in CI
(±1 across 5 runs at temperature 0), and its judgement is checked against golden
transcripts and against user feedback on each Report.

### Golden Transcript
A fixed interview transcript of known quality — strong, mediocre, or weak — used
to assert that the Evaluator ranks and bands answers correctly. The regression
gate on any prompt change.

### Articulation
The skill Loop primarily trains: explaining a known Concept the way an
interviewer needs to hear it — inside ~90 seconds, tradeoffs named unprompted.
Distinct from knowing the concept. The Tutor drills articulation when proficiency
is already decent and falls back to teaching when it is not ([[adr-0004]]).

### Readiness Verdict ([[adr-0006]])
An explicit pass / not-ready call for a Topic against a **named external bar**
("a senior system design loop at a big tech company"), with the blocking reason
attached — not a percentage. Calibrated against a rubric derived from real
interview bars, and falsified against real interview outcomes when the user sits
one. Loop errs toward "not ready": a false "ready" is the harmful direction.

### Real Interview Outcome
The result of an actual interview the user sat, recorded against Loop's standing
Readiness Verdict. The only external ground truth in the system, and what turns
a verdict from an opinion into a claim with a hit rate.

### Model Role ([[adr-0007]])
The seam through which every LLM call is routed — `interviewer`, `evaluator`,
`tutor`, `planner`, `grader`. Roles are bound to providers by capability and
judgement bar, not by one house provider: the interactive path (interviewer,
voice) runs on a fast cheap model, the Evaluator on the most capable available.
Swapping a role is a one-line change to the routing table.

### Session Config ([[adr-0009]])
The typed (zod-parsed) settings a Session runs under: topic, length and style are
the user's to choose; **difficulty is the system's**, derived from proficiency in
the concepts in scope. A session run below system difficulty is allowed but
marked Practice.

### Practice
A Session deliberately run below the system-chosen difficulty. It trains and it
records, but it is excluded from the Readiness Verdict — so an easy session stays
practice rather than becoming evidence.

### Abandoned ([[adr-0010]])
A Session left incomplete — swept after 3 minutes of transport loss (voice) or 30
minutes of silence (text). With at least 3 substantive answers it is still
evaluated, producing a `partial` Report that updates proficiency but is excluded
from the Readiness Verdict. Voice sessions are resumable within the window; a
deliberate walk-away is not.

### Quality Gate ([[adr-0011]])
The slow, model-dependent checks that test whether Loop's *judgement* is sound —
evaluator variance, Golden Transcript ranking, rubric anchoring — as distinct
from the fast correctness tests that check the machinery runs. Triggered by
changes to evaluation code or model routing, not by every commit.

### The Ten-Session Review ([[adr-0012]])
The project's stated stopping condition. After ten real interview sessions, the
author records whether Loop taught anything that would not have been learned
otherwise. A "no" means stop — not add features.

### DESIGN.md ([[adr-0013]])
The UI constraints document, paired with this one. Carries the semantics the
decisions impose on the interface — unknown rendered as unmeasured rather than
zero, the Readiness Verdict shown with its calibration caveat, Practice and
partial sessions visibly distinct, and an interview screen whose near-emptiness
must read as focus rather than as a dead page.
