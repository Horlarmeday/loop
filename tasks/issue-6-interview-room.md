# Issue #6 — Interview room UI (text)

Branch: `6-interview-room-ui`
Design source: `designs/interview-room.html` (Open Design, Pass 2 export — 12 states)
Brief: GitHub issue #6 · `DESIGN.md` §5 · `DESIGN-PROMPT.md` Pass 2 · workflow: `DESIGN-WORKFLOW.md`
Decisions: `docs/adr/0004`, `0005`, `0009`, `0010`, `0011`, `0013`

---

## 0. Read before writing any code

**Read `DESIGN-WORKFLOW.md` first.** It governs how this export becomes code, and
the single rule that matters most here:

> **The HTML export is a spec for the look, not the code.** Do not paste it in
> verbatim.

Concretely, for this issue that means:

- **Real components**, built once and reused. The export repeats the room header,
  composer and prompt markup across 12 `<section class="view">` blocks because it
  is a proof sheet showing every state on one page. The shipped room is **one**
  component tree driven by state — not 12 copies.
- **Tokens, never hex.** The export redeclares the whole Graphite palette inline
  (83 `--color-*` declarations). `src/app/globals.css` already owns these under
  identical role names, mapped into Tailwind v4 `@theme`. Consume
  `bg-background-base`, `text-text-secondary`, `border-border-subtle` etc. **No
  hex value from the export may appear in `src/`.**
- **Real data and state** from the existing API, not the export's placeholder
  copy about notification systems.
- **Accessibility and keyboard** are ours to add; the export only gestures at them.

Then read `DESIGN.md` §5 and `DESIGN-PROMPT.md` Pass 2 §5 and §7 in full. §5 is the
list of things that must be **absent, not merely styled down**, and it is the
issue's hardest acceptance criterion.

---

## 1. Decisions taken up front

Settled with the user before planning. Do not re-open these; implement within them.

| # | Decision | Consequence |
|---|---|---|
| D-A | **No token streaming.** Keep `generate()`; the designed `waiting` state is the answer to latency. | Issue-6 AC "streaming response" is satisfied by the waiting state. Real streaming is a later issue. A question that types itself out would read as a chat client, which §3 of the Pass 2 brief forbids. |
| D-B | **`POST /api/sessions/[id]/end`** dispatches `FINISH{MANUAL_END}` → `COMPLETED`. | Makes the end dialog's copy honest today. Records the substantive-answer count in state for the later Evaluator; builds **no** evaluation and **no** `ABANDONED` status. |
| D-C | **Build all four orphan states**, including the practice creation path. | Failure states wire to errors the route already returns. Practice becomes reachable end to end. Expired renders for a dead session but its 30-minute sweep is **not** built. |
| D-D | **Room at `/interview/[id]`, plus a fully designed setup screen.** | Setup needs a **Pass 3 Open Design export** (task 2). Room implementation proceeds in parallel and is not blocked on it. |
| D-E | **Practice = explicit opt-in at setup**, difficulty fixed below default. | No proficiency-derived difficulty function is invented. Honours ADR 0009's user-facing intent (freedom preserved, verdict protected). |
| D-F | **Unusable response (502) becomes retryable.** | Deliberate, documented change to issue 5's error handling — see §3. |
| D-G | **jsdom + Testing Library** for Tier-1 component tests, plus real browser verification. | New devDeps justified by a UI-shaped issue, which is the named need [[adr-0008]] requires before a dependency is added. |

---

## 2. Defects in the export — fix before extraction

Found by reading and grepping the delivered file. Precedent: issue 2 fixed export
defects before extraction rather than inheriting them.

### X1 — Stray `.springboot` token · trivial

`designs/interview-room.html:140` contains a bare `.springboot` between the
`.dialog-actions` rule and `.failure`. It is junk from generation, and it is not
inert: with no `{` after it, the parser joins it to the next selector as a
descendant combinator, so the rule becomes `.springboot .failure { … }`. Since no
`.springboot` element exists, **`.failure` never matches** in the export as
delivered — the three failure states are rendering unstyled layout.

- [ ] Delete the stray line
- [ ] Re-render and confirm the three failure states now pick up `.failure` layout

AC: the failure states render with their intended grid and gap; no invalid
selector remains in the file.

### X2 — `forgroep` label typo · trivial, but load-bearing

`:216` — `<label forgroep="probe-answer">` instead of `for=`. The other four
textareas pair correctly (`idle-answer`, `long-answer`, `transcript-answer`,
`practice-answer`).

