# Loop — Design Briefs (Open Design)

> Successive passes given to Open Design. Each pass is self-contained; later
> passes build on the artifact the earlier one produced. Derived from `DESIGN.md`
> (the brief), `CONTEXT.md` (the domain) and `docs/adr/`.
>
> | Pass | Issue | Scope | Status |
> |---|---|---|---|
> | 1 | #2 | Visual foundation — tokens, themes, type, charts, primitives | Delivered → `designs/loop-visual-foundation.html`, Graphite / Cobalt selected |
> | 2 | #6 | Interview room (text) | Delivered → `designs/interview-room.html`, shipped as `/interview/[id]` |
> | 3 | #32 | Session setup — the doorway into the room | Delivered → `designs/start-interview.html`, shipped as `/` |
> | 4 | #11 | Next-action dashboard, proficiency map, interview history | Not yet run |
> | 5 | #13 | Voice interview room — mic, playback, interruption, listening indicator | Ready to run |

---

# Pass 1 — Design System (issue #2)

> **Delivered.** Three directions were produced; **Graphite / Cobalt** was
> selected and the other two pruned from the export. See
> `tasks/issue-2-design-system.md` for the selection reasoning and the four
> defects fixed before extraction. Retained here as the record of what was asked.

Produce the **visual foundation** every Loop screen will draw on: color tokens,
dark + light themes, a typography scale, spacing/radius/elevation, a chart
treatment designed for a dark ground, and a small set of primitive components.

This is a one-time upfront system slice. **Do not design product screens here** —
the dashboard, interview room, and report are designed in later passes. Your job
is the system those screens will be built from, plus a proof sheet that shows it
working.

---

## 1. What Loop is

An AI interview coach with two engines over one shared proficiency memory: a
**Tutor** that coaches delivery with immediate feedback, and an **Interviewer**
that tests it under realistic, no-feedback conditions. After each interview a
single **Evaluator** pass produces a **Report** — a takeaway sentence, four
dimension scores (1–10), and concept-level **gaps**. Over time Loop issues a
**Readiness Verdict**: a plain pass / not-ready call against a named external bar
("a senior system design loop at a big tech company"), not a percentage.

It is a daily-use instrument for one serious user, not a consumer learning app.
Its entire value depends on the user believing it when it says *you are not
ready*.

## 2. Tone — the single most important instruction

**Instrument shell, coach inside the conversation.**

The chrome — dashboard, report, verdict, history — is a **measuring instrument**.
Neutral, precise, cold, gets out of the way. Its credibility comes from being
cold: a verdict reads more credible from something that looks like a measuring
device than from something that wants the user to feel good.

Warmth exists in exactly one place: **inside tutor/interviewer dialogue**, which
is a conversation with a person-like thing. Give me a message/dialogue treatment
that is a degree warmer — softer surface, comfortable measure, human rhythm —
while still living inside the same token set. A clinical tutor is an unpleasant
tutor.

**A score that dropped is shown dropping.** No softening, no easing, no
reframing.

## 3. Reference

**Linear.** Dense but calm. Muted palette, restrained typography, no decoration,
keyboard-first, high information density without noise. Built for people who open
it every day.

Do not give me: dashboard-template gradients, glassmorphism, glowing cards,
oversized hero numbers, neon accents, rounded-everything, illustration, or
"AI product" purple-blue gradient chrome. If it would look at home on a SaaS
landing page, it is wrong here.

The **report** is the one place that may borrow editorial qualities — longer
measure, more generous leading — because it carries long-form reading
(transcript, model answer, gap notes).

## 4. Theme

**Dark-first.** Light exists as a toggle, not as a parallel design.

Rationale, so you get the hierarchy right: the user preps at night after work,
and the interview screen is dark by design. A light shell would mean a jarring
switch at the start of every session.

Design the **dark theme completely first**. Derive light from it by mapping
roles, not by inverting values. Light must be legibly the same product — same
hierarchy, same restraint, same accent identity — just on a light ground.

## 5. The constraint most likely to be got wrong

**Charts must be designed for a dark ground, not inverted from a light design.**

Sparklines, dimension bars and trend lines need contrast and hue chosen *for*
dark. Inverted light charts look muddy and washed out — this is the failure I
expect and the thing I will check first.

Requirements:
- Design the **dark chart palette first**; derive the light one from it.
- Series colors must be distinguishable on the dark ground at 1px stroke and at
  small size, and must hold up for a colorblind reader (do not rely on hue
  alone for any load-bearing distinction).
- Axis lines, gridlines and labels must recede clearly below the data ink.
- Sparklines must be legible at ~120×28px.
- Define what a **regression** looks like — a declining trend must be as visually
  plain as an improving one, and must not be styled as an alarm/failure state.
  Loop reports; it does not scold.

## 6. Semantics the system must be able to express

These carry meaning from Loop's decisions. A generic "interview prep app" design
system gets all of these wrong, so I need explicit tokens/components for them:

1. **Unknown is not zero and not fifty.** Most concepts are *unassessed* for a
   long time, and that is the common early state — not an edge case. Unmeasured
   must read as *unmeasured*: not a bad score, not an empty progress bar, not a
   zero-length bar, not a grey wall of gloom. I need a distinct visual language
   for "no measurement yet" that is calm and neutral.
2. **Uncalibrated verdict.** The readiness verdict ships with a visible caveat —
   labelled uncalibrated, showing sample size ("based on 0 real outcomes"). The
   caveat must be **readable, not skimmable fine print**, and must not be styled
   as a warning/error. Give me a treatment for confident-but-caveated.
3. **Three session classes that look alike and count differently.** Normal,
   **Practice** (run below system difficulty), **partial** (abandoned but
   evaluated). Practice and partial train and record but are **excluded from the
   verdict**. That distinction must be legible at a glance — give me a marker
   system (not a colored "status pill" soup) that scales across a dense list.
4. **Resumable vs. ended.** A dropped session inside its window is resumable; a
   deliberately ended one is not. The difference must be obvious without
   explanation.
5. **Severity, without moralising.** Gaps carry low / medium / high severity.
   Needs an ordered scale that reads as *magnitude*, not as *danger*.

## 7. Explicitly forbidden

These must not exist in the system at all, so they cannot be reached for later:

- Confetti, celebration animations, success flourishes
- Streak counters, badges, levels, XP, trophies, progress rings that only fill
- Encouraging color psychology on results surfaces — **no green-means-well-done**
- "Great job!" / encouraging micro-copy on any results surface
- Any affordance that rewards showing up rather than improving

Note the consequence for color: **do not build a red/amber/green semantic ramp
for scores.** Score and proficiency color must be a neutral or single-hue
intensity scale that encodes *magnitude*, not *approval*. Reserve any red/green
you define strictly for destructive-action and system-status affordances, and
keep them out of the results surfaces.

## 8. Deliverables

### A. Token set
- **Color**, defined as semantic roles, not raw scales: background (base, raised,
  overlay, sunken), border (subtle, default, strong), text (primary, secondary,
  tertiary, disabled), accent (the single interactive/brand hue) + its hover /
  active / subtle-background variants, focus ring, and a **data** namespace
  (series 1–6, axis, gridline, positive-delta, negative-delta, unmeasured).
  Every role defined for dark and light.
