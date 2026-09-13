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

- [x] Delete the stray line
- [x] Re-render and confirm the three failure states now pick up `.failure` layout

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

- [x] Fix to `for="probe-answer"`
- [x] Confirm zero "no label associated with a form field" issues across all 12 states
      — all five textareas now pair via `for`/`id`; browser confirmation pending
      with the §6 browser pass

AC: Chrome reports zero label-association issues on the export and on the shipped room.

### X3 — Note the token redeclaration (no fix to the export)

The export redeclares the palette inline rather than importing the foundation.
That is correct for a standalone proof sheet and wrong for shipped code. No change
to the export — this is recorded so the extraction does not copy it.

- [x] Verify every role name used by the room already exists in `globals.css`
      (confirmed by grep over the full role list — none missing)
- [x] Record any token the room genuinely needs that the foundation lacks, and add
      it in the foundation's idiom rather than inventing a local one — one added:
      `@keyframes room-pulse`, since keyframes cannot live in a utility class

---

## 3. Backend work

The room cannot be built against the current API alone. Each item below exists
because a delivered design state has no producer.

### B1 — End-session endpoint (D-B) · medium

No route can end a session. `MANUAL_END` exists in the machine and nothing reaches it.

- [x] `POST /api/sessions/[id]/end` → `endInterviewSession({ sessionId, userId })`
      in `src/lib/interview/service.ts`
- [x] Service: load session, guard `NOT_FOUND` / `FORBIDDEN` / `NOT_ACTIVE`,
      rehydrate or parse state, dispatch `next(state, { type: 'FINISH', reason: 'MANUAL_END' })`
- [x] Persist `status: COMPLETED`, `endedAt`, `state`, guarded on `status: 'ACTIVE'`
      (single update, so no transaction needed — see Review)
- [x] Count substantive answers (USER messages) into the persisted state so the
      later Evaluator can apply ADR 0010's ≥3 threshold. **Do not** build the
      evaluation, the `ABANDONED` status, or the partial flag itself
- [x] Route maps `SessionError` codes to 404/403/409 exactly as the messages route does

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

- [x] Treat `ModelResponseError` like the transient errors: leave the session
      `ACTIVE`, do **not** persist the unresponded candidate turn, rethrow
- [x] Keep recording billed usage on the failure path — a blocked or truncated
      response is still charged (the existing `! ` note explains why)
- [x] Session-creation failure (`createInterviewSession`) keeps marking `FAILED`;
      there is no turn to retry into and no room to return to
- [x] Update `src/lib/interview/service.test.ts` for the changed expectation

AC: after a 502 on a turn, the session is still `ACTIVE`, no orphan USER message
exists, the same answer resubmits successfully, and billed usage is still recorded.

### B3 — Practice creation path (D-C, D-E) · medium

`createSessionConfig` hardcodes `practice: false`, so state (h) is unreachable.

- [x] Extend `sessionConfigInputSchema` with `practice: z.boolean().default(false)`
      — still `.strict()`, and **difficulty stays absent from user input**
      (ADR 0009: the system owns difficulty)
- [x] `createSessionConfig` sets `practice` from input and, when practice is true,
      a difficulty below `DEFAULT_DIFFICULTY` (`PRACTICE_DIFFICULTY = 2`)
- [x] Confirm `Session.practice` column and `config.practice` agree on write —
      `createInterviewSession` already writes `practice: config.practice`
- [x] Extend `src/lib/session/config.test.ts`

AC: posting `practice: true` yields a session with `practice: true` on both the
column and the config, and a difficulty below the default; omitting it yields
today's behaviour unchanged.

### B4 — Session read for the room · small

The room loads at a URL and must render the right state on a cold reload.

- [x] `GET /api/sessions/[id]` returns session + messages + parsed config.
      **Deviation:** `state` is deliberately *not* returned — it carries
      `turnCount`, `probesCount` and `questionIndex`, which G1 forbids. The room
      derives what it needs from `status` and the prompt (see Review)
- [x] Add the current prompt (latest ASSISTANT message) and the transcript array
      to the payload shape the room consumes
- [x] Do **not** leak `turnCap`, `probeBudget`, `turnCount`, `probesCount`,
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

- [x] After the room is built, grep `src/app/interview/` for counter-shaped
      rendering and confirm the DOM of a mid-interview room contains no turn or
      question index — grep returns nothing; browser confirmed no counter reaches
      the served HTML, RSC payload included
- [x] Confirm the `/api/sessions/[id]` payload omits them (B4) — live payload
      carries only `sessionId, status, practice, context, prompt, transcript`

### G0 — Shared primitives, built before the room · small

Three primitives are built first because the room is not their only consumer and
because two of them prevent a defect class rather than merely saving keystrokes.
Everything else is **extracted on second use**, not anticipated — see
`DESIGN-WORKFLOW.md`, "When something enters the shared inventory."

Spec comes from `designs/loop-visual-foundation.html` (every primitive in every
state, including `focus-visible`), which issue 2 delivered and D5 explicitly
deferred the React implementation of: *"the Next.js form primitives will be
written fresh."*

- [x] `Button` — variants `primary` / `secondary` / `danger` / `ghost`, plus
      `disabled`. Used 6+ times in the room and by every screen after it. Focus
      ring is a designed element, not a browser default
- [x] `Dialog` — focus trap, `Esc` to close, focus restored to the invoking
      control, `role="dialog"`, `aria-modal`. Hand-rolling this per screen is how
      accessibility bugs ship; the room's end-session dialog is load-bearing
      (Pass 2 §7f)
- [x] `Field` — pairs a label to its control via `for`/`id` **structurally**, so an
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

- [x] `src/app/interview/[id]/page.tsx` — server component: fetches the session,
      `notFound()` for missing/forbidden. Terminal-state *rendering* is G3's
      state model; the route resolves `EXPIRED` vs `COMPLETED` via `toRoomView`
- [x] Client component owning room state. **The room is the whole viewport** —
      not a panel in an app shell, no global nav (Pass 2 §3)
- [x] Theme: **the room pins `data-theme="dark"` on its own container**, not on
      `<html>` — decided and recorded in the Review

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

- [x] **Practice is a modifier, not a state.** The export renders it as a separate
      `view`, but a practice session can also be answering, waiting, probing or
      failing. Model it as a flag on the room, or practice breaks the moment the
      user types
- [x] Same for the failure states: they are a banner over a room that still has a
      question and a saved answer, not replacement screens

### G4 — Components to build · large

Built once, reused across states (`DESIGN-WORKFLOW.md`). These compose the G0
primitives — `Button`, `Dialog` and `Field` are already built by this point and are
consumed here, not re-minted:

- [x] `RoomHeader` — wordmark, session context, transcript toggle, end control.
      The end control is **always visible and always reachable** (Pass 2 §7f)
- [x] `Prompt` — the lit question. `aria-live="polite"`, `aria-atomic="true"`.
      Optional follow-up marker for probes. **Not a chat bubble, no avatar, no
      name badge** (Pass 2 §6) — a voice in a room