This is **exactly the carried requirement from issue 2's D5**: "every label paired
with its control via `for`/`id`, and zero 'no label associated' console issues on
any screen built from them." The first screen built under that requirement ships
with one broken.

- [ ] Fix to `for="probe-answer"`
- [ ] Confirm zero "no label associated with a form field" issues across all 12 states

AC: Chrome reports zero label-association issues on the export and on the shipped room.

### X3 — Note the token redeclaration (no fix to the export)

The export redeclares the palette inline rather than importing the foundation.
That is correct for a standalone proof sheet and wrong for shipped code. No change
to the export — this is recorded so the extraction does not copy it.

- [ ] Verify every role name used by the room already exists in `globals.css`
      (checked during planning: they do — `--color-accent`, `--color-danger`,
      `--color-unmeasured`, the background/border/text ramps all match)
- [ ] Record any token the room genuinely needs that the foundation lacks, and add
      it in the foundation's idiom rather than inventing a local one

---

## 3. Backend work

The room cannot be built against the current API alone. Each item below exists
because a delivered design state has no producer.

### B1 — End-session endpoint (D-B) · medium

No route can end a session. `MANUAL_END` exists in the machine and nothing reaches it.

- [ ] `POST /api/sessions/[id]/end` → `endInterviewSession({ sessionId, userId })`
      in `src/lib/interview/service.ts`
- [ ] Service: load session, guard `NOT_FOUND` / `FORBIDDEN` / `NOT_ACTIVE`,
      rehydrate or parse state, dispatch `next(state, { type: 'FINISH', reason: 'MANUAL_END' })`
- [ ] Persist `status: COMPLETED`, `endedAt`, `state`, in one transaction, guarded
      on `status: 'ACTIVE'` (matching the existing optimistic-write pattern)
- [ ] Count substantive answers (USER messages) into the persisted state so the
      later Evaluator can apply ADR 0010's ≥3 threshold. **Do not** build the
      evaluation, the `ABANDONED` status, or the partial flag itself
- [ ] Route maps `SessionError` codes to 404/403/409 exactly as the messages route does

AC: ending an active session returns 200 and leaves it `COMPLETED` with
`completionReason: 'MANUAL_END'`; ending an already-completed session returns 409;
another user's session returns 403.

### B2 — Unusable response becomes retryable (D-F) · medium

**This is a behaviour change to issue 5 and must be recorded as a deliberate deviation.**

Today in `advanceInterviewSession`, a `ModelResponseError` (502) persists the
candidate message and sets `status: FAILED`. The delivered design for
`unusable-response` says *"Your answer is saved. Retry to continue from here."* —
but a `FAILED` session rejects the next answer with `NOT_ACTIVE`. **The designed
retry button cannot work against the current backend.**

`ModelUnavailableError` (429/503) already does the right thing: rethrow, leave the
session `ACTIVE`, persist nothing.

- [ ] Treat `ModelResponseError` like the transient errors: leave the session
      `ACTIVE`, do **not** persist the unresponded candidate turn, rethrow
- [ ] Keep recording billed usage on the failure path — a blocked or truncated
      response is still charged (the existing `! ` note explains why)
- [ ] Session-creation failure (`createInterviewSession`) keeps marking `FAILED`;
      there is no turn to retry into and no room to return to
- [ ] Update `src/lib/interview/service.test.ts` for the changed expectation

AC: after a 502 on a turn, the session is still `ACTIVE`, no orphan USER message
exists, the same answer resubmits successfully, and billed usage is still recorded.

### B3 — Practice creation path (D-C, D-E) · medium

`createSessionConfig` hardcodes `practice: false`, so state (h) is unreachable.

- [ ] Extend `sessionConfigInputSchema` with `practice: z.boolean().default(false)`
      — still `.strict()`, and **difficulty stays absent from user input**
      (ADR 0009: the system owns difficulty)
- [ ] `createSessionConfig` sets `practice` from input and, when practice is true,
      a difficulty below `DEFAULT_DIFFICULTY`
- [ ] Confirm `Session.practice` column and `config.practice` agree on write —
      the existing `! ` note in `config.ts` explains why a silent default is unsafe
- [ ] Extend `src/lib/session/config.test.ts`

AC: posting `practice: true` yields a session with `practice: true` on both the
column and the config, and a difficulty below the default; omitting it yields
today's behaviour unchanged.

### B4 — Session read for the room · small