- **Typography**: a full scale with family, size, line-height, weight and
  tracking per step, covering both **dense UI** (dashboard, tables, dense lists)
  and **long-form reading** (report transcript, model answer, gap notes). Name
  the exact typefaces and state fallbacks; prefer widely available or
  self-hostable faces. Include a mono role for code/ids/numerics and specify
  where tabular figures are required (any column of scores or counts).
- **Spacing** scale, **radius** scale, **border widths**, and a restrained
  **elevation** model — on a dark instrument, prefer borders and surface-value
  steps over shadow.
- **Motion**: durations and easings, deliberately minimal. State transitions and
  focus only. Define the **listening / audio-reactive** motion primitive for the
  interview screen — it must convey *system state* ("I am hearing you"), never
  judgement of the answer. Respect `prefers-reduced-motion` everywhere.

### B. Primitive components (system-level, not screens)
Button (primary / secondary / ghost / destructive, incl. disabled + loading),
input, select, textarea, toggle (incl. the theme toggle), tabs, card/panel,
table row, dense list row, keyboard-shortcut hint, tooltip, dialog, inline
banner (info / error only), skeleton/loading, empty state, and the semantic
markers from §6 (unmeasured, practice, partial, resumable, uncalibrated,
severity). Plus the warmer **dialogue/message bubble** treatment from §2.

Every interactive component needs default / hover / active / **focus-visible** /
disabled states. Keyboard-first means the focus ring is a first-class designed
element, not a browser default.

### C. Chart treatment
Concrete specs for: **sparkline**, **horizontal dimension bar set** (the 1–10
report scores), **trend line with axes**, and a **proficiency distribution**
display that can show unmeasured alongside measured. Include stroke weights,
point/marker sizes, label placement, empty-data and single-data-point states.

### D. Proof sheet (required — this is the acceptance artifact)
One page that renders, **side by side in dark and light**:
- the full token palette with role names
- the complete type scale in situ
- every primitive component in every state
- a live sparkline, a dimension bar set, and a trend line
- the six semantic treatments from §6 in context
- a short dialogue exchange in the warm register
- one dense list containing normal, practice, and partial sessions together, and
  one containing unmeasured alongside measured concepts

I should be able to judge the whole system from this page without opening
anything else.

## 9. Technical output constraints

The HTML/CSS export is an **intermediate artifact** — a coding agent transforms
it into Next.js components. So:

- **Tokens must be consumable, not trapped in the export.** Emit them as CSS
  custom properties on `:root` with a `[data-theme="light"]` (and
  `prefers-color-scheme`) override, under a consistent, predictable naming
  convention. A flat JSON/JS token map alongside is welcome.
- Target stack is **Next.js 16 / React 19 / Tailwind CSS v4**, which is
  **CSS-first**: tokens should map cleanly into a Tailwind v4 `@theme` block.
  Prefer semantic role names (`--color-surface-raised`) over literal ones
  (`--color-gray-800`).
- Theming is by data attribute on the root element with a `prefers-color-scheme`
  default — no duplicated component CSS per theme, no class-per-color.
- Plain semantic HTML + CSS. No component-library dependency, no runtime CSS-in-JS,
  no build step assumptions.
- Accessibility is part of the system: WCAG AA contrast for all text roles in
  both themes (state the measured ratios for the borderline ones), visible
  focus on every interactive element, and no meaning carried by color alone.

## 10. How I will judge this

- Dark is clearly the primary design; light reads as the same product, not a
  second one.
- The chart palette was designed for dark — verified by rendering a sparkline
  and a bar set in both themes side by side.
- The type scale genuinely serves both dense UI and long-form reading.
- The register matches Linear: muted, restrained, undecorated, dense but calm.
- No celebratory or gamification component exists anywhere in the system.
- Tokens are consumable by Next.js components, not trapped in the export.
- Unmeasured, uncalibrated, practice and partial are each visually unmistakable.

## 11. What I want back

Three **distinct** directions for the core visual register — differing in ground
value, accent identity, type pairing and density — each rendered as the §8D proof
sheet so they can be compared honestly. I will select one and then ask for
refinement. Do not converge on one direction yourself.

---

# Pass 2 — Interview Room, text mode (issue #6)

> Prompt for Open Design, covering GitHub issue #6 — *Interview room UI (text)*.
> Reads on top of Pass 1's delivered system. Sources: `DESIGN.md` §5 (the brief
> for this screen), `docs/adr/0004` (articulation), `docs/adr/0005` (no-feedback
> interviewer), `docs/adr/0009` (practice), `docs/adr/0010` (abandonment),
> `docs/adr/0013` (design-first).

## 1. What to design

The screen where an interview happens, in **text mode**. One screen, in the
states listed in §7. Voice arrives in a later slice and will reuse this room, so
design the room, not a chat client.

**Build from the delivered system.** `designs/loop-visual-foundation.html` is the
Graphite / Cobalt foundation — tokens, type scale, buttons, dialog, banners,
markers, dialogue register. Use its custom properties and primitives. Do not
introduce new tokens, a new accent, or a second type scale. If the room genuinely
needs something the system lacks, add it in the system's idiom and say so
explicitly in a note.

The foundation already contains a `.focus-room` sketch at 136px inside a proof
sheet. **That sketch is voice-mode and component-scale — it is a starting point,
not the answer.** `tasks/issue-2-design-system.md` records the open question this
pass must settle: whether the room reads as calm focus or as a dead page at full
viewport scale, which a 136px panel cannot decide.

## 2. Why this screen is the hard one

It shows almost nothing: a question, an input, a way out. No feedback, no score,
no hints, no progress. All of that is forbidden by the product's premise — the
interview must feel like a real interview, and real interviews give you nothing
until the end.

**A screen with the least content depends most entirely on feel.** Whether
near-emptiness reads as *calm focus* or as *a dead page* is nothing but design.
Per `docs/adr/0013`, this is the highest-attention screen in the product, not the
lowest. Treat the emptiness as the material you are working, not as space left
over.

Loop's survival depends on being opened daily. This is the screen the user sits
in for 20–45 minutes, at night, after work.

## 3. The composition, decided

These are settled. Do not re-open them; design within them.

**One prompt at a time.** The room shows exactly one interviewer utterance — the
question, or a probe — and the input to answer it. When the user submits, their
answer leaves the screen and the next interviewer utterance replaces the last.
There is no scrolling thread. This is the closest text analogue to a real
interview and to the voice room this becomes.

The consequence you must design around: **a probe arrives with its referent gone
from the screen.** "You named the tradeoff — what breaks first?" appears while
the answer it responds to is no longer visible. That is intended (the transcript
toggle in §4 is the escape hatch), but it means the transition between utterances
carries real weight. A new prompt must be unmistakably *new* without being
startling, and the room must not read as though it forgot what just happened.

**The room is the whole viewport.** Not a panel inside an app shell. Minimal
chrome, no sidebar, no global nav competing with the question.

