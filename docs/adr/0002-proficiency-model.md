# 2. Proficiency scoring: assessed state, proportional deltas, deferred SM-2

Date: 2026-09-12

## Status

Accepted

## Context

§6.5 of `docs/loop-implementation-plan.md` specified the proficiency model as
settled: every concept starts at 50, quiz correct is +5 and wrong is -5, report
gaps are -20/-10/-5 by severity, and SM-2 runs on top with "quality 0-5 from
quiz/interview outcome". Four problems surfaced under review.

**Flat start of 50 pollutes every downstream consumer.** The dashboard renders
"readiness per topic (proficiency avg)" (§7), so on day one every topic reads 50%
ready for concepts the user has never touched — for a senior engineer whose real
proficiency ranges from ~30 to ~80 by concept, that number is noise. Worse, the
lesson planner (§1.4) picks "lowest-scoring unreviewed concepts", and with every
score tied at 50 that selection is arbitrary ordering rather than pedagogy.

**Flat ±5 deltas make score a function of volume, not skill.** Quizzes are
frequent and interviews are rare, so ten easy correct answers (+50) swamp a
high-severity interview gap (-20). Scores drift upward with usage regardless of
improvement.

**SM-2 is designed for a different unit of knowledge.** It schedules flashcard
recall — atomic facts, binary outcome, self-graded quality. Loop's units are
concepts demonstrated through multi-turn reasoning. The plan never defined the
"quality 0-5 from quiz/interview outcome" mapping, which is the crux of applying
it at all, and §11's promised "SM-2 math" unit tests cannot exist without it.

**Interviews were a strictly negative signal.** §6.5 lists only gap penalties.
Strong interview performance on a concept moved nothing, so the dashboard trend
could only fall as the user improved. This is a defect, not a preference.

## Decision

**1. Add explicit `assessed` state.** `UserConceptProficiency` gains
`assessed: Boolean @default(false)`. Unassessed concepts are excluded from
readiness averages and render as "unknown" rather than 50. The baseline interview
(§2.6) is what marks concepts assessed, and therefore **moves from Phase 2 into
Phase 1** — without it the dashboard and lesson planner have nothing to work from
on day one.

**2. Proportional deltas, replacing flat ±5.** Score moves a fraction of the
remaining distance toward the relevant bound:

- correct: `score += (100 - score) * k`
- wrong:   `score -= score * k`

with `k` scaled by evidence strength (quiz outcomes small, interview outcomes
larger) and halved for unapproved questions per [[adr-0001]]. Gains are easy at
50 and hard at 85, which matches how proficiency behaves and removes the
incentive to farm easy quizzes.

**3. Interview outcomes write in both directions.** A concept demonstrated well
in an interview raises proficiency; a gap lowers it by severity. This requires
the evaluator to report concept-level strengths, not only gaps — a change to
`ReportSchema`.

**4. SM-2 stays in the schema, ships in Phase 2.** The columns (`reps`,
`easeFactor`, `intervalDays`, `nextReviewAt`) are kept from the first migration
because adding them later is a migration and keeping them costs nothing. The
scheduler itself is deferred: in Phase 1 the review queue is "lowest-scoring
assessed concepts", roughly five lines, which for a single user over a small
concept set produces a near-identical queue to SM-2 at a fraction of the
complexity. Spaced repetition only pays out over months of history.

When SM-2 does ship, the quality mapping is defined explicitly as a pure,
unit-tested function:

| Outcome | Quality |
|---|---|
| Quiz correct, first try | 5 |
| Quiz correct after re-explain | 3 |
| Quiz wrong | 1 |
| Interview gap, low severity | 3 |
| Interview gap, medium severity | 2 |
| Interview gap, high severity | 1 |

## Consequences

**Positive**

- The dashboard distinguishes "not yet measured" from "measured as mediocre" —
  the difference that makes a readiness score actionable.
- The lesson planner gets a real ordering signal instead of a tie at 50.
- Scores stop inflating with usage; interview trends can now move up.
- Phase 1 sheds the SM-2 scheduler and its daily job; Phase 2 gains a smaller,
  well-specified task with real data to validate against.

**Negative**

- Onboarding is now gated on a baseline interview before the dashboard is useful,
  lengthening time-to-first-value for a new user.
- The baseline interview cannot assess all ~40 concepts; most stay unassessed
  after onboarding, so "unknown" is the common state early on and the UI must
  handle it gracefully rather than as an edge case.
- `ReportSchema` must carry concept-level strengths, making the evaluator's job
  harder and its output longer.
- Proportional deltas are harder to reason about by eye than ±5 when debugging a
  surprising score.