The room loads at a URL and must render the right state on a cold reload.

- [ ] `GET /api/sessions/[id]` already returns session + messages + parsed config;
      confirm it also returns `state` (phase, `currentQuestion`, `isCompleted`)
- [ ] Add the current prompt (latest ASSISTANT message) and the transcript array
      to the payload shape the room consumes
- [ ] Do **not** leak `turnCap`, `probeBudget`, `turnCount`, `probesCount`,
      `questionIndex`, or `difficulty` to the client. See §4 G1 — these must not
      be visible **or inferable**, and shipping them in a JSON payload makes them
      inferable by anyone who opens devtools

AC: the room renders correctly after a hard refresh mid-interview, and the network
payload contains none of the forbidden counters.

---

## 4. The room — component work

### G1 — The governing constraint (verify continuously, not at the end)

Pass 2 §5: **absent, not merely styled down. If it can be reached for later, it is wrong.**

Forbidden anywhere in the room, including by implication or arrangement:

- correctness feedback of any kind, including implied acknowledgement
- hints, nudges, suggested talking points
- a score, rating, or partial evaluation
- **a progress bar, question counter, turn counter, timer, or anything implying pace** —
  the turn cap (8/16/26) and probe budget (1/2/3) exist and must never be visible or inferable
- encouraging micro-copy
- the system-owned difficulty value

Permitted, quietly, as context: topic, style, length — the things the user chose.
The export renders these as `System design · Realistic · Long` in the header.

> Note a copy mismatch to resolve: the export shows style as `Realistic`, but
> `SessionStyle` is `'startup' | 'big tech' | 'tough'`. Map to real config values
> and pick display labels; do not invent a fourth style.

- [ ] After the room is built, grep `src/app/interview/` for counter-shaped
      rendering and confirm the DOM of a mid-interview room contains no turn or
      question index
- [ ] Confirm the `/api/sessions/[id]` payload omits them (B4)

### G0 — Shared primitives, built before the room · small

Three primitives are built first because the room is not their only consumer and
because two of them prevent a defect class rather than merely saving keystrokes.
Everything else is **extracted on second use**, not anticipated — see
`DESIGN-WORKFLOW.md`, "When something enters the shared inventory."

Spec comes from `designs/loop-visual-foundation.html` (every primitive in every
state, including `focus-visible`), which issue 2 delivered and D5 explicitly
deferred the React implementation of: *"the Next.js form primitives will be
written fresh."*

- [ ] `Button` — variants `primary` / `secondary` / `danger` / `ghost`, plus
      `disabled`. Used 6+ times in the room and by every screen after it. Focus
      ring is a designed element, not a browser default
- [ ] `Dialog` — focus trap, `Esc` to close, focus restored to the invoking
      control, `role="dialog"`, `aria-modal`. Hand-rolling this per screen is how
      accessibility bugs ship; the room's end-session dialog is load-bearing
      (Pass 2 §7f)
- [ ] `Field` — pairs a label to its control via `for`/`id` **structurally**, so an
      unpaired label is not expressible. This is issue 2's carried D5 requirement,
      and the defect is not hypothetical: the delivered export shipped
      `forgroep=` (X2)

Deliberately **not** built up front, to avoid designing an API against a single
consumer: `Header`, `Banner`, `Marker`, `TerminalState`. These are spec'd in the
foundation but have exactly one consumer today. Build them inside the room; extract
when the report or dashboard needs them and the seam is visible.

AC: the three primitives render every state from the foundation, are keyboard
operable, and the room consumes them rather than re-minting markup.

### G2 — Route and shell · medium

- [ ] `src/app/interview/[id]/page.tsx` — server component: fetch session, redirect
      or render terminal states for non-`ACTIVE` sessions
- [ ] Client component owning room state. **The room is the whole viewport** —
      not a panel in an app shell, no global nav (Pass 2 §3)
- [ ] Theme: the export sets `data-theme="dark"` on `<html>`; `globals.css` already
      defaults to system with a `data-theme` override. The room is dark by design
      (`DESIGN.md` §3) — decide and record whether the room forces dark or follows
      the shell, and make light legible either way since both themes are delivered

### G3 — State model · medium

One component tree, not 12. Derive the view from real state rather than a
`data-state` string copied from the proof sheet:

| View | Driven by |
|---|---|
| idle / answering | phase `ASKING`, composer empty vs non-empty |
| probe | phase `PROBING` — render the follow-up marker |
| waiting | in-flight request to the messages route |
| transcript | local UI toggle, **always closed on load** |
| ending | local UI toggle (dialog) |
| complete | `isCompleted` / `status: COMPLETED` |
| practice | `config.practice` — orthogonal to the others, not a 13th view |
| provider-unavailable / quota-exhausted / unusable-response | 503 / 429 / 502 from the route |
| expired | session not `ACTIVE` and not cleanly completed |

- [ ] **Practice is a modifier, not a state.** The export renders it as a separate
      `view`, but a practice session can also be answering, waiting, probing or
      failing. Model it as a flag on the room, or practice breaks the moment the
      user types
- [ ] Same for the failure states: they are a banner over a room that still has a
      question and a saved answer, not replacement screens

### G4 — Components to build · large

Built once, reused across states (`DESIGN-WORKFLOW.md`). These compose the G0
primitives — `Button`, `Dialog` and `Field` are already built by this point and are
consumed here, not re-minted:

- [ ] `RoomHeader` — wordmark, session context, transcript toggle, end control.
      The end control is **always visible and always reachable** (Pass 2 §7f)
- [ ] `Prompt` — the lit question. `aria-live="polite"`, `aria-atomic="true"`.
      Optional follow-up marker for probes. **Not a chat bubble, no avatar, no
      name badge** (Pass 2 §6) — a voice in a room