## 4. Transcript — hidden by default

Hidden behind a toggle, and closed every time the room loads.

**This is not a layout preference.** Reading your own transcribed words while
answering invites self-correction that a real interview does not permit, and
articulation under pressure is the skill Loop exists to train (`docs/adr/0004`).
The transcript belongs in the report afterwards, where reading it is useful.

Design both the closed and open state. Open, it must:

- be clearly a **reference**, subordinate to the live question — not the room's
  new centre of gravity
- keep the current prompt and the input reachable without closing it
- read as long-form (this is the one place in the room that carries accumulated
  reading), while staying inside the room's dark register
- be trivially dismissible, including by keyboard

Design the closed state so the toggle is *discoverable but not inviting*. It
should not feel like the room is withholding something the user is missing.

## 5. Never on this screen

Absent, not merely styled down. If it can be reached for later, it is wrong.

- Correctness feedback of any kind, including implied — no acknowledgement that
  an answer was good, thorough, or short
- Hints, nudges, suggested talking points, "consider mentioning…"
- A score, a rating, a partial evaluation
- **A progress bar, a question counter, a turn counter, a timer, or anything
  implying pace.** The system does hold a per-session turn cap (8 / 16 / 26 by
  length) and a per-question probe budget (1 / 2 / 3). **These numbers exist and
  must never be visible or inferable.** Do not render "question 3", "turn 7 of
  16", a segmented pill row, or dots that fill.
- Encouraging micro-copy anywhere
- The system-owned difficulty value (1–5). Even shown neutrally it reads as a
  performance signal.

The user may see what they chose: topic, style, length. Quietly, as context, not
as a status readout.

## 6. Tone inside the room

The interviewer's words are **dialogue** — the one warm register in the product
(`DESIGN.md` §1). The foundation's `.dialogue` / `.bubble` treatment is the
reference: softer surface, comfortable measure, human rhythm.

Everything around the words — the chrome, the controls, the end-session dialog —
stays instrument-cold.

Do not put the interviewer in a chat bubble with an avatar and a name badge. It
is a voice in a room, not a contact in a messaging app. The question should feel
**lit**, in the foundation's language: it is the one thing on screen with
presence.

## 7. States to deliver

Each as a full-viewport screen, dark and light, at desktop and ~400px.

**a. Question asked, room idle.** The opening state, and the one that decides
whether the design succeeds. Nothing has happened yet. The question is lit, the
input waits, the room is quiet.

**b. Answering.** The user is typing a long answer. Show it at realistic length —
a senior engineer's system-design answer is several paragraphs, not one line. The
input must grow without the question falling out of the room or the layout
lurching. Include the submit affordance and its keyboard hint (the foundation has
`⌘ ↵`).

**c. Waiting for the interviewer.** The answer is submitted and gone; the model
is generating. This is the one moment the room owes the user a signal, because
latency here is real and silence is ambiguous — the same argument `DESIGN.md` §5
makes for the voice room's audio-reactive element. **It conveys system state, never
judgement**: it must not read as the interviewer thinking hard about a weak answer.
No spinner-in-a-box. Design something that belongs in this room.

**d. Probe arriving.** The follow-up has replaced the question, referent gone per
§3. Show how the room marks that this is a *follow-up* rather than a new question —
if it marks it at all. Argue your choice.

**e. Transcript open.** Over a live question, mid-interview. Show several turns of
accumulated exchange, per §4.

**f. Ending — the dialog.** The end control is always visible and always reachable
(the user must never feel trapped), and it confirms before acting, because ending
is irreversible and costs the session. **Use the foundation's existing copy
verbatim:**

> **End this session?**
> This interview will be evaluated as partial and excluded from the readiness
> verdict.
> `[Keep working]` `[End session]`

Design the resting end control too — visible, reachable, and not competing with
the question for attention.

**g. Interview complete.** The room after the interview ends — by the user, or on
its own when the machine reaches its limit. **All endings look identical.** No
reason is given, because naming "we're out of time" retroactively reveals the turn
cap the user must never pace against. The report does not exist yet at this moment
(the Evaluator runs afterwards), so this state says the interview is complete and
the report is being prepared. It is a real state with a real dwell time, not a
flash before a redirect. Copy in this register:

> This interview is complete.
> Your report is being prepared.

**h. Practice room.** Identical to (a) except that the room is legibly a practice
session *while it runs* — not only afterwards in history. A practice session is
run below system difficulty and is **excluded from the Readiness Verdict**
(`docs/adr/0009`); if the user forgets that mid-session, the verdict's integrity
argument weakens. Use the foundation's `practice` marker. Persistent, quiet, never
a badge and never a warning.

**i. The interviewer failed.** The model call failed mid-turn. The system
distinguishes these, and they are not the same message: provider temporarily
unavailable (retryable), quota exhausted (retryable later, with a wait), and an
unusable response (retryable now). The answer the user already wrote **must not be
lost** — that is the failure that would actually make them close the tab. Offer
retry, and offer ending. The foundation's error banner is the reference; keep it
a banner, not a modal, and never echo raw error text.

**j. Session expired.** Text sessions are swept after **30 minutes of silence**
and, unlike voice, **are not resumable** (`docs/adr/0010`). The user returns to a
dead room. Tell them plainly what happened, and that the session may still be
evaluated as partial if they answered enough. No blame, no "are you still there?"
theatrics. Distinguish this clearly from (g) — one is a finished interview, the
other is an interrupted one.

## 8. Accessibility and interaction

- **Keyboard-first.** The whole room is operable without a mouse: submit, toggle
  transcript, end session. Show the focus-visible state on every control — the
  foundation makes the focus ring a designed element.
- Carried requirement from Pass 1's D5: **every label paired with its control**
  via `for`/`id` or wrapping. Zero "no label associated with a form field"
  console issues.
- A new interviewer utterance replacing the old one is a change a screen-reader
  user must be told about. Say how you have handled that (live region, focus
  move, or otherwise).
- Respect `prefers-reduced-motion` on every transition, including the waiting
  state in (c).
- WCAG AA for all text in both themes. The room is dim by design; verify rather
  than assume, and state the ratios for anything borderline.

## 9. Output

Same technical constraints as Pass 1 §9 — plain semantic HTML + CSS, tokens as
custom properties, `data-theme` for light, no component library, no build step,
Tailwind v4 / React 19 / Next.js 16 as the destination.

Additionally:

- **Consume the foundation's tokens; do not redefine them.** The room's stylesheet
  should read as an extension of `designs/loop-visual-foundation.html`, not a
  parallel system.
- Deliver as **one page containing all ten states** (§7 a–j), each labelled, dark
  and light, so the set can be judged together — the same acceptance-artifact
  shape as Pass 1's proof sheet.
- Static shape and feel only. Streaming, input handling, state and the machine
  behind it are ordinary implementation work (`docs/adr/0013`).
- Where a state implies a transition (answer leaving, prompt arriving, transcript
  opening), describe the intended motion in a note. Do not build a JS prototype.

## 10. How I will judge this

