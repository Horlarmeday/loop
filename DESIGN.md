# Loop — Design Constraints

The UI brief for Open Design. Paired with `CONTEXT.md` (domain) and `docs/adr/`
(decisions). Read this before generating anything.

Loop is an AI interview coach. Its one job is to make the user better at
interviews, and its survival depends on being opened daily (`adr-0012`). Design
serves that: a tool that is unpleasant to open does not get used, and an unused
tool cannot teach.

---

## 1. Voice and tone

**Instrument shell, coach inside the conversation.**

The chrome — dashboard, report, verdict, history — is an instrument. Neutral,
precise, measured. It reports what it found and gets out of the way. Its
credibility comes from being cold: a readiness verdict the user will believe
(`adr-0006`) reads more credible from a measuring device than from something that
wants them to feel good.

Warmth lives inside the tutor and interviewer **dialogue**, which is a
conversation with a person-like thing. A clinical tutor is an unpleasant tutor.

**Never:** confetti, "Great job!", celebratory color, streak counters, badges,
levels, encouraging micro-copy on results surfaces. A score that dropped is shown
dropping.

## 2. Reference

**Linear.** Dense but calm, keyboard-first, muted palette, restrained typography,
no decoration — made for people who use it every day.

The **report screen** may borrow editorial qualities (longer measure, more
generous leading) because it carries long-form reading: transcript, model answer,
gap notes.

## 3. Theme

**Dark-first**, light available as a toggle — not a second design. The user preps
at night after work; the interview screen is dark by design (§5) and a light
shell would mean a jarring switch at the start of every session. Dark also suits
the instrument register: dark ground, lit readouts.

**Charts must be designed for dark, not inverted from light.** Sparklines,
dimension bars and trend lines need contrast and hue chosen for a dark ground;
inverted light charts look muddy. This is the single most likely thing to be got
wrong.

**The selected direction is Graphite / Cobalt** — near-black ground, cobalt
accent, Geist, compact density. Chosen because the shell must read cold (§1) and
cobalt reads as a data hue rather than a brand hue. Do not re-open this; the
alternatives and the reasons they lost are recorded in
`tasks/issue-2-design-system.md`.

## 4. Landing surface (dashboard)

Answers one question: **what should I do right now?**

```
[ topic: readiness line — quiet, includes "not yet measured" ]
[ PRIMARY ACTION — start interview / drill X / review N due ]
[ trend sparkline per active topic · review queue count ]
```

Behind a deliberate click: full proficiency map, interview history, per-report
detail.

**Why this shape:** most concepts read "unknown" for a long time (`adr-0002`). A
full grid renders that as a wall of grey, which is honest and demoralising. A
next-action page is equally useful on day one and day ninety.

**The bottom strip is the return mechanism, and it must stay honest.** The trend
is the only thing that answers "am I actually getting better" — the product's
whole claim — and it shows regression as plainly as progress. The queue count is
a real obligation. Nothing manufactured: no streaks, no badges, no guilt nudges,
no number that only rises.

## 5. Interview screen

**A focused dark room.** Dark ground, the question lit, a subtle audio-reactive
element showing the system is listening. Transcript **hidden by default**, behind
a toggle.

Shows no feedback, no hints, no correctness signal, no score, no progress
(`adr-0005`). The audio-reactive element is the one permitted piece of feedback
because it conveys *system state*, not judgement of the answer — and voice
silence is otherwise ambiguous ("is this thing working?").

**Transcript is hidden because it is a crutch.** Reading your own words while
speaking invites self-correction that a real interview does not permit, and
articulation under pressure is the skill being trained (`adr-0004`). It belongs
in the report afterwards, where reading it is useful.

This screen has the least content and therefore depends most entirely on feel.
Whether near-emptiness reads as calm focus or as a dead page is nothing but
design. Treat it as the highest-attention screen, not the lowest.

## 6. Report

**Order: takeaway → model answer → dimension scores → gaps.**

Lead with **one specific sentence** naming the most important thing to fix —
"your designs don't quantify: you named the tradeoff but never sized it." This is
more confronting than a score, not less, so it softens nothing; but it is
actionable, where a 4/10 only says where you stand.

A dimension score is the least useful and most emotionally loaded item in the
report — a compression of everything beneath it. Leading with the compression and
burying the substance is backwards for learning.

Scores appear plainly and unsoftened, just not as the headline.

**Every gap links to a drill.** One click from reading a weakness to doing
something about it. A list of failures with no exit is the shape most likely to
make the user close the tab and not come back.

## 7. States the UI must get right

These carry semantics from the decisions. A design generated from the phrase
"interview prep app" will get all four wrong.

**Unknown is not zero and not fifty** (`adr-0002`). Unassessed concepts are the
common early state. They must read as *unmeasured* — not as a bad score, not as
an empty progress bar. Readiness averages exclude them.

**The verdict carries a visible caveat** (`adr-0006`). A plain pass / not-ready
call against a named external bar, labelled uncalibrated, showing sample size
("based on 0 real outcomes"). The caveat must be readable, not skimmable fine
print. Bias toward "not ready" while the sample is small.

**Three session classes look alike and count differently.** Normal, **Practice**
(`adr-0009`, run below system difficulty), and **partial** (`adr-0010`, abandoned
but evaluated). Practice and partial train and record but are excluded from the
verdict. If that distinction is not legible at a glance, the verdict's integrity
collapses.

**Resumable vs. ended.** A voice session dropped within its window is resumable
(`adr-0010`); one deliberately ended is not. The difference must be obvious
without explanation.

## 8. Scope note

Open Design's HTML/CSS export is an intermediate artifact. A coding agent
transforms it into Next.js; streaming, WebRTC, transcript handling, interrupt
behaviour and state remain ordinary implementation work (`adr-0013`).

Design the **static shape and feel** of each screen and its states — including
empty, unknown, uncalibrated, practice, partial and error states, which are the
common cases here rather than edge cases.