- [ ] `Composer` — label paired to textarea (X2's requirement), grows without the
      question falling out of the room, `⌘↵` submit hint
- [ ] `WaitingIndicator` — the seven pulsing bars. **System state, never judgement**:
      it must not read as the interviewer thinking hard about a weak answer
- [ ] `TranscriptPanel` — reference beside the live question, not the room's new
      centre of gravity; keeps prompt and input reachable; `Esc` dismisses
- [ ] `EndSessionDialog` — `role="dialog"`, `aria-modal`, focus trap, `Esc` closes,
      focus returns to the end control. Copy **verbatim** from the export
- [ ] `FailureBanner` — three variants, `role="alert"`, banner not modal,
      **never echoes raw error text** (matching the route's existing masking)
- [ ] `PracticeMarker` — foundation's practice marker plus "Excluded from Readiness
      Verdict". Persistent, quiet, never a badge and never a warning
- [ ] `TerminalState` — complete and expired. **All endings look identical**
      (Pass 2 §7g): no reason given, because naming "we're out of time" retroactively
      reveals the turn cap

### G5 — Behaviour · large

- [ ] Submit: `POST /api/sessions/[id]/messages`; answer leaves the screen; waiting;
      new prompt replaces the old (one prompt at a time, no scrolling thread)
- [ ] **Preserve the typed answer across every failure.** Losing it is "the failure
      that would actually make them close the tab" (Pass 2 §7i). The answer must
      survive a 429, 503 and 502, and repopulate the composer on retry
- [ ] Retry resubmits the preserved answer (depends on B2 for the 502 case)
- [ ] Quota-exhausted disables retry and surfaces `Retry-After` as a wait, without
      a countdown that reads as a timer
- [ ] End → dialog → `POST .../end` → complete state
- [ ] Transcript toggle; **closed on every load**, including after a refresh
      mid-interview (ADR 0004 — it is a crutch, not a layout preference)
- [ ] Completion: dwell on the complete state. It is "a real state with a real
      dwell time, not a flash before a redirect"

### G6 — Accessibility and keyboard · medium

- [ ] Whole room operable without a mouse: submit (`⌘↵`), toggle transcript,
      end session, dismiss dialog (`Esc`)
- [ ] Visible `focus-visible` on every control — the foundation makes the focus ring
      a designed element
- [ ] A new interviewer utterance replacing the old is announced. The export uses a
      live region on the prompt; verify it actually announces on replacement
- [ ] `prefers-reduced-motion` respected on every transition **including the waiting
      indicator** — the export pins the bars static, which must survive extraction
- [ ] WCAG AA for all text in both themes. The room is dim by design; **measure,
      do not assume**, and state ratios for anything borderline
- [ ] Zero "no label associated with a form field" console issues

---

## 5. Setup screen (D-D)

Gated on design, and does not block the room.

- [ ] Add a **Pass 3 — Session setup** brief to `DESIGN-PROMPT.md`, in the shape of
      Passes 1 and 2: what to design, what is forbidden, states, output constraints
- [ ] User runs it through Open Design; export lands in `designs/`
- [ ] Build from that export, consuming foundation tokens
- [ ] Inputs: topic, style, length, **practice opt-in** (B3). Difficulty is never
      offered — the system owns it (ADR 0009)
- [ ] `POST /api/sessions` → redirect to `/interview/[id]`

**Forbidden on setup too:** no difficulty control, no readiness score, no
encouraging copy.

### Harness disposition

`src/app/page.tsx` is the issue-4/5 debug harness — raw session ids, token counts,
cost readouts, concept pills, a phase badge. Several of those are **forbidden in
the room** and none belong in a production front door (CLAUDE.md: no debugging
artifacts).

- [ ] Move it to `/dev` or delete it. Decide with the user before deleting; the
      live-persona script and manual turn-driving may still depend on it

---

## 6. Testing (D-G)

Per ADR 0011, Tier 1 only: fast, deterministic, **no model calls**.

- [ ] Add `@testing-library/react`, `@testing-library/user-event`, `jsdom`
- [ ] Widen `vitest.config.mts` `include` to `src/**/*.test.{ts,tsx}`; add a jsdom
      environment for component tests while keeping node for the existing suite
      (vitest projects, or `environmentMatchGlobs`) — **the existing 115 node tests
      must keep passing unchanged**

Component tests must assert the load-bearing invariants, not styling:

- [ ] Transcript is closed on mount, and on remount after a mid-interview reload
- [ ] **No score, progress, counter, timer or hint renders in any state** — assert
      on the rendered output of a mid-interview room, the direct test of G1
- [ ] End control is present and reachable in every non-terminal state
- [ ] Typed answer survives 429, 503 and 502 and repopulates on retry
- [ ] Keyboard: `⌘↵` submits, `Esc` closes transcript and dialog
- [ ] Dialog traps focus and restores it to the end control on close — test the
      behaviour on the G0 `Dialog` primitive, and the wiring on the room
- [ ] Practice marker renders whenever `config.practice`, across phases
- [ ] All endings render identical copy regardless of `completionReason`

Route/service tests in the existing style:

- [ ] `POST .../end` — success, 409 on completed, 403 on another user
- [ ] B2's changed 502 behaviour — session stays `ACTIVE`, no orphan message
- [ ] B3 — practice config round-trips

### Browser verification (Always Works™)

Tests are not evidence the room feels right. Per CLAUDE.md's 30-second reality check:

- [ ] Run the real app; drive a real interview against Gemini end to end
- [ ] Observe **every one of the 12 states** in the browser — dark and light,
      desktop and ~400px. Screenshot each
- [ ] Force each failure: 429, 503, 502. Confirm the answer survives all three
- [ ] Confirm zero console errors and zero label-association issues
- [ ] Measure contrast on the dim surfaces rather than assuming

---

## 7. The HITL judgement

Issue #6's criterion — *"reads as calm focus rather than a dead page"* — is a
judgement the user makes, not one this plan can assert. Issue 2 left it as an open
question precisely because a 136px proof-sheet panel could not settle it.

- [ ] Present the idle state (a) at **full viewport**, dark, desktop and mobile,
      and get an explicit call
- [ ] Record the verdict and any change requested in the Review section below

Everything else in this issue is secondary to that call. Do not close the issue
without it.

---

## 8. Sequencing

1. §2 export defects (X1, X2) — minutes, and X2 is a standing requirement
2. §3 backend (B1, B2, B3, B4) — unblocks the states that have no producer
3. §4 room (G0 primitives → G2 → G3 → G4 → G5 → G6) — the substance. G0 is roughly
   half a day and precedes the room; G1 is a constraint verified throughout, not a step
4. §6 tests alongside §4, not after
5. §5 setup once the Pass 3 export lands (parallel; not blocking)
6. §7 HITL judgement before closing

---

## 9. Out of scope

Per the issue, explicitly:

- **Voice** — mic capture, playback, interruption, listening indicator
- **Abandonment and resumption UI** — including the 30-minute sweep and its cron;
  the expired state renders but nothing produces it on a timer
- **The report** — the complete state says a report is being prepared; the
  Evaluator is issue-6-adjacent but not this issue
- **Token streaming** (D-A)
- **Proficiency-derived difficulty** (D-E)
- **Partial evaluation and `ABANDONED`** (D-B) — the answer count is recorded for
  a later consumer, nothing more

---

## Review

*Written as work lands — decisions taken, deviations from this plan, testing
evidence, discovered limitations.*