- **State (a) reads as calm focus, not a dead page.** This is the whole issue and
  it is a judgement call — the reason issue #6 is HITL. Everything else is
  secondary to it.
- The question feels lit and present; the room feels like somewhere to think.
- Nothing on screen tells the user how they are doing or how far through they are —
  including by implication, arrangement, or count.
- The transcript is genuinely hidden, and opening it does not turn the room into a
  chat log.
- The end control is obviously available at every moment, and ending is
  deliberate rather than accidental.
- Practice is unmistakable while the session runs.
- The failure and expiry states feel designed, not bolted on — they are common
  cases here, not edge cases.
- It is recognisably the same product as the Pass 1 foundation, built from its
  tokens rather than beside them.

---

# Pass 3 — Session Setup, the doorway into the room (issue #32)

> Prompt for Open Design, covering GitHub issue #32 — *Session setup screen + the
> way into the room*. Reads on top of Pass 1's foundation and Pass 2's delivered
> room. Sources: `DESIGN.md` §1, §5, §7 · `docs/adr/0009` (the system owns
> difficulty; practice is the escape hatch) · `docs/adr/0006` (a verdict the user
> would believe) · `docs/adr/0012` (opened daily) · `docs/adr/0013` (design-first).

## 1. What to design

The screen that starts an interview. Four choices and one action:

```
[ topic ]  [ style ]  [ length ]
[ ] Practice — excluded from the Readiness Verdict
[ START INTERVIEW ]
```

Submitting creates the session and goes straight into the room. There is no
confirmation step, no summary page, no "review your settings" interstitial.

**Build from the delivered system.** `designs/loop-visual-foundation.html` is the
Graphite / Cobalt foundation — tokens, type scale, buttons, fields, markers.
`designs/interview-room.html` is the room this screen opens onto. Use their custom
properties and primitives. Do not introduce new tokens, a new accent, or a second
type scale. If the screen genuinely needs something the system lacks, add it in
the system's idiom and say so explicitly in a note.

## 2. Why this screen is harder than it looks

**It is the one place a user expects a difficulty dial, and it must not have one.**
`docs/adr/0009` gives difficulty to the system, because a readiness verdict the
user would believe cannot coexist with a user who picks an easy interview on a bad
day and banks a flattering report. The API enforces this — the input schema is
`.strict()` and rejects a supplied `difficulty` — but a *design* that implies a
difficulty control, or that reads as "configure your interview", is fighting the
decision the schema is defending. The absence must feel like it was never on
offer, not like a control was removed.

**It is the screen before the calm one.** The room is a focused dark space with a
lit question and almost nothing else. Arriving there from a busy configuration
form is a jolt. This screen is the *doorway* to that room — same register, same
quiet — not a settings page bolted to its front.

**It is the front door of a product that must be opened daily** (`docs/adr/0012`).
It is seen more often than any other screen, and it is seen at the moment the user
has the least momentum: at night, after work, deciding whether to do this at all.
Friction here costs sessions. So does ceremony.

## 3. The composition, decided

Settled. Do not re-open these; design within them.

**One screen, no steps.** Not a wizard, not a multi-step flow, not a modal over a
dashboard. Every choice is visible at once and the action is always reachable.

**All four choices carry a working default, so the screen is answerable by
pressing one button.** A user who wants to just start must be able to. The
defaults are a real design surface: the screen should look complete and
intentional on arrival, not blank and demanding.

**Practice sits level with the other three choices.** It is a peer input, not a
footnote, not a region set apart, not an advanced disclosure. `docs/adr/0009`
keeps practice available precisely so the tool stays pleasant to open daily — the
same reasoning as `docs/adr/0013`. It must read as a normal thing to choose while
stating its cost plainly: **this one does not count toward the Readiness Verdict.**
Not a warning, not a demotion, not a confession. The foundation's `practice` marker
is the reference, and issue #6 already built the in-room marker this screen's
promise must match.

**The exact option values are fixed by the API.** Use these labels verbatim — they
are what the room displays on arrival, and the doorway must not name things
differently from the room behind it:

- **Topic** (six): System design · Frontend internals · Backend & REST APIs ·
  Node.js · Postgres · Behavioural
- **Style** (three): Startup · Big tech · Tough
- **Length** (three): Quick · Standard · Deep

**Topic treatment is yours to choose.** Six fixed values, and the constraint is
that it must not read as a settings page. Argue your choice in a note.

**Style and length need to mean something.** "Tough" and "Deep" are the two most
likely to be misread as difficulty. They are not: style is a flavour of
interviewer, length is how long you sit there. If a one-line gloss per option is
what keeps the user from reading them as a difficulty ramp, design that gloss —
quietly, as description, never as a scale. Do not order, number, or ramp them.

## 4. What must never appear

Absent, not merely styled down. If it can be reached for later, it is wrong.

- **A difficulty control of any kind** — including a slider, a level, a number, a
  "hard mode" toggle, or style/length presented as an ordered difficulty ramp
- **Any performance information** — a readiness score, a verdict, a proficiency
  summary, a trend, a streak, a "you last scored…", a suggested topic framed as a
  weakness. That is the dashboard's job (#11), not the doorway's
- Token counts, cost readouts, session ids, phase or state badges — everything the
  current debug harness shows
- Encouraging micro-copy. No "You've got this", no "Ready to level up?"
- A timer, a question count, or anything implying the session's shape. The turn cap
  and probe budget exist per length and **must never be visible or inferable** —
  do not render "8 questions", "~20 min", or a dots/segments preview

The user may see what they are choosing. Nothing about how they have performed.

## 5. Tone

Instrument, not invitation. This is the shell register from `DESIGN.md` §1 —
neutral, precise, gets out of the way. The warmth in this product lives inside
interviewer dialogue, and there is no dialogue on this screen.

But cold is not the same as austere, and this is the screen that has to be
*inviting enough to open daily* while promising nothing. That tension is the
design problem. A screen that feels like a form is wrong; a screen that feels like
a landing page is more wrong.

One quiet line of orientation is permitted — what this is, what happens next. Not a
hero, not a tagline, not a value proposition.

## 6. States to deliver

Each as a full-viewport screen, dark and light, at desktop and ~400px.

**a. Default / resting.** The screen on arrival, defaults already chosen, ready to
submit. **This is the state that decides whether the design succeeds** — it is what
the user sees every single day.

**b. Practice selected.** The same screen with practice on. Show how the screen
acknowledges the cost without scolding — and how that reads as a legitimate choice
rather than a downgrade.

**c. Starting.** The action is pressed and the session is being created. Brief but
real — a request is in flight and it can fail. It must not look like the room
loading; the room has its own designed entry.

**d. Creation failed.** `POST /api/sessions` failed — provider unavailable, or the
request was rejected. The user's four choices **must not be lost**. Offer retry.
The foundation's error banner is the reference: keep it a banner, not a modal, and
never echo raw error text.

**e. Empty / first run.** The very first time, before any interview exists. Nothing
to summarise and nothing to resume. It must not feel broken or unfinished, and it
must not compensate with encouragement.

## 7. Accessibility and interaction

