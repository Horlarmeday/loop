# 10. Abandoned sessions are partially evaluated, and connection drops are resumable

Date: 2026-09-12

## Status

Accepted

## Context

§10 of `docs/loop-implementation-plan.md` gives the abandoned session one line:
"report generation skipped; partial transcript kept for analytics".
`SessionStatus.ABANDONED` exists in the schema and nothing else references it.

For the actual user this is the wrong default. Sessions will be interrupted by
work, abandoned four questions into a bad run, or cut off by a dropped voice
connection — plausibly a third or more of all sessions. Under the plan as
written every one of those produces nothing: no report, no proficiency update, no
learning, and a transcript kept for analytics that do not exist and are not
planned.

Three gaps sit behind that line:

1. **Nothing marks a session abandoned.** It needs a timeout sweep, and the
   definition of the timeout is undecided — including whether voice, where a
   dropped transport is instant and silent, should differ from text.
2. **A partial interview holds real evidence.** Four substantive answers are
   enough to update proficiency on the concepts covered, even if not enough for a
   readiness verdict. Discarding that signal because the session lacked a tidy
   ending is waste.
3. **Resumption does not exist.** [[adr-0005]]'s graceful degradation covers a
   provider failing *during* a live session; it does not cover returning ten
   minutes later. For voice, where a dropped connection is a normal event rather
   than a user decision, that gap is significant.

Against resumption: an interview is a performance under time pressure, and real
interviews do not permit a ten-minute pause. Allowing arbitrary resumption
trains a habit that does not transfer.

## Decision

**1. Partial evaluation.** Any abandoned session with **at least 3 substantive
answers** is evaluated, producing a Report flagged `partial: true`. Proficiency
deltas apply; the session is excluded from the Readiness Verdict — the same
treatment Practice receives in [[adr-0009]].

**2. Resumable, but only for connection loss — not walk-aways.** The distinction
keeps the simulation honest (a user who chooses to stop has stopped) without
punishing the user for a dropped WebRTC connection.

**3. Timeouts differ by mode, and are measured differently.**

| Mode | Window | Measured from |
|---|---|---|
| Voice | 3 minutes | transport loss |
| Text | 30 minutes | last message |

Voice has a live transport, so the window is a reconnection grace period, not
absence detection — long enough to survive a network blip or a headphone swap,
short enough that the session does not sit half-alive. Text has no transport
signal, so silence is the only evidence, and a senior engineer reasoning through
a system design question can legitimately go quiet for minutes; 30 minutes avoids
killing sessions that are still being worked.

Both modes are swept by the existing Vercel Cron job from [[adr-0008]], which
marks them `ABANDONED` and enqueues partial evaluation when the answer threshold
is met.

**4. A voice walk-away is treated as a drop.** Within the 3-minute window the two
are indistinguishable, and since the cause only governs resumability, guessing
wrong in the punishing direction is worse than occasionally allowing a resume the
user did not intend.

## Consequences

**Positive**

- The most common non-happy path produces learning instead of a discarded
  transcript.
- No new subsystem: session state is already in Postgres ([[adr-0008]]) and the
  sweep already exists, so resumption is largely a UI affordance plus state
  machine rehydration.
- `partial: true` reuses the verdict-exclusion machinery introduced for Practice.

**Negative**

- A third session class (`partial`) joins Practice as something every downstream
  consumer must handle deliberately.
- "Substantive answer" needs a definition beyond a message count, or the
  threshold is trivially met by three one-word replies.
- Partial reports are evaluated on less evidence, so their scores are noisier
  exactly where [[adr-0003]]'s variance concerns already apply.
- Two timeout values and two measurement methods are more to implement and test
  than one rule.