- [x] `Composer` — label paired to textarea (X2's requirement), grows without the
      question falling out of the room, `⌘↵` submit hint
- [x] `WaitingIndicator` — the seven pulsing bars. **System state, never judgement**:
      it must not read as the interviewer thinking hard about a weak answer
- [x] `TranscriptPanel` — reference beside the live question, not the room's new
      centre of gravity; keeps prompt and input reachable; `Esc` dismisses
- [x] `EndSessionDialog` — `role="dialog"`, `aria-modal`, focus trap, `Esc` closes,
      focus returns to the end control. Copy **verbatim** from the export
- [x] `FailureBanner` — three variants, `role="alert"`, banner not modal,
      **never echoes raw error text** (matching the route's existing masking)
- [x] `PracticeMarker` — foundation's practice marker plus "Excluded from Readiness
      Verdict". Persistent, quiet, never a badge and never a warning
- [x] `TerminalState` — complete and expired. **All endings look identical**
      (Pass 2 §7g): no reason given, because naming "we're out of time" retroactively
      reveals the turn cap

### G5 — Behaviour · large

- [x] Submit: `POST /api/sessions/[id]/messages`; answer leaves the screen; waiting;
      new prompt replaces the old (one prompt at a time, no scrolling thread)
- [x] **Preserve the typed answer across every failure.** Losing it is "the failure
      that would actually make them close the tab" (Pass 2 §7i). The answer must
      survive a 429, 503 and 502, and repopulate the composer on retry
- [x] Retry resubmits the preserved answer (depends on B2 for the 502 case) —
      and the *revised* answer if the user edited it, since the composer stays live
- [x] Quota-exhausted disables retry and surfaces the wait as copy, without
      a countdown that reads as a timer
- [x] End → dialog → `POST .../end` → complete state, **only once the server agrees**
- [x] Transcript toggle; **closed on every load**, including after a refresh
      mid-interview (ADR 0004 — it is a crutch, not a layout preference)
- [x] Completion: dwell on the complete state. It is "a real state with a real
      dwell time, not a flash before a redirect"

### G6 — Accessibility and keyboard · medium

- [x] Whole room operable without a mouse: submit (`⌘↵`), toggle transcript,
      end session, dismiss dialog (`Esc`)
- [x] Visible `focus-visible` on every control — the foundation makes the focus ring
      a designed element
- [x] A new interviewer utterance replacing the old is announced. **The export's
      arrangement did not work** — see the Review; one persistent region now owns it
- [x] `prefers-reduced-motion` respected on every transition **including the waiting
      indicator** — the export pins the bars static, which must survive extraction
- [x] WCAG AA for all text in both themes. **Measured, not assumed** — one FAIL
      on a formally-exempt control, recorded in the Review for a decision
- [x] Zero "no label associated with a form field" console issues — structural via
      `Field`; browser confirmation still pending with §6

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

- [x] Add `@testing-library/react`, `@testing-library/user-event`, `jsdom`
- [x] Widen `vitest.config.mts` `include` to `src/**/*.test.{ts,tsx}`; add a jsdom
      environment for component tests while keeping node for the existing suite
      (vitest projects, or `environmentMatchGlobs`) — **the existing 115 node tests
      must keep passing unchanged**

Component tests must assert the load-bearing invariants, not styling:

- [x] Transcript is closed on mount, and on remount after a mid-interview reload
- [x] **No score, progress, counter, timer or hint renders in any state** — assert
      on the rendered output of a mid-interview room, the direct test of G1
- [x] End control is present and reachable in every non-terminal state
- [x] Typed answer survives 429, 503 and 502 and repopulates on retry
- [x] Keyboard: `⌘↵` submits, `Esc` closes transcript and dialog
- [x] Dialog traps focus and restores it to the end control on close — test the
      behaviour on the G0 `Dialog` primitive, and the wiring on the room
- [x] Practice marker renders whenever `config.practice`, across phases
- [x] All endings render identical copy regardless of `completionReason`

Route/service tests in the existing style:

- [x] `POST .../end` — success, 409 on completed, 403 on another user
- [x] B2's changed 502 behaviour — session stays `ACTIVE`, no orphan message
- [x] B3 — practice config round-trips

### Browser verification (Always Works™)

Tests are not evidence the room feels right. Per CLAUDE.md's 30-second reality check:

- [x] Run the real app; drive a real interview against Gemini end to end
- [~] Observe the states in the browser — **partial**: nine of twelve captured at
      desktop; **the room never rendered dark by its own doing** (see the theme
      defect below), and the narrow capture clamped to 500px rather than ~400px
- [x] Force each failure: 429, 503, 502. Confirm the answer survives all three
- [x] Confirm zero console errors and zero label-association issues
- [x] Measure contrast on the dim surfaces rather than assuming (done in G6)

---

## 7. The HITL judgement

Issue #6's criterion — *"reads as calm focus rather than a dead page"* — is a
judgement the user makes, not one this plan can assert. Issue 2 left it as an open
question precisely because a 136px proof-sheet panel could not settle it.

- [x] Present the idle state (a) at **full viewport**, dark, desktop and mobile,
      and get an explicit call
- [x] Record the verdict and any change requested in the Review section below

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

### §2 — Export defects (complete)

**X1.** Deleted the stray `.springboot` at `:140`. Confirmed the mechanism before
fixing: with no `{` following it, the parser joined it to the next selector as a
descendant combinator, making the rule `.springboot .failure { … }`. Since no
`.springboot` element exists in the document, the three failure states were
rendering with no `.failure` layout at all. `.failure` now sits directly after
`.dialog-actions` and applies.

**X2.** `forgroep="probe-answer"` → `for="probe-answer"` at `:216`. All five
textareas (`idle`, `long`, `probe`, `transcript`, `practice`) now pair via
`for`/`id`. Browser confirmation of zero label-association issues is deferred to
the §6 browser pass, since that is where the shipped room is exercised — the
export itself is a design record, not shipped markup.

### §3 — Backend (complete)

**B1 — end-session endpoint.** `endInterviewSession` in `service.ts`, reached by
`POST /api/sessions/[id]/end`. Loads the session, guards
`NOT_FOUND`/`FORBIDDEN`/`NOT_ACTIVE`, parses or rehydrates state, dispatches
`FINISH{MANUAL_END}`, and writes `COMPLETED` + `endedAt` + state guarded on
`status: 'ACTIVE'`.

*Deviation from plan:* the plan said "in one transaction". It is a single
`session.update`, so a transaction would wrap one statement and buy nothing. The
`status: 'ACTIVE'` guard in the `where` clause still gives the optimistic-write
protection the plan wanted — a concurrent end or turn-cap completion loses the
race rather than double-ending.

The USER-message count is persisted onto state as `answerCount` for the later
Evaluator. ADR 0010's ≥3 threshold is **not** applied here, no `ABANDONED` status
was added, and nothing is evaluated — as scoped.

**B2 — unusable response is now retryable.** `ModelResponseError` on the *turn*
path no longer marks the session `FAILED` and no longer persists the unresponded
candidate turn; it bills any carried usage and rethrows. `createInterviewSession`
is unchanged and still fails the session, because a failed opening turn has no
room to return to and no turn to retry into.

This was the design/backend contradiction found during planning: the delivered
`unusable-response` state says *"Retry to continue from here"*, but a `FAILED`
session rejects the next answer with `NOT_ACTIVE`, so the designed button could
not have worked. Two tests now cover it — one asserting the session stays ACTIVE
with spend recorded and no message written, one driving a real resubmission of
the same answer through to a successful probe.

**B3 — practice creation.** `sessionConfigInputSchema` gains
`practice: z.boolean().default(false)`, still `.strict()`. `createSessionConfig`
sets difficulty to `PRACTICE_DIFFICULTY` (2) when practice is true, else
`DEFAULT_DIFFICULTY` (3). Difficulty remains absent from user input — a test
asserts a practice session *with* a supplied difficulty is still rejected, so the
new flag did not open a back door to ADR 0009's rule.

**B4 — session read.** `GET /api/sessions/[id]` now serialises deliberately
instead of returning the raw row.

*Deviation from plan:* the plan's checkbox said to confirm `state` is returned.
It is not, and should not be — `state` carries `turnCount`, `probesCount` and
`questionIndex`, every one of which G1 forbids. The previous
`NextResponse.json(session)` was leaking all of them plus `difficulty`,
`turnCap` and `probeBudget`. The room gets `status`, `practice`, the chosen
config (topic/style/length), the current prompt and the transcript. A test
asserts all six forbidden keys are absent from the serialised body.

### Testing evidence

```
pnpm test        11 files, 129 passed (was 127)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
```

Two pre-existing tests failed on first run and were corrected rather than
worked around, because both asserted behaviour this issue deliberately changed:

- `config.test.ts:18` — `toEqual(input)` broke once the schema defaults
  `practice: false`. Now asserts the input fields plus the defaulted flag.
- `route.test.ts:429` — `body.id` broke once B4 reshaped the GET payload. Now
  asserts `body.sessionId`, `status`, and that the chosen config survives.

**Not yet verified in a browser.** Everything above is Tier-1 only. The §6
browser pass — real interview against Gemini, all 12 states observed, the three
failures forced, contrast measured — has not run, and no UI exists to run it
against yet.

### §4 G0 — Shared primitives (complete)

`src/components/ui/` now holds `button.tsx`, `field.tsx`, `dialog.tsx`. Specs
were lifted from the foundation's computed rules (`.btn` and its
variant/hover/active/disabled states, `.field`, `.control`, `.dialog-actions`)
rather than from the room export, which only shows the subset the room uses.

**Button.** Variants `primary` / `secondary` / `ghost` / `danger`, plus
`disabled` and a `Shortcut` kbd for the `⌘ ↵` hint. Defaults to `type="button"`,
so a button inside the composer form cannot submit it by accident.

*Deviation:* the foundation's proof-sheet buttons are 32px; the room export's are
44px touch targets. The room is the whole viewport, so 44px is the shipped
default and a `compact` size keeps the foundation's density available for denser
screens later. Recorded here rather than silently picking one.

**Field.** Generates the id with `useId` and hands it to both the label and the
control, so an unpaired label is not expressible — the point being that this is
the defect class, not the defect: the delivered export shipped `forgroep=`, and
issue 2's D5 made zero label-association issues a standing requirement. Tests
locate controls via `getByLabelText`, which only resolves through a real pairing.

**Dialog.** Focus trap wrapping in both directions, `Esc` to dismiss, focus
restored to the control that opened it, `role="dialog"` + `aria-modal` + labelled
and described by its own content.

**A real focus bug, found by lint and then proved.** The first implementation
chained the autofocus lookup and the fallback with `??`:

```ts
panel?.querySelector('[data-autofocus]')?.focus() ??
  panel?.querySelector(FOCUSABLE)?.focus();
```

`focus()` returns `undefined`, so the left side is *always* nullish and the
fallback ran every time, focusing the first focusable control immediately after
the marked one. Every test still passed, because in the end-session dialog
`[data-autofocus]` happens to be the first focusable child.

Fixed by selecting the element first and focusing once. A regression test was
added with the marked control placed *second*, and it was verified by reverting
the fix: it fails against the old code (focus lands on "End session" instead of
"Keep working") and passes against the new. A guard that passes either way would
have been worthless.

**Test infrastructure (D-G).** Added `@testing-library/react`,
`@testing-library/user-event`, `@testing-library/jest-dom` and `jsdom`.
`vitest.config.mts` now declares two projects: `node` keeps
`environment: 'node'` with `src/**/*.test.ts`, and `dom` runs
`src/**/*.test.tsx` under jsdom with `vitest.setup.ts` for matchers and cleanup.
The 129 existing node tests were unchanged and still pass.

```
pnpm test        14 files, 147 passed (129 node + 18 dom)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
```

### §4 G2 — Route and shell (complete)

`/interview/[id]` exists: `page.tsx` (server) fetches the session and hands a
projection to `room.tsx` (client), which is the full-viewport
header / stage / composer grid. The build compiles it as a dynamic route.

**`toRoomView` — one projection, two consumers.** B4 stripped the forbidden
counters inline in the GET route. Writing the same strip again in the page would
have been a second place for a counter to creep back, so the logic moved to
`src/lib/interview/session-view.ts` with its own tests, and the route was
refactored onto it. It is allow-list shaped: fields are opted in, never
inherited, so a future column cannot arrive in the browser by default.

*This mattered more than it looked.* Props handed to a client component are
serialised into the RSC payload and readable in page source — the same leak B4
closed on the JSON route, reachable by a different path. Passing the session row
into `Room` would have shipped `turnCap`, `probesCount` and the rest straight to
the browser while the JSON route stayed clean.

**Theme decision: the room pins dark on its own container.** `data-theme="dark"`
sits on the room's root element, not on `<html>`. `globals.css` scopes light to
`:root[data-theme='light']` with a `prefers-color-scheme` default, so a
room-scoped attribute makes the room dark by design (`DESIGN.md` §3) while the
rest of the app still follows the system preference. Putting it on `<html>` would
have made one screen dictate the shell's theme; putting it nowhere would have
left the highest-attention screen rendering light on a light-mode machine.

**Two defects, both caught by tooling rather than by tests passing.**

*JSX inside try/catch.* The page originally returned `<Room …/>` from inside the
`try`. ESLint's `react-hooks/error-boundaries` rejected it, correctly: React does
not render at construction, so a render error escapes the catch and the
`notFound()` branch would never see it. Now the fetch is caught and the JSX
returns after the block.

*The mocked barrel swallowed the real projection.* `route.test.ts` mocks
`@/lib/interview` wholesale, so once the route imported `toRoomView` from the
barrel the route received `undefined` and returned 500. Fixed with
`vi.importActual` on `session-view` directly, deliberately wiring the **real**
implementation into the mock factory — a stub would have made the
forbidden-readout assertions vacuous, which is the opposite of what those tests
are for.

Two existing assertions were updated rather than worked around, because the
projection renamed `config` to `context` on the wire: `body.config.topic` →
`body.context.topic` in both the details test and the forbidden-readouts test.

```
pnpm test        15 files, 155 passed
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
pnpm build       compiles; /interview/[id] listed as dynamic
```

Still no browser verification — that remains §6, and G3/G4 have to land before
there is a room worth looking at.

### §4 G3 — State model (complete)

`useRoom` (`src/app/interview/[id]/use-room.ts`) is the model: one state object
derived from the `RoomView` plus local UI state, with the twelve export views
falling out of it rather than being enumerated.

**The reload limitation from G2 is closed, and closed the right way.** B4
withheld `state` entirely, so the room could not tell `ASKING` from `PROBING`
after a refresh and the follow-up marker would not survive one. `toRoomView` now
reads the persisted state and emits **`prompt.isFollowUp`, a boolean** — never
the `probesCount` it derives from. The distinction is the whole point:
`probesCount` would tell the user how many probes a question has left and
`turnCount` how far through the session they are, both forbidden by G1, whereas
"this is a follow-up" carries no pace information the question in front of them
does not already carry.

This handed the projection the object holding `probesCount`, `turnCount`,
`questionIndex` and `askedQuestionIds`, so a test asserts the boolean comes out
and none of those do. That test is the reason the change is safe rather than
merely plausible.

**Practice is a modifier.** It sits alongside `phase`, not inside it, so a
practice session stays marked while answering, waiting, probing or failing.
Asserted by driving a practice room through typing and submission and checking
the flag survives both — the export's separate `practice` view would have broken
the moment the user typed.

**Failures are banners, not screens.** `failTurn` returns the room to
`answering` with the prompt intact and the draft untouched. A loop over 503, 429
and 502 asserts the typed answer survives all three, since losing it is the
failure that would actually make the user close the tab. Only `quota-exhausted`
is non-retryable, matching what the backend does with each status.

**Not wired into `Room` yet, deliberately.** Consuming the model means rendering
prompt, composer, banner and transcript — that is G4's component surface, and
inventing it here would have pre-empted it. The model is tested on its own terms
and G4 consumes it.

```
pnpm test        16 files, 170 passed (was 155)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
pnpm build       compiles
```

### §4 G4 — Components (complete)

Nine components in `src/app/interview/[id]/components.tsx`, composed into
`room.tsx`, all consuming the G0 primitives rather than re-minting markup. The
twelve export views are one component tree driven by `useRoom`.

**Terminal state keys off `phase`, never `prompt === null`.** The review commit
(`292bc37`) pinned that the finished question stays in state after completion, so
a null-prompt check would never have fired. A room test drives end-session
through to the terminal screen to hold that.

**The header drops its controls in terminal states.** There is nothing left to
end or reveal, and the export shows the header bare. Keyed off `phase` for the
same reason.

**`Esc` is shared between transcript and dialog.** The room's Escape listener
stands down while the end dialog is open, so one keypress closes the dialog
rather than both it and the transcript.

**One token added to the foundation's idiom.** `@keyframes room-pulse` in
`globals.css` for the waiting indicator's bars — keyframes cannot live in a
utility class. Recorded per X3: the room needed something the foundation lacked,
so it was added in the system's idiom rather than as a local literal. Everything
else resolves to existing role tokens; no hex from the export reached `src/`.

**The G1 guard was proved, not assumed.** `expectNothingForbidden()` scans the
rendered room for score / progress / question-counter / turn-counter / `n of m` /
hint / difficulty / praise strings plus `progress`, `meter` and
`role="progressbar"` nodes, and every state test calls it. Since a guard that
cannot fail is worthless, it was verified by injecting `<span>Question 3 of
8</span>` into `Prompt`: three tests went red — precisely the three that assert
over a rendered prompt — and passed again once reverted. The assertions also
check the room actually rendered before checking what is absent, so they cannot
pass vacuously against a blank page.

```
pnpm test        17 files, 188 passed (was 177)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
pnpm build       compiles
```

**Known gap, carried to G5.** `FailureBanner` is built and wired into the stage,
but **no room test exercises it**, because nothing calls `failTurn` yet — the
room does not submit. Its three variants, the preserved answer and the
retry/retry-later split are covered only at the `useRoom` level. G5 wires
submission, and the banner must get room-level coverage there rather than being
assumed correct because it compiles.

### §4 G5 — Behaviour (complete)

`LiveRoom` owns the network so `Room` stays a pure function of state and the page
above it stays a server component. Submit → waiting → the new prompt replaces the
old; failures return the room to answering with the answer still editable; end
waits for the server.

**A second leak, on the path that never had a guard.** `toRoomView` protected the
GET route from B4 onward, but `POST .../messages` was still returning
`phase: 'PROBING'` verbatim — the exact value `isFollowUp` exists to reduce to a
boolean — plus `tokensIn`, `tokensOut`, `costUsd` and `conceptId`. Every turn was
handing the room a spend readout and the phase it must not know. `toTurnView` now
projects it, with tests asserting each forbidden key is absent, and the
completion case asserts `SCORING` never ships: naming why the interview stopped
retroactively reveals the turn cap.

**Retry resubmits the current draft, not the failed one.** The composer stays
editable behind the banner (the reviewer's fix), so the answer read at retry time
is whatever is in it now. A test edits the answer after the failure and asserts
the retry carried the revision.

**I shipped a crash and found it by running the tests.** `submitTurn`
dereferenced the resolved turn directly, so any handler resolving `undefined`
threw inside the state updater and took the entire room down mid-interview —
losing the answer the user had just typed, the one outcome all of this failure
handling exists to prevent. An empty or malformed turn is now treated as an
unusable response. The regression test was verified by reverting the guard: it
fails with `TypeError: Cannot read properties of undefined` and passes restored.

**A circular import, accepted deliberately.** `room.tsx` imports `TurnFailed`
from `live-room.tsx`, which imports `Room` back. `tsc`, vitest and the production
build all resolve it, but it is a wart: `TurnFailed` is a state concern and
belongs beside `toFailure` in `use-room.ts`. Left as-is rather than moved
mid-slice; worth tidying before the room grows further.

```
pnpm test        18 files, 206 passed (was 194)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
pnpm build       compiles
```

**The G4 gap is closed.** `FailureBanner` now has room-level coverage: all three
statuses, the preserved answer, the retry/retry-later split, and an assertion
that the banner never echoes provider text or a status code.

### §4 G6 — Accessibility and keyboard (complete)

**The export's live-region arrangement did not work, and the requirement said to
check rather than trust it.** `Prompt` and `WaitingIndicator` each carried
`role="status" aria-live="polite"`, copied from the export. But `Stage` *swaps*
them: the prompt unmounts, the waiting indicator mounts, then a fresh prompt
mounts. A live region that is not already in the accessibility tree when its
content appears announces nothing — assistive tech reports changes *inside*
regions it is already watching. So the new interviewer utterance, the single most
important thing the room says, was almost certainly never announced.

Fixed by moving the announcement to one `sr-only` region owned by `Room`, mounted
for the life of the screen, carrying the current utterance. `Prompt` and
`WaitingIndicator` are now presentational. Proved by reverting to the per-child
arrangement: the test fails, because it asserts the region is the *same DOM node*
across a phase change, not merely that the text exists somewhere. A text-presence
assertion would have passed against the broken design.

The announcement obeys the same rule as the visible room — it names the utterance
and the phase, never pace or progress, and a test asserts the forbidden patterns
are absent from what is spoken as well as from what is shown.

**Contrast measured from the tokens, not eyeballed.** Computed WCAG ratios for
every text role the room uses, in both themes:

| Pair | Dark | Light |
|---|---|---|
| text-primary / prompt ground | 15.95 | 17.32 |
| text-secondary / base | 10.20 | 7.08 |
| text-tertiary / base | 6.22 | 4.64 |
| text-tertiary / prompt ground | 5.68 | 4.81 |
| danger / base (banner title) | 7.50 | 5.46 |
| sunken on accent (primary button) | 7.34 | 5.10 |
| accent / base (waiting bars, 3:1 bar) | 7.16 | 5.43 |
| **text-disabled / sunken** | **3.55** | **2.36** |

Everything clears 4.5:1 except `--color-text-disabled` on `--color-background-sunken`.
Disabled controls are exempt from WCAG 1.4.3, so this is formally compliant — but
it is the "Retry later" button, which is the *only* instruction a quota-locked
user gets, and the disabled Submit. **Raised rather than fixed:** the token is
shared foundation palette from issue 2, and re-tuning it affects every screen. A
decision for the user, not a quiet edit here.

**Reduced motion** is `motion-safe:` / `motion-reduce:` on the waiting bars, with
the utility confirmed present in the built CSS and asserted in a test. The
export's `@view-transition` block was never ported, so there is no other motion to
guard.

**Keyboard and labels.** A test tabs the room in order (transcript → end →
composer), opens the transcript with Enter and dismisses it with Escape. Label
pairing is asserted structurally: every `textarea`/`input`/`select` must have a
non-empty id with a matching `label[for]`.

```
pnpm test        18 files, 213 passed (was 206)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
pnpm build       compiles
```

**Still no browser.** Everything above is jsdom, which has no accessibility tree:
it can prove the region persists and carries the right text, but not that a real
screen reader speaks it. Real announcement, rendered contrast and the
label-association console check all belong to §6.

### Discovered limitations

- `endInterviewSession` records `answerCount` but nothing defines "substantive".
  Three one-word replies satisfy it, which ADR 0010 explicitly flags as a
  problem. The definition belongs with the Evaluator that consumes it.
- ~~The GET payload omits `state`, so a room resuming mid-interview cannot tell
  `ASKING` from `PROBING`.~~ **Resolved in G3:** `toRoomView` derives
  `prompt.isFollowUp` server-side and emits the boolean, never the
  `probesCount` behind it.

---

## Review fixes — pre-merge code review

Five defects found reviewing the branch against `main`. All fixed; each fix is
covered by a test that was confirmed to fail against the pre-fix code (revert the
fix, run the file, see the new test go red), so the tests prove the behaviour
rather than merely accompanying it.

**1. `answerCount` was written but stripped on every read.** `endInterviewSession`
persisted `state: { ...state, answerCount }`, but `answerCount` was not a field of
`interviewStateSchema`, and Zod strips unknown keys — so `parseInterviewState`
returned state without it. The value was durable in the JSON column and unreadable
through the only parser the codebase uses, meaning the future Evaluator would have
read `undefined` and ADR 0010's threshold would never have fired. The existing test
asserted on the mocked `update` arguments, never a read-back, which is why it
passed. Added `answerCount` to the schema and the `InterviewState` interface, plus
a round-trip test through `parseInterviewState`.

**2. A lost status-guard race returned 500 instead of 409.** The
`where: { status: 'ACTIVE' }` guard is deliberate, but losing the race throws
Prisma `P2025`, which no handler narrowed on, so it fell through to the route's
generic 500. The identical user-visible situation — the session is already over —
returns 409 via the pre-read check, so the status code depended on which side of
the TOCTOU window between `findUnique` and the guarded `update` the concurrent end
landed. Mapped `P2025` to `SessionError('NOT_ACTIVE')`. Narrowed structurally on
`code === 'P2025'` rather than with `instanceof`, because the tests mock
`@/lib/db` wholesale and an imported Prisma error class would never match what the
mock throws — the guard would pass while testing nothing. A second test asserts an
unrelated database fault (`P1001`) is *not* disguised as `NOT_ACTIVE`.

**3. `SessionConfigInput` never gained `practice`.** B3 added the field to
`sessionConfigInputSchema` but not to the hand-written interface, which is the type
`createInterviewSession` declares. The flag worked at runtime — the route passes an
inferred Zod type and structural typing lets the extra property through — but the
declared contract contradicted what the function accepted, and any annotated
literal would hit excess-property checking. Deleted the interface and derived it:
`z.input<typeof sessionConfigInputSchema>`, defined in `config.ts` beside the
schema because `config.ts` already imports `types.ts` and the reverse would cycle.
Verified at the type level that `practice` is now accepted and `difficulty` still
rejected (ADR 0009 holds).

**4. `Dialog` re-ran its focus effect on every parent render.** `onDismiss` was an
effect dependency, and callers pass inline arrows, so any parent re-render while
the dialog was open tore down the effect — cleanup refocused the captured opener,
setup re-captured `document.activeElement` and yanked focus back to
`[data-autofocus]`. That discards the user's tab position and can corrupt the
restore target to an element inside the panel. The room makes this the expected
case, not an edge case: draft, phase and transcript all change underneath an open
end-session dialog. `onDismiss` now lives in a ref so the effect depends on
`[open]` alone. Two tests: focus holds across a parent re-render, and opener
restoration still works after one.

**5. `completeTurn` kept the draft on the final turn.** `draft: next.isCompleted ?
prev.draft : ''` retained the answer that had already been appended to the
transcript two lines above, leaving the submitted text in the composer while
`phase === 'complete'` — visible as an unsent answer on the terminal screen, and
contradicting `setDraft`'s rule that a non-empty draft means `answering`. The
retention rationale covers a *failure*, where `failTurn` preserves the draft for
retry; it does not extend to a turn that succeeded and ended the session. Now
cleared unconditionally. Also added a test pinning that `prompt` stays non-null
once complete, so G4's terminal-state rendering keys off `phase` rather than
`prompt === null`.

```
pnpm test        16 files, 177 passed (was 170)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
```

Still no browser verification — that remains §6, unchanged by these fixes.

---

## Review fixes — second pre-merge code review

Three findings from a review of the branch against `main`. Two were real defects
with regression tests confirmed to fail against the pre-fix code; the third was
my own misdiagnosis, corrected below rather than quietly dropped.

**1. The failure banner promised an answer was saved when nothing was persisted.**
`FAILURE_COPY` told the user "Your answer is saved" on all three failure kinds.
On none of those paths is it true: `advanceInterviewSession` rethrows
`ModelUnavailableError` (429/503) before any write, and on `ModelResponseError`
(502) persists token usage only — never the candidate message. The answer lived
solely in React state, so it survived a Retry click but not a reload, a closed
tab or a navigation. The quota copy made it worst by inviting the user to leave
and "try again after the usage limit resets", a wait of unknown length. Copy now
says "still here", and the quota variant names the actual constraint — "only
while this tab stays open". Persisting the draft to `sessionStorage` would have
made the original wording honest and was the alternative considered; it is more
mechanism than this slice needs, and the user is better served by a true
sentence than by a durable draft they were not told about.

**2. The quota lockout did not hold against the composer.** On a 429 the banner
disables its own Retry, but `room.tsx` only unmounts the `Composer` for terminal
and `waiting` phases — after a 429 the phase is `answering`, so Submit stayed
live and ⌘↵ reached the exhausted provider anyway. `Composer` already accepted a
`disabled` prop wired to both textarea and button; it was simply never passed.
Now passed, and `submitTurn` refuses a non-retryable failure at the top, so the
lockout holds for the keyboard path too — the button alone would have been
decoration. Two controls no longer disagree on screen.

**3. The double-submit guard — I was wrong, and the test caught me.** I reported
that `LiveRoom`'s `pending` ref rejected concurrent submits with a fabricated
`toFailure(503)`, painting a provider-outage banner over a healthy room. The
misattribution was real, but the path was not: both `submitTurn` callers are
gated on `phase !== 'waiting'` (the composer unmounts, and `Stage` returns
`WaitingIndicator` before the banner's Retry is reachable), and `beginTurn()`
sets `waiting` synchronously before the `await`. The guard was unreachable. I
found this by reverting the fix and watching my own regression test pass against
the pre-fix code — it proved nothing, so it was deleted rather than kept as
decoration. The `pending` ref is still gone: it was dead code whose failure mode
was a lie about the cause. The `waiting` check now lives in `room.tsx`, where
phase is owned, stated as an invariant rather than as a bug fix.

### Testing evidence

Each surviving regression test was verified by reverting its fix and confirming
the test goes red:

- quota lockout — fails with `expect(Submit).toBeDisabled()` against the
  unguarded composer
- banner copy — fails on `/saved/i` matching "Your answer is saved. Retry now…"

```
pnpm test        18 files, 208 passed (was 206)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
```

Still no browser verification — §6 remains open, unchanged by these fixes. The
copy change in particular is the kind that should be read on screen before merge.

---

## Review fixes — third pre-merge code review

Two findings, one root cause: the server speaks 409 on both session routes, and
the client had no branch for it on either. Both produced a room that stated
something false and offered a retry that could never succeed.

**1. A 409 on the turn path was disguised as a provider outage.** `toFailure`
branches only on 503/429/502, so 409 returned `null` and `live-room.tsx` fell
through to `toFailure(response.status) ?? toFailure(503)!`. That is not a
hypothetical status: `messages/route.ts` maps `SessionError('NOT_ACTIVE')` to
409, and `advanceInterviewSession` completes the session on its own when the turn
cap is reached. A room that missed that completion — a second tab, a reload
racing the final turn, an end issued elsewhere — told the user "The interviewer is
temporarily unavailable… Retry now" over an interview that was already over, and
every retry re-POSTed and 409ed again. The room was asserting a provider fault to
explain a state change it had simply not observed, the same class of claim the
"saved" banner copy and the optimistic end dialog were both already fixed for.

**2. The end dialog reported a 409 as "it is still running".** `endSession`
threw a bare `Error('Failed to end session')`, discarding the status, and
`room.tsx` funnelled every rejection into `failEnd()` — whose copy reads *"This
session could not be ended. It is still running — try again, or keep working."*
A 409 means the opposite. It arrives both from the pre-read `NOT_ACTIVE` check
and from the lost status-guard race that review #2 on this branch deliberately
mapped from Prisma `P2025` specifically so it would report 409 rather than 500 —
and the client then threw that signal away. The dialog stayed open inviting a
retry against a session the server had already closed.

**The fix.** A `SessionOver` error in `live-room.tsx`, thrown on 409 from both
fetches and narrowed in `room.tsx` to `room.endSession()`. It is deliberately
*not* a `RoomFailure`: `toFailure` produces banner content, and 409 is not a
failure but a state change this tab missed. 403 and 404 are left on the generic
paths — they mean the room is looking at a session it may not have, which is a
different problem from one that has ended.

A 409 reuses the ordinary `complete` ending rather than gaining a fourth terminal
phase. All endings look identical (Pass 2 §7g): a distinct "ended elsewhere"
screen would be a new way to distinguish one ending from another, and where the
409 came from cap-completion it would hint at the turn cap.

### Testing evidence

Six tests added. `room.test.tsx` and `room-turn.test.tsx` inject the error
object, which proves the room's *reaction*; a new `live-room.test.tsx` stubs
`fetch` and asserts the HTTP status mapping itself, because the injection tests
would keep passing even if `live-room.tsx` mapped the status wrongly — that seam
carries the whole fix.

Each fix was reverted and its tests confirmed red:

- revert the `room.tsx` turn-path branch — `ends the room when the server says
  the interview is already over` fails
- revert the `room.tsx` end-path branch — `completes when the server says the
  session was already ended` fails
- revert both `live-room.tsx` status checks — both `LiveRoom` 409 tests fail
  while the two control tests (503 still banners, 500 still stays live) stay
  green, so the tests discriminate rather than failing on any change

The pre-existing `does not go terminal when the session could not be ended`
passes unmodified: a bare `Error` must still keep the room live, and only 409
goes terminal.

```
pnpm test        19 files, 219 passed (was 213)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
```

### §6 — Browser pass (run; one blocking defect found)

Driven against a real dev server with a real Gemini interview: a session created
through `POST /api/sessions`, an answer submitted with ⌘↵, and a genuine probe
returned ("If peak write volume causes replica lag to climb across all replicas,
your fallback mechanism redirects those reads back to the primary — which is
already saturated…"). Screenshots in `.browser-pass/` (gitignored).

#### X4 — `data-theme="dark"` on the room is inert · **blocking**

**The room renders light on a light-mode machine.** G2 decided the room would pin
dark on its own container rather than on `<html>`, and its Review claimed that
kept the room dark while the shell followed the system. Measured in the browser,
it does nothing:

| Probe | Value |
| --- | --- |
| `data-theme` on the room element | `"dark"` |
| room element is `document.documentElement` | `false` (it is a `DIV`) |
| `data-theme` on `<html>` | `null` |
| `prefers-color-scheme: dark` | `false` |
| `--graphite-bg-base` resolved **at the room** | `#f7f8fa` (light) |
| room `background-color` | `rgb(247, 248, 250)` |

Every palette selector in `globals.css` is `:root`-scoped — `:root`,
`:root[data-theme='light']`, and
`@media (prefers-color-scheme: light) :root:not([data-theme])`. An attribute on a
descendant `div` matches none of them, so the room inherits whatever the root
resolved. Forcing `prefers-color-scheme: dark` renders the room correctly
(`#0c0d0f`), which proves the attribute contributes nothing.

This breaks `DESIGN.md` §3 — the interview screen is dark *by design* — and the
"focused dark room" premise of Pass 2 §1, on the most common setup for a daytime
machine. jsdom cannot see it: no cascade, no `prefers-color-scheme`.

The fix is small in principle (scope the palette to `[data-theme]` as well as
`:root`, or set the attribute on `<html>`), but it touches issue 2's token file,
so it is raised rather than patched mid-pass.

#### X4 — fixed, in two parts

**Part 1: scope the palette.** `:root` → `:root, [data-theme='dark']`, and
`:root[data-theme='light']` → that plus a bare `[data-theme='light']`, so a
subtree can pin its own theme. The `@media` guard keeps `:not([data-theme])` so
an explicit document-level choice still wins over the system preference.

Verified under an emulated **light** OS preference: `--graphite-bg-base` resolves
`#0c0d0f` at the room, background `rgb(12, 13, 15)`, question `rgb(241, 243, 245)`.
The attribute now does real work.

**Part 2: a second defect the first fix exposed.** With the chrome correctly dark,
the prompt panel rendered **white with near-white text** — worse than before,
because the room was no longer uniformly light. Cause:

- `@theme inline` substitutes the private `--graphite-*` names directly into
  Tailwind utilities, so `bg-background-base` and friends **do** follow a
  `[data-theme]` subtree.
- The public `--color-*` custom properties are emitted on `:root` **only**, with
  values already resolved against the root's `--graphite-*`. Measured at the room:
  `--graphite-bg-base` `#0c0d0f` but `--color-background-raised` `#fff`.
- So any *hand-written* `var(--color-…)` — the arbitrary `color-mix()` values —
  read the document palette while the surrounding utilities read the room's.

Four call sites repointed to `--graphite-*`: the prompt panel, the failure-banner
border, the practice marker's hatch, and the dialog scrim. Panel now resolves
`color(srgb 0.081 0.095 0.127)` with a cobalt top rule under a light OS.

**Carried rule for every future screen:** utilities follow `[data-theme]`;
hand-written `var(--color-*)` does not. Arbitrary values must use `--graphite-*`.

```
pnpm test        19 files, 229 passed
npx tsc --noEmit clean (after clearing stale .next/types — see note)
pnpm lint        clean
prettier --check clean
pnpm build       compiles
```

*Note:* `tsc` initially failed on `.next/types` referencing
`api/cron/report-jobs` and `api/sessions/[id]/report`, neither of which exists in
this tree — stale generated types from a different branch state, not a real
error. Zero errors outside `.next/`; clearing `.next/types` returns exit 0.

#### Verified in the browser

- **(a) idle** — question lit, room quiet, nothing competing. The HITL shot.
- **(b) answering** — question stays in the room, composer grows, focus ring visible.
- **(c) waiting** — 7 bars animating `room-pulse` 1.4s, "Interviewer is responding",
  composer unmounted, prompt gone, End still reachable.
- **(d) probe** — `FOLLOW-UP` marker, previous question gone, composer cleared.
- **(e) transcript** — reference panel beside the live question; prompt and input
  stay reachable; `Esc` closes.
- **(f) end dialog** — `aria-modal`, verbatim copy, focus on "Keep working", trapped.
- **(g) complete** — bare header, no cause named, controls dropped.
- **(h) practice** — hatched marker + "Excluded from Readiness Verdict", quiet.
- **(i) all three failures** — 503 and 502 retryable with the draft live and
  editable; 429 locks **both** the banner's Retry *and* the composer's Submit and
  textarea; no countdown; no raw provider text; none claims the answer was "saved".

**Guarantees confirmed against a real server, not a mock:**

- **No counter reaches the browser.** None of `turnCap`, `probeBudget`,
  `turnCount`, `probesCount`, `questionIndex`, `"difficulty"` appears anywhere in
  the served page HTML, including the RSC payload, on a session whose difficulty
  is 2. This closes the G2 concern that props to a client component are readable
  in page source.
- The follow-up marker **survives a reload** — `isFollowUp` is derived
  server-side, so a probe still reads as a probe after a refresh.
- Transcript closed on every load, including a mid-interview reload ([[adr-0004]]).
- Practice creation works end to end: `practice: true`, difficulty 2, marker shown.
- **Zero console messages** in every state, including zero label-association
  issues — X2's carried D5 requirement, finally confirmed in a browser.

#### Not verified

- **Dark rendering by the room's own doing** — blocked on X4.
- **Light theme as a deliberate state** — indistinguishable from the defect until
  X4 is fixed.
- **~400px** — Chrome clamped the window to 500px. At that width there is no
  horizontal overflow, the question reflows to 28px and the header wraps with the
  practice marker intact.
- **Reduced motion** — the `room-pulse` keyframes are in the served CSS, but the
  static fallback was not observed on a live element under emulation.
- **A real screen reader** — the announcer is correct in the accessibility tree
  (`paragraph atomic live="polite"` carrying the utterance), but no AT was driven.

*Harness note, not a product defect:* CDP `fill()` sets the DOM value without
moving React state, and re-setting an identical string is a no-op because React 19
tracks the node's value. Driving the composer required clearing first and setting
through the native setter. Two early "submit did nothing" observations traced to
this, not to the room.

### Discovered limitations

- A 409 is only observed when the user acts. A session ended in another tab is
  not noticed until the next submit or end attempt; the room does not poll, and
  nothing pushes. Acceptable while the room is single-user and single-tab by
  assumption, but it means "the room reflects the server" holds only at the
  moment of a request.
- 403 and 404 on the turn path still render a retryable provider banner via the
  fallback. Both are un-retryable in truth, but neither is reachable in normal
  single-user operation — the session id comes from a server-rendered page that
  already enforced ownership — so they are left rather than given copy that
  cannot be exercised.

## Review fixes — fourth pre-merge code review

One finding: `answerCount` was written on only one of the five terminal paths.

`endInterviewSession` computed the substantive-answer count and merged it into
the persisted state. The four other endings did not — turn-cap completion,
questions-exhausted completion, the completion detected after an interviewer turn
(`isNowCompleted`), and the FAILED path on an unrecognised fault.

This is a data defect rather than an inconsistency. `machine.ts` carries
`answerCount` in the state schema *specifically* because Zod strips unknown keys,
with the note that written-but-absent it "round-trips to undefined and the
Evaluator's threshold never fires ([[adr-0010]])". ADR-0010 §1 sets that threshold
at **at least 3 substantive answers** for any abandoned session. The FAILED path
is the one that matters most: `FAILED` + `endedAt` is exactly the abandoned shape
the ADR-0008 cron sweeps, and `TerminalState` already tells the user *"If you
answered enough, it may still be evaluated as partial."* A session that died after
eight good answers persisted `answerCount: undefined`, so the sweeper would see no
evidence of substantive answers and skip a session that clears the bar easily.

Nothing observes this today — the Evaluator is not built — so it is latent. It was
worth fixing before more rows accumulate because a row written without the count
cannot be repaired from `state` alone; it would need a re-count against its
`Message` rows.

**The fix.** A `countAnswers(messages, pending)` helper, used by all five terminal
writes. The three advance-path writes pass `pending: 1`: each persists one new
USER message in the *same* transaction, so that answer is not yet in the loaded
`session.messages`. `endInterviewSession` passes 0 — its answer is already stored.

The `isNowCompleted` write stamps the count **only** when it actually ends the
session. Stamping unconditionally would leave a stale count on a still-running
session, which a later read would take as final.

### Testing evidence

Three tests added to `service.test.ts`, covering the cap-reached write, the FAILED
write, and the still-running case. The third pins a *negative* —
`not.toHaveProperty('answerCount')` — so a future change cannot start stamping
live sessions unnoticed.

The fix was reverted and the tests confirmed red: against the pre-fix service,
**2 failed, 1 passed** — the cap-reached and FAILED assertions both fail with
`answerCount` absent from the persisted state, while the still-running test passes
in both directions, as it should.

```
pnpm test        19 files, 232 passed (was 229)
npx tsc --noEmit clean
pnpm lint        clean
```

### Discovered limitations

- **Rows already written are not backfilled.** Any session persisted before this
  fix carries `answerCount: undefined` and cannot be repaired from `state` alone.
  No backfill script was written: recorded real interviews sit at n=0, so there is
  nothing to repair. If that changes before the Evaluator ships, the count is
  recoverable by counting `Message` rows with `role = 'USER'` per session.
- **The threshold itself is still unimplemented.** This only guarantees the
  evidence is recorded; applying ADR-0010's "at least 3" remains the Evaluator's
  job, and nothing yet reads `answerCount` back.
- **`countAnswers` counts messages, not substance.** ADR-0010 §"Consequences"
  already flags that the threshold "is trivially met by three one-word replies".
  The count is deliberately mechanical here — judging substance is the Evaluator's
  to do, not the write path's.

---

## §7 — The HITL judgement: **calm focus**

Presented at full viewport, dark, after X4 was fixed. The user's call:

> "looks like calm focus to me"

That is the criterion issue #6 exists for — _whether near-emptiness reads as calm
focus or as a dead page is nothing but design_ — and it is the one thing here no
test could decide. No changes were requested.

| Issue #6 acceptance criterion | Result |
| --- | --- |
| Question displayed, answer input, streaming response | Met — the designed waiting state answers latency (D-A); token streaming is deliberately a later issue |
| Transcript hidden by default with a working toggle | Met — closed on every load, including a mid-interview reload |
| No feedback, score, hint or progress affordance anywhere | Met — asserted in tests, by grep, and in the served HTML including the RSC payload |
| Obvious, always-reachable end-session control | Met — present in every non-terminal state, confirms before acting |
| Reads as calm focus rather than a dead page | **Met — the user's judgement, above** |
| Built from the design system in #2, not ad-hoc styles | Met — foundation tokens throughout; no hex from the export in `src/` |

## §5 — Setup screen: **not built, carried to its own issue**

D-D committed to a designed setup screen alongside the room. It does not exist,
and the six unticked boxes in §5 are the honest record of that:

- no `Pass 3 — Session setup` brief in `DESIGN-PROMPT.md`
- no setup export in `designs/`
- `src/app/page.tsx` is still the issue-4/5 debug harness, showing raw session
  ids, token counts and cost — several of which are forbidden _inside_ the room

So the room is reachable only by creating a session through the API and visiting
`/interview/[id]` by hand. The front door of the product is still a debug page.

Carried out of this issue rather than rushed, because it needs a design
round-trip (Pass 3 → Open Design → export) that cannot be short-circuited without
breaking the rule `DESIGN-WORKFLOW.md` exists to enforce. Issue #6's own
acceptance criteria never mentioned setup — D-D added it, and D-D is where it
should be un-added.

**A follow-up issue should cover:** the Pass 3 brief, the export, the built screen
(topic / style / length / practice opt-in, and never difficulty), `POST /api/sessions`
→ redirect into the room, and the disposition of the debug harness.

## Closing state

Sixteen commits on `6-interview-room-ui`. The room is built, wired to the server,
accessible, verified in a browser against a real Gemini interview, and judged.

Five defects were found in work that had already passed its tests — the export's
swallowed `.failure` rule, the unusable-response retry that could not work, the
inert `data-theme`, the `--color-*` values that ignored the themed subtree, and
the live regions that announced nothing. Each is recorded above with how it was
proved rather than assumed, usually by reverting the fix and watching a test go
red. The two that mattered most were invisible to jsdom and only the browser pass
could see them.

---

## Review fixes — fifth pre-merge code review

One finding, and it is a semantics defect rather than a UI one: **a manually
ended interview would later have been scored as a complete one.**

`endInterviewSession` persists `status: 'COMPLETED'` for a user-initiated end
(`service.ts:595`), and the Evaluator derived the partial flag as
`session.status !== 'COMPLETED'` (`evaluator.ts:206`). ADR-0010 §1 requires an
abandoned session to produce a Report flagged `partial: true` and be excluded from
the Readiness Verdict — but under that derivation a user who ended after two
answers was indistinguishable from one who ran to the turn cap.

The asymmetry is what makes it concrete. The FAILED path in
`advanceInterviewSession` (`service.ts:520-533`) writes `FAILED`, which *does*
yield `isPartial === true`. So a session that merely died mid-turn was treated as
partial, while one the user deliberately abandoned was not — the opposite of the
intent, and the wrong direction: the deliberate walk-away is the one holding less
evidence.

`SessionStatus` is `ACTIVE | COMPLETED | FAILED` (`schema.prisma:14-18`); there is
no `ABANDONED` member and no migration adds one, though `evaluator.test.ts`
already exercised `status: 'ABANDONED'` — a value the enum cannot hold, so that
test was proving nothing reachable.

**The fix.** `isPartial` now also consults `completionReason`, which is persisted
on every terminal write:

```ts
session.status !== 'COMPLETED' ||
  parseInterviewState(session.state)?.completionReason === 'MANUAL_END'
```

`FAILED` stays partial; `MANUAL_END` becomes partial; `TURN_CAP_REACHED` and
`QUESTIONS_EXHAUSTED` stay whole. `parseInterviewState` is imported from
`@/lib/interview/machine` rather than the `@/lib/interview` barrel — the barrel
re-exports `service.ts`, which would pull the model seam and the Prisma client
into the Evaluator's import graph for the sake of one pure parser.

**Deliberate deviation:** §9 scopes out partial evaluation and `ABANDONED`, and
this does not build either. It corrects how an already-persisted field is read,
because `answerCount` is being written *now* for a consumer that would have read
it wrongly. Adding `ABANDONED` to `SessionStatus` remains the cleaner model and
belongs with the issue that builds the abandonment sweep.

### Testing evidence

The `ABANDONED` test is replaced by four covering the endings that are actually
reachable: manual end (partial despite COMPLETED), FAILED (partial), cap-reached
(whole), and a completion whose `state` does not parse (whole — rows written
before `state` existed must not silently become partial).

Reverted the fix and confirmed red: against the pre-fix derivation the manual-end
test fails (`expected false to be true`) while the other three pass, which is
exactly the discrimination the change adds — the two whole cases and the FAILED
case were never in question.

```
pnpm test        28 files, 324 passed (was 321)
npx tsc --noEmit clean
pnpm lint        clean
```

### Discovered limitations

- **`status` still cannot distinguish the three endings on its own.** Anything
  that reads `Session.status` without also reading `state.completionReason` will
  treat a walk-away as a full interview. This fix corrects the one consumer that
  exists; a future reader could repeat the mistake. `ABANDONED` is the real fix.
- **Nothing reads the flag yet.** `getModel('evaluator')` has no adapter, so this
  is latent — worth fixing before rows accumulate, not because anything observes
  it today.
- **The ≥3 threshold is still unimplemented.** `answerCount` is recorded and now
  the partial flag is derived correctly, but applying ADR-0010's "at least 3
  substantive answers" remains the Evaluator's job.

---

## Review fixes — sixth pre-merge code review

The second finding from the same review: **ending a session by hand queued no
report job, and nothing could ever recover it.**

`POST /api/sessions/[id]/messages` enqueues whenever a turn completes the
interview (`messages/route.ts:57-58`) — the only call site in the tree.
`POST /api/sessions/[id]/end` did not. Because `sweepReportJobs`
(`jobs.ts:181-200`) scans `reportJob` rows only, and nothing anywhere scans
`Session` rows to create missing ones, a manually ended session reached a
permanent dead end: no row, nothing for the five-minute cron to find, and
`GET /api/sessions/[id]/report` returning its 404 branch forever — while the room
rendered "Your report is being prepared" off the route's `isCompleted: true`.

**The fix.** `enqueueReportJob(id, user.id)` after a successful end. Two
deliberate departures from how the turn route does it:

1. **Enqueue only, no eager `processReportJob`.** The turn route fires one
   because the user is already waiting on a model call behind `maxDuration = 300`.
   Ending is a single UPDATE; running an evaluator pass inside it would trade a
   snappy end for a request that can hang for minutes. The ADR-0008 cron picks up
   PENDING rows within five minutes, which is what it exists for.
2. **The enqueue cannot fail the end.** By the time `endInterviewSession` returns,
   the session is already `COMPLETED`. Letting a queue failure reach the outer
   catch would answer a *successful* end with a 500 — which the room reads as
   "could not be ended, it is still running". That is false, and un-retryable: the
   next attempt 409s on a session that is no longer ACTIVE. So it is caught and
   logged. A missing row is recoverable; a lie to the user is not.

**Known consequence, accepted.** `getModel('evaluator')` still has no adapter, so
these rows will be swept, fail, and land `FAILED` after `MAX_JOB_ATTEMPTS`. That
is worse-looking than silence but strictly better than silence: the sweep only
retries `attempts < MAX_JOB_ATTEMPTS`, so once the adapter lands these rows need a
status/attempts reset rather than reconstruction from `Message` rows, which is the
repair the previous behaviour would have required.

### Testing evidence

Four tests in the end-route block: the job is enqueued with the session and user
ids; `processReportJob` is *not* called inline; the end still returns 200 when the
enqueue throws; and nothing is queued when the end itself fails.

Reverted the enqueue and confirmed red — `enqueues the report job for the ended
session` fails, which is the one that proves this fix. The other three pass without
the block, which is correct: two pin negatives (no inline processing, nothing
queued on failure) and the third only asserts the 200 survives a throw that cannot
happen when nothing is called. They exist to stop a future change from processing
inline or swallowing the end, not to prove this one.

**The revert also turned a second test red, and the reason is worth recording**
because it is not a fault in either route. `still reports the end as done when
queueing fails` arms a one-shot `mockRejectedValueOnce`. With the end route's
enqueue removed nothing consumed it, so the rejection stayed queued and was
consumed later by the *messages* route's `enqueueReportJob` — which has no
try/catch of its own — surfacing as `expected 500 to be 201`. It is an artifact of
the revert leaving a primed mock unclaimed, visible only when the code under test
is absent; against the real code all 38 pass.

It does leave a live observation: the turn route's enqueue is **not** wrapped, so a
queue failure there fails the whole turn with a 500 even though the answer and the
session update already committed. That is the same defect this fix addresses on the
end route, on a path where it is arguably worse — the user loses the turn response
too. Not fixed here: it is the turn route's behaviour, untouched by this issue, and
worth its own change rather than a drive-by.

The `@/lib/evaluator` mock moved from an inline factory to named consts wired in
`beforeEach`, so the tests can assert against it. Full suite confirms the hoist
disturbed nothing.

```
pnpm test        28 files, 328 passed (was 324)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
```

### Discovered limitations

- **The report still is not produced.** This queues the evidence; the Evaluator
  remains out of scope per §9. The room's "being prepared" is now a promise
  something is positioned to keep, not one that is kept.
- **Rows ended before this fix have no job.** Same shape as the `answerCount`
  backfill note above, and same disposition: recorded real interviews sit at n=0,
  so there is nothing to repair. If that changes, the missing rows are
  reconstructable by querying `Session` rows with no `ReportJob`.
- **The end route and the turn route now queue by different means** — one eager,
  one sweep-only. Justified above, but it is a second shape to keep in mind when
  the Evaluator lands.

---

## Review fixes — seventh pre-merge code review

The observation recorded at the end of the sixth review, now closed: **the turn
route's enqueue was unwrapped, so a queue failure discarded a turn the database
had already accepted.**

`advanceInterviewSession` commits everything before the route touches the queue —
both messages, the token and cost increments, and on a final turn the `COMPLETED`
status and `answerCount`. The enqueue sat after all of that with nothing around
it, so `enqueueReportJob` throwing (or `job.id` on a malformed return) fell to the
outer catch and answered 500.

That is worse than the end route's version of the same bug. The room maps an
unrecognised status to a *retryable* provider banner (`live-room.tsx:63-68`), so
the user would be invited to resubmit an answer Postgres already holds — writing
it twice, against a session that may already be `COMPLETED` and would then reject
the retry with 409. The turn is also the expensive path: the model call has been
paid for by the time this runs.

**The fix.** The whole `if (result.isCompleted)` block is wrapped, so neither the
enqueue nor the `job.id` dereference can reach the outer catch. The existing inner
guards are untouched: `processReportJob`'s own failures are already caught inside
`triggerBackgroundJob`, and the `after()` call keeps its fallback for test
harnesses outside a Next request context.

This is the same reasoning as the end route in the sixth review, and the same
tradeoff: a missing job row is recoverable by the ADR-0008 sweep, a turn the user
has to retype is not.

### Testing evidence

Two tests in the messages-route block: the turn still returns 201 with its
projected `TurnView` when the enqueue rejects (asserting `SCORING` and `turnCount`
stay out of the body on the failure path too, since that projection is the whole
point of `toTurnView`), and nothing is queued while the interview is still
running.

Reverted the wrap and confirmed red: exactly one failure,
`expected 500 to be 201` on the queue-failure test — 1 failed, 39 passed. The
negative test passes either way by design; it exists to stop a future change from
queueing mid-interview.

Unlike the sixth review's revert, nothing failed collaterally this time. That
earlier second failure was a one-shot `mockRejectedValueOnce` going unclaimed and
being consumed by a later test; here the rejection is consumed in-test by the
route it targets.

```
pnpm test        28 files, 330 passed (was 328)
npx tsc --noEmit clean
pnpm lint        clean
prettier --check clean
```

### Discovered limitations

- **Both routes now log and move on.** A queue failure is invisible to the user by
  design, and with no adapter behind `getModel('evaluator')` nothing yet notices
  the absence either. The sweep cannot find what was never written, so the real
  backstop is still the `Session`-without-`ReportJob` query named in the sixth
  review — worth writing when the Evaluator lands.
- **Three queueing shapes now exist**: turn route (enqueue + eager process), end
  route (enqueue only), and the cron sweep. Each is justified where it sits, but
  it is the kind of divergence that wants consolidating once the Evaluator is real
  and the timing characteristics are known rather than assumed.