- **Keyboard-first.** Every choice reachable and settable without a mouse, and the
  action submittable from anywhere on the screen. Show focus-visible on every
  control — the foundation makes the focus ring a designed element.
- **Every label paired with its control** via `for`/`id` or wrapping. Zero "no
  label associated with a form field" console issues. This is a carried
  requirement from Pass 1 and a defect Pass 2's export actually shipped.
- Grouped choices (topic, style, length) need accessible grouping — a `fieldset`
  and `legend`, or an equivalent that a screen reader announces as a set.
- The practice opt-in's cost must be *programmatically* associated with the
  control, not merely adjacent text.
- Respect `prefers-reduced-motion` on every transition, including (c).
- WCAG AA for all text in both themes; state the ratios for anything borderline.

## 8. Output

Same technical constraints as Pass 1 §9 — plain semantic HTML + CSS, tokens as
custom properties, `data-theme` for light, no component library, no build step,
Tailwind v4 / React 19 / Next.js 16 as the destination.

Additionally:

- **Consume the foundation's tokens; do not redefine them.** The stylesheet should
  read as an extension of `designs/loop-visual-foundation.html`, not a parallel
  system. Pass 2's export redeclared the entire palette inline — do not repeat that.
- Deliver as **one page containing all five states** (§6 a–e), **each with a
  visible caption naming it**, dark and light, so the set can be judged together.
  Pass 2's export labelled its states only via `data-state` and a JS switcher,
  which made the set hard to judge as a whole. Caption them.
- Static shape and feel only. Submission, validation, routing and state are
  ordinary implementation work (`docs/adr/0013`).
- Where a state implies a transition (starting, failing, entering the room),
  describe the intended motion in a note. Do not build a JS prototype.

## 9. How I will judge this

- **State (a) reads as a doorway to a calm room, not a settings page.** This is the
  whole issue and it is a judgement call — the reason #32 is HITL. Everything else
  is secondary.
- Nothing on screen suggests difficulty is selectable, or that it exists as a dial
  the user was denied.
- Nothing on screen tells the user how they are doing, or have done.
- Practice reads as a legitimate, unembarrassing choice whose cost is unmistakable.
- Style and length read as *kinds*, not as a difficulty ramp.
- The screen is answerable in one keypress, and looks complete on arrival.
- It is recognisably the same product as the room it opens onto, built from the
  foundation's tokens rather than beside them.

---

# Pass 4 — Next-action dashboard, proficiency map, history (issue #11)

> Prompt for Open Design, covering GitHub issue #11 — *Next-action dashboard*.
> Reads on top of Pass 1's foundation, Pass 2's room and Pass 3's doorway.
> Sources: `DESIGN.md` §1 (instrument register), §3 (charts authored for dark),
> §4 (this screen), §7 (the four states that carry semantics) ·
> `docs/adr/0002` (unknown is not zero) · `docs/adr/0003` (evaluator variance —
> why small trend movement is noise) · `docs/adr/0006` (a verdict the user would
> believe) · `docs/adr/0009` (practice) · `docs/adr/0010` (partial) ·
> `docs/adr/0012` (opened daily — the stopping condition) · `docs/adr/0013`
> (design-first).

## 1. What to design

Three surfaces, in order of importance:

1. **The dashboard** — the landing surface, answering one question: *what should
   I do right now?*
2. **The full proficiency map** — behind a deliberate click from the dashboard.
3. **The interview history list** — behind a deliberate click from the dashboard.

The dashboard's shape is fixed by `DESIGN.md` §4:

```
[ topic: readiness line — quiet, includes "not yet measured" ]
[ PRIMARY ACTION — start interview / drill X / review N due ]
[ trend sparkline per active topic · review queue count ]
```

**Build from the delivered system.** `designs/loop-visual-foundation.html` is the
Graphite / Cobalt foundation. `designs/interview-room.html` and
`designs/start-interview.html` are the screens this one leads to. Use their custom
properties and primitives. Do not introduce new tokens, a new accent, or a second
type scale. If a surface genuinely needs something the system lacks, add it in the
system's idiom and say so explicitly in a note.

The foundation already contains three of this pass's primitives at component
scale, inside its constraint-test panel: `.readiness-line`, `.next-action` and
`.obligation-strip`. **They are a starting point, not the answer** — the same
relationship Pass 2 had to `.focus-room`. They prove the hierarchy works in a
12px-padded panel; they do not decide whether it holds a full viewport.

## 2. Why this screen is hard

**It is the screen whose honesty the whole product rests on.** Everything else
Loop does is measurement; this is where measurement gets displayed back, daily, to
the person being measured. `docs/adr/0006` argues the verdict is only believable
because the product does not flatter. A dashboard that flatters undermines the
verdict two screens later.

**It must survive being mostly empty of data, for months.** After a baseline
interview roughly **6 of 61 concepts** are measured. That is not an edge case —
`docs/adr/0002` names it the common early state. The design problem is that the
honest rendering of "55 unmeasured" is a wall of grey, which is demoralising, and
a product that is demoralising to open fails `docs/adr/0012`'s stopping condition
by measuring the author's tolerance rather than Loop's teaching.

This is the exact tension the next-action shape exists to resolve: a page that
needs *one recommendation*, not forty data points, is equally useful on day one
and day ninety. Do not undo that by designing a grid.

**It is seen more often than any other screen**, at the moment of least
momentum — at night, after work, deciding whether to do this at all.

## 3. The composition, decided

Settled. Do not re-open these; design within them.

**One primary action, and it is unmistakable.** The page leads with a single
recommendation — start an interview, drill a named gap, or clear N due reviews.
Not three equal options. The whole argument for this page shape is that it
answers *what now* without the user doing triage.

**The dashboard takes `/`.** The doorway (`designs/start-interview.html`, shipped)
moves behind the primary action. Design the dashboard as the landing surface and
treat the doorway as its destination — same register, same quiet, one step
further in.

**The readiness line is quiet, and it is not the verdict.** A per-topic line that
includes "not yet measured" as a first-class reading. The full Readiness Verdict —
the named external bar, the blocking reason, the uncalibrated caveat, the sample
size — is **issue #18's surface, not this one**. Do not design it here. What
belongs here is the quiet line; what must not appear is a pass/not-ready call.

**All six topics, for now.** Active-topic selection is owned by issue #10 and is
not built: there are six seeded topics and no way to mark which ones the user is
preparing for. Design the readiness block for **all six**, and make it hold at one
topic too — the list is expected to narrow once #10 ships. At six, on day one,
every line reads "not yet measured", and that view must not read as a broken or
empty page.

The six topics, labelled verbatim as the doorway and room already label them:
**System design · Frontend internals · Backend & REST APIs · Node.js · Postgres ·
Behavioural**.

## 4. The trend — what the data actually is

**The trend series is each completed interview's overall score, in time order, per
topic.** Not proficiency over time. This is a real constraint, not a
simplification: nothing in the system retains what a concept's score *was*.
Proficiency is stored as a current value and overwritten on each write. Issue #37
records that gap and is deliberately deferred.

So a sparkline here plots **report overall scores across sessions** — the shape
the foundation's existing sparkline already assumes ("↑ 0.8 across 7 sessions").
Design against that, and do not imply per-concept movement over time.

**Practice and partial sessions are excluded from the trend, and the exclusion is
visible.** `docs/adr/0009` (practice) and `docs/adr/0010` (partial) exclude both
from the Readiness Verdict; the trend follows the same rule, or the line becomes
farmable in exactly the way those decisions prevent. But silent exclusion reads as
a bug — a user who runs a practice session and sees the line not move needs to
know why. Design a quiet statement of what was counted and what was not:

> 7 measured sessions · 2 practice, not counted

**Regression is shown as plainly as progress** (`DESIGN.md` §3, `docs/adr/0002`).
A declining line is rendered declining — not softened, not recoloured to an alarm,
not annotated with encouragement. Loop reports; it does not scold. The foundation
defines `.series.regress` for this; use it or better it.

**Small movement is noise, and the design should not overstate it.**
`docs/adr/0003` gates evaluator variance at ±1 across 5 runs. A 0.3 change between
two sessions is within measurement error. Consider whether the trend should say so
rather than rendering every wobble as signal — argue your choice in a note.

**The trend needs an honest pre-data state.** With zero or one measured session
there is no line to draw. The foundation's constraint panel says "Trend appears
after two measured sessions", which is the right register. Design it.

## 5. What must never appear

Absent, not merely styled down. If it can be reached for later, it is wrong.

- **Streaks, badges, levels, XP, trophies, day counters, progress rings that only
  fill.** `DESIGN.md` §1 and §7 forbid these at system level; this is the screen
  where they would be reached for.
- **Any number engineered to only rise.** If a metric cannot go down, it does not
  belong on this page.
- **Manufactured urgency or guilt.** No "you haven't practiced in 3 days", no
  "keep it up", no nudge that rewards showing up rather than improving. The review
  queue count is a real obligation and may be stated; an invented one may not.
- **Celebration of any kind** — confetti, flourishes, "Great job!", green-means-
  well-done. A score that dropped is shown dropping.
- **The full Readiness Verdict** — pass/not-ready, the named bar, the blocking
  reason, the calibration caveat. That is #18's screen.
- **A difficulty control or any difficulty value.** Same rule as the doorway and
  the room: the system owns difficulty (`docs/adr/0009`) and even a neutral display
  reads as a performance signal.
- Token counts, cost readouts, session ids, raw model or provider names.

## 6. Tone

Instrument, throughout. This is the shell register from `DESIGN.md` §1 — neutral,
precise, measured, gets out of the way. There is no dialogue on these surfaces and
therefore no warm register: the warmth in this product lives inside interviewer and
tutor speech, and none of it appears here.

Its credibility comes from being cold. A readiness reading the user will believe
reads more credible from a measuring device than from something that wants them to
feel good.

But cold is not dead. This is the screen opened daily, and the same tension the
doorway carries applies: it must be worth opening while promising nothing.

## 7. States to deliver

Each as a full-viewport screen, dark and light, at desktop and ~400px, **each with
a visible caption naming it**.

### The dashboard

**a. Day one — nothing measured.** No interviews exist. Every topic reads "not yet
measured", there is no trend, and the primary action is to establish a baseline.
**This is the state that decides whether the design succeeds** — it is what the
user sees before Loop has earned any trust, and the state most likely to read as a
broken or empty product. It must be honest that nothing is known and still be worth
acting on.

**b. Early — partly measured.** The common state for months: a baseline has run,
roughly 6 of 61 concepts are measured, two topics have a reading and four do not,
and the trend has one or two points. Mixed measured and unmeasured readiness lines
sitting together, honestly.

**c. Established — the routine view.** Several topics measured, a real trend across
7+ sessions, a review queue with items, and a primary action that is a specific
drill rather than a generic start. Show the page working as a daily instrument.

**d. Regression.** A topic's trend is declining and the dashboard says so plainly.
Show a down-delta alongside an up-delta so the two treatments can be compared
directly. Neither is styled as alarm or as celebration.

**e. Report pending.** An interview finished and the Evaluator has not produced its
report yet (it runs as a swept job, so this is a real dwell state, not a flash).
The dashboard must say what is happening without implying a result.

**f. Error / data unavailable.** The dashboard's data could not be loaded. The
foundation's error banner is the reference — a banner, not a modal, never raw error
text, and the page must not collapse into blankness.

### The proficiency map

**g. The map, mostly unmeasured.** All 61 concepts across 6 topics, with ~6
measured. **This is the wall-of-grey problem stated precisely**, and the reason
`DESIGN.md` §4 put this surface behind a click rather than on the landing page.
Unmeasured must read as *unmeasured* — not as a bad score, not a zero-length bar,
not an empty progress track (`docs/adr/0002`). The foundation's `.unmeasured-track`
and `—` output are the reference. Make the measured minority findable without
making the unmeasured majority read as failure.

**h. The map, well measured.** The same surface later, most concepts measured, so
the density and ordering can be judged when there is real data to show.

### The history list

**i. History — the three session classes together.** One dense list containing
normal, **practice** and **partial** sessions. Per `DESIGN.md` §7 these look alike
and count differently, and if that is not legible at a glance the verdict's
integrity argument collapses. Use the foundation's marker system
(`.marker.normal` / `.practice` / `.partial`) — not a coloured status-pill soup.
Each row has what the data actually carries: topic, when, duration, its class, and
its score or an explicit "excluded".

Note: **resumable** is a voice-session state (`docs/adr/0010`) and voice is not
built. The foundation defines the marker; do not invent a resumable row here.

**j. History — empty.** No interviews yet. Must not feel broken, and must not
compensate with encouragement.

## 8. Accessibility and interaction

- **Keyboard-first.** Every action and every deliberate click reachable without a
  mouse, with the foundation's designed focus ring visible on each.
- **Charts are not images.** Every sparkline, bar and trend line needs an accessible
  text equivalent — the foundation's sparklines carry `role="img"` with an
  `aria-label` stating the actual movement ("Score declined from 7.2 to 6.4").
  Follow that. A trend the screen reader cannot read is a trend half the product's
  claim is invisible in.
- **No meaning by colour alone.** Regression must be distinguishable from progress
  without relying on hue — the foundation uses a dashed stroke and a distinct end
  marker for exactly this reason.
- **Every label paired with its control** via `for`/`id` or wrapping. Zero "no
  label associated with a form field" console issues. Carried from Pass 1; Pass 2
  shipped this defect and Pass 3 had to fix it.
- Tabular figures on every column of scores or counts.
- Respect `prefers-reduced-motion` on every transition.
- WCAG AA for all text in both themes; state the ratios for anything borderline.

## 9. Output

Same technical constraints as Pass 1 §9 — plain semantic HTML + CSS, tokens as
custom properties, `data-theme` for light, no component library, no build step,
Tailwind v4 / React 19 / Next.js 16 as the destination.

Additionally:

- **Consume the foundation's tokens; do not redefine them.** The stylesheet should
  read as an extension of `designs/loop-visual-foundation.html`, not a parallel
  system. Pass 2 redeclared the entire palette inline and Pass 3 repeated it —
  do not repeat it a third time. Not one hex literal from the foundation should
  appear in this export's own rules.
- Deliver as **one page containing all ten states** (§7 a–j), **each with a visible
  caption naming it**, dark and light, so the set can be judged together.
- Use realistic data, not lorem. Real topic labels, real concept names from the six
  topics, scores in the 1–10 range the evaluator actually emits, and the four
  dimension names it scores: **correctness, depth, tradeoffs, communication**.
- Static shape and feel only. Data fetching, routing and state are ordinary
  implementation work (`docs/adr/0013`).
- Where a state implies a transition (a trend loading, a report arriving, a click
  into the map), describe the intended motion in a note. Do not build a JS
  prototype.

## 10. How I will judge this

- **State (a) is honest about knowing nothing, and still worth opening.** This is
  the whole issue and it is a judgement call — the reason #11 is HITL. Everything
  else is secondary.
- The page leads with one action, and I know what to do without triaging.
- "Not yet measured" reads as unmeasured everywhere it appears — never as zero,
  never as a bad score, never as a wall of gloom.
- The trend is honest: regression as plain as progress, exclusions visible, no
  number that only rises.
- The proficiency map makes 55 unmeasured concepts survivable to look at.
- Normal, practice and partial are unmistakable at a glance in the history list.
- Nothing on any of the three surfaces flatters, nudges, congratulates, or
  manufactures urgency.
- Charts were authored for the dark ground, verified side by side in both themes.
- It is recognisably the same product as the room and the doorway, built from the
  foundation's tokens rather than beside them.

---

# Pass 5 — Voice Interview Room (issue #13)

> Prompt for Open Design, covering GitHub issue #13 — *Voice interview room: mic,
> playback, interruption, listening indicator*.
> Reads on top of Pass 1's foundation (`designs/loop-visual-foundation.html`), Pass 2's
> delivered room (`designs/interview-room.html`), and Pass 3's doorway
> (`designs/start-interview.html`). Sources: `DESIGN.md` §1 (register), §3 (dark room),
> §5 (interview screen: focused dark room, lit question, subtle audio-reactive element),
> §7 (semantics: practice, partial, resumable) · `docs/adr/0004` (articulation first) ·
> `docs/adr/0005` (voice-first interviewer; no feedback) · `docs/adr/0007` (provider
> routing: Gemini Live speech-to-speech) · `docs/adr/0009` (practice mode) ·
> `docs/adr/0010` (abandoned sessions: 3m drop vs 30m sweep) · `docs/adr/0013`
> (design-first via Open Design).

## 1. What to design

The screen where an interview happens, in **voice mode**. One full-viewport room, in the
states listed in §9. This is the counterpart to Pass 2's text room: it shares the exact
same room architecture and chrome, but replaces the text composer `<textarea>` with a
**voice interaction stage** driven by microphone input, realtime audio playback, and an
audio-reactive listening indicator.

**Build from the delivered system.** `designs/loop-visual-foundation.html` is the
Graphite / Cobalt foundation — tokens, type scale, buttons, dialog, markers, dialogue
register, and the initial `.listen` audio-reactive primitive. `designs/interview-room.html`
is the text room this screen evolves from. Use their custom properties and primitives. Do
not introduce new tokens, a new accent, or a second type scale. If the voice room
genuinely needs something the system lacks, add it in the system's idiom and say so
explicitly in a note.

The foundation already contains a `.focus-room` sketch and a component-scale `.listen`
equalizer at 136px inside a proof sheet (`designs/loop-visual-foundation.html:28,30`).
**That sketch is a starting point, not the answer.** Your job is to translate that
primitive into a full-viewport voice experience that feels calm, focused, and alive
without ever becoming noisy or decorative.

## 2. Why this screen is the hardest in the product

**This is the slice that proves or breaks Loop's central premise.** It is where the
week-3 milestone lands: *"I used Loop to prepare for a real interview."*

`docs/adr/0004` established that the core skill Loop trains is **articulation under
pressure** — explaining a known concept in ~90 seconds with tradeoffs named unprompted.
Typing an answer permits editing, pausing, and backspacing; speaking does not. Voice is the
only mode that tests the actual skill under authentic interview conditions.

**It has the least content in the product and therefore depends most entirely on feel.**
Like the text room, it shows no feedback, no score, no hints, no progress. But in voice
mode there is not even a text composer to anchor the lower half of the screen.
Whether near-emptiness reads as **calm focus** or as a **dead page** is nothing but design.
Per `docs/adr/0013`, this is the highest-attention screen in the product. Treat the
emptiness as the material you are sculpting.

## 3. The composition, decided

These are settled. Do not re-open them; design within them.

**The room is the whole viewport.** Not a modal, not a card in a dashboard shell.
Minimal chrome, dark-ground by default (`[data-theme="dark"]`).

**The question is lit.** The question remains the central anchor of the room. When a probe
arrives, the new probe replaces the previous question (same single-utterance model as Pass 2)
while the interviewer speaks it.

**One prompt at a time.** There is no scrolling message thread, no audio waveforms stacked
like voice memos, and no chat bubbles. The interviewer is a spoken voice in the room, not a
voice note in WhatsApp.

**Header matches Pass 2.** Wordmark (`Loop`), quiet session context (`System design · Big tech · Standard`),
transcript toggle, and the persistent `End` button.

## 4. The listening indicator — the one permitted signal

The interview screen shows no feedback, no hints, no score, no progress (`docs/adr/0005`).

**Why one signal is permitted:** Voice silence is ambiguous in a way text silence is not.
A candidate who has just finished speaking into a mic and hears nothing cannot tell whether
the system is considering their answer, dropped the connection, or failed entirely. So one
signal is permitted: an **audio-reactive element conveying system state** — that it is
listening, that it heard, that it is speaking.

**The boundary you must never cross:** It conveys system state only, never judgement of the
answer. It carries no correctness hint, no sentiment animation, no nodding or shaking,
no encouragement, and no color shift based on answer quality. The moment the indicator
implies anything about how well the user answered, the product's premise breaks.

The indicator must express five distinct physical lifecycle states:

1. **Interviewer speaking**: The interviewer's synthesized voice is actively playing.
   The indicator conveys incoming speech cadence / presence.
2. **Candidate speaking**: The candidate is talking into the mic. The indicator responds
   subtly to candidate audio energy, proving the mic is hot and hearing them.
3. **The deliberate pause (700–1200ms)**: The candidate has stopped speaking. Before the
   interviewer responds, the system injects a configurable pause (`docs/adr/0005`, Issue #13).
   This reads as thoughtful human consideration rather than robotic ping-pong, and masks
   model latency jitter. The indicator must show a calm "holding / reflecting" state — not a
   frantic spinning loading spinner.
4. **Interruption mid-answer**: The candidate speaks while the interviewer is talking.
   The interviewer's audio stops instantly, and the indicator snaps cleanly from interviewer
   playback to candidate listening.
5. **Muted / idle**: The candidate has muted their mic. Unmistakable, quiet muted state
   with a hotkey hint (`Space` or `M`).

## 5. The fallback — provider kill-switch and degradation to text

Per `docs/adr/0005` and `docs/adr/0007`, the voice path connects directly to Gemini Live
speech-to-speech, with text-over-HTTP as the guaranteed fallback. Issue #13's acceptance
criteria includes: **"Provider kill-switch test passes: the session continues in text mode."**

If WebRTC / WebSocket transport drops or audio hardware disconnects mid-interview:
- The session **must not be dropped or lost**.
- The voice stage morphs cleanly into Pass 2's text composer (`textarea` + `Submit ⌘↵`).
- A calm banner notifies the candidate: *"Voice connection unavailable · Continuing in text mode"*.
- The question and interview progress remain intact.

## 6. Transcript — hidden by default

Same rule as Pass 2, and for the same reason (`docs/adr/0004`):
Reading your own transcribed words while speaking invites self-correction that a real
interview does not permit. Articulation under pressure is the skill being trained.
The transcript toggle exists as an escape hatch; the default remains closed.

When toggled open during a voice session, it renders the conversation reference panel
(reusing Pass 2's transcript styling) without hijacking focus or interrupting the live audio.

## 7. What must never appear

Absent, not merely styled down. If it can be reached for later, it is wrong:

- **Any correctness or quality signal** — no sentiment pulse, no green/amber/red color
  coding, no "great point!" or positive reinforcement.
- **A progress bar, a question counter, a turn counter, a timer, or anything implying pace.**
  The turn cap and probe budget exist in the state machine and must never be visible or
  inferable. Do not render elapsed call timers (`00:38`), countdown clocks, or segment dots.
- **AI avatar, 3D face, animated lips, glowing sci-fi orb, or assistant mascot.** Loop is
  a calibrated measuring instrument, not a toy.
- **Waveform clutter.** Do not turn the room into an audio workstation (no multi-track
  timelines or scrubbers).
- **Encouraging micro-copy** of any kind.
- **System difficulty value (1–5)**.

## 8. Tone inside the room

Instrument shell, human in the voice.

The chrome, buttons, indicators, and dialogs are cold Graphite / Cobalt: neutral, precise,
measured. The warmth in the room comes exclusively through the interviewer's spoken persona
in candidate headphones — a realistic, polite, rigorous interviewer.

## 9. States to deliver

Deliver as **one page containing all twelve states**, dark and light, at desktop and
~400px mobile, **each with a visible caption naming it**:

**a. Room ready / Interviewer speaking question.** The session begins. The initial question
is lit on screen; the interviewer is speaking it out loud. The indicator shows interviewer
audio playback activity.

**b. Candidate answering (speaking).** The question is lit. Candidate is speaking into
their mic. The indicator is actively responsive to user voice input.

**c. The deliberate pause (700–1200ms).** Candidate finished speaking. The system holds its
deliberate pause before the interviewer replies. The indicator conveys steady, thoughtful
presence — calm, not frozen.

**d. Interviewer probe / follow-up.** The interviewer is speaking a probe. The lit prompt
has transitioned to the follow-up text with a quiet `FOLLOW-UP` eyebrow; the referent is
gone per Pass 2 §3.

**e. Interruption mid-answer.** The candidate has cut in while the interviewer was speaking.
The interviewer's playback has cut off, and the indicator instantly shows candidate speech
active.

**f. Mic muted.** Candidate has muted their mic. Clear, calm muted badge / indicator with
keyboard hint to resume (`Press Space or M to unmute`).

**g. Transcript open.** The live voice room with the transcript reference drawer / side
panel toggled open, displaying previous turns while the current turn remains active.

**h. Practice voice room.** A voice interview running in Practice mode (`docs/adr/0009`).
Identical to (b) with the quiet, persistent `.marker.practice` ("Practice · Excluded from
Readiness Verdict") visible in the header.

**i. Degraded to text mode (kill-switch / voice loss).** Voice transport failed or provider
errored mid-session. The room has seamlessly transitioned to the Pass 2 text composer
(`textarea` + `Submit ⌘↵`), with a non-alarming banner stating the session continues in
text mode without data loss.

**j. Audio hardware / permission error.** Microphone access denied by browser or input
device disconnected. A clear, actionable error banner with retry and check permissions
action, without breaking room composition.

**k. Ending — confirmation dialog.** Candidate clicks `End`. Modal dialog confirms
irreversible ending using the exact Pass 2 copy:
> **End this session?**
> This interview will be evaluated as partial and excluded from the readiness verdict.
> `[Keep working]` `[End session]`

**l. Interview complete.** The machine reached its turn cap or the candidate ended the
session. Both look identical. Copy in the established register:
> This interview is complete.
> Your report is being prepared.

## 10. Accessibility and interaction

- **Full keyboard operability:**
  - `Space` or `M`: Mute / unmute microphone.
  - `I` or `Space` (when interviewer is speaking): Manual interrupt hotkey as an accessible
    fallback to natural voice barge-in.
  - `T`: Toggle transcript open / closed.
  - `Esc`: Close transcript or close ending dialog.
- **Visible focus:** Every interactive control carries the foundation's two-layer focus
  ring (`--color-focus`).
- **Live region announcements:** Question and follow-up updates announced via
  `aria-live="polite"` with `aria-atomic="true"`.
- **Form pairing:** All buttons and interactive controls strictly paired with labels and
  ARIA attributes (`aria-label`, `aria-pressed`, `role="switch"`).
- **Reduced motion:** Under `prefers-reduced-motion: reduce`, all reactive audio animations
  fall back to static, steady bars or clean opacity steps.
- **WCAG AA contrast:** Verified on dark and light grounds for all text and UI boundaries.

## 11. Technical output constraints

Same technical constraints as Passes 1–4:
- Plain semantic HTML + CSS. No external library dependencies, no runtime CSS-in-JS.
- Target stack: Next.js 16 / React 19 / Tailwind CSS v4.
- **Consume foundation tokens; do not redefine them.** Use the custom properties from
  `designs/loop-visual-foundation.html`. Not one raw hex literal in component styling.
- Deliver as **one page containing all twelve states** (§9 a–l), **each with a visible
  caption naming it**, dark and light modes, ready to judge as a cohesive whole.
- Where states imply transitions (audio-reactive modulation, deliberate pause easing,
  barge-in cutoff, text degradation slide-in), describe the intended timing and motion curve
  in CSS notes. Do not build complex JS mock engines.

## 12. How I will judge this

- **The room feels calm, focused, and alive — not like a dead page.** This is the whole
  challenge of the voice room and it is a judgement call.
- The question is unmistakably lit and present as the intellectual anchor.
- The listening indicator conveys system state with precision, and carries **zero** implied
  judgement, score, or feedback.
- Interruption and the deliberate pause have clear, natural visual expressions.
- The degradation to text mode feels like a robust feature, not a catastrophic crash.
- Nothing on screen implies turn count, pace, elapsed time, or performance.
- Recognisably the same product as the text room and doorway, built strictly from the
  Graphite / Cobalt tokens.
