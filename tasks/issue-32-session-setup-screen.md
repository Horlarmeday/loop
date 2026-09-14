# Issue #32 — Session setup screen + the way into the room

The doorway: the screen that starts an interview, and the route from it into the
room. Today `POST /api/sessions` by hand is the only way in, and `src/app/page.tsx`
is the issue-4/5 debug harness — the front door of the product is a debug page
showing several things forbidden one screen later inside the room.

Branch: `32-session-setup-screen`.

---

## 0. Read before writing any code

- `docs/adr/0009` — the system owns difficulty; practice is the sanctioned escape
  hatch. This is the decision the whole screen is defending.
- `docs/adr/0005` — the room shows no feedback, no score, no progress. The doorway
  inherits the register.
- `docs/adr/0013` — design-first; the export is an intermediate artifact, not the
  shipped UI.
- `DESIGN.md` §1 (shell register), §5 (the calm room), §7 (three session classes
  look alike and count differently).
- `DESIGN-WORKFLOW.md` — the rule this issue exists to respect: the export is a
  spec for the look, not the code.
- `DESIGN-PROMPT.md` Pass 3 (already written, lines 496+) — the brief this export
  answers, including §4 "what must never appear" and §9 "how I will judge this".
- `tasks/issue-6-interview-room.md` §5 and §"Setup screen" — where this work was
  deliberately carried out of #6 rather than rushed.

---

## 1. Decisions taken up front

Settled with the user before planning. Do not re-open these during implementation.

**D-1 — The debug harness is deleted outright.** Not moved to `/dev`.
Investigation found the issue's premise was wrong: `scripts/verify-persona.ts`
imports `@/lib/model`, `@/lib/interview/prompt`, `@/lib/interview/questions` and
`@/lib/session/types` — it never imported `page.tsx`. The only capability lost is
driving turns by hand in a browser, which `/interview/[id]` already does through
the real UI. Git history retains the file. This also satisfies CLAUDE.md's "no
debugging artifacts" without leaving a second surface to maintain.

**D-2 — The doorway pins `data-theme="dark"`, like the room.** The brief calls
this "the screen before the calm one" and names the jolt of arriving from a bright
form. Pinning dark is the only reading that satisfies §9's "recognisably the same
product as the room it opens onto". The rest of the app still follows the system
preference; the doorway sets the attribute on its own container exactly as the
room does. Note that this works *only* because `globals.css` scopes the palette to
`[data-theme='dark']` as well as `:root` — issue #6's X4 defect was this attribute
rendering inert, and the same trap applies here.

**D-3 — All three shared things are lifted now.** The doorway is the second
consumer of the label maps, the practice marker, and the error banner.
`DESIGN-WORKFLOW.md`'s "extract on second use" triggers on exactly this. The
label maps carry a correctness risk rather than a duplication smell: if the
doorway and the room name a topic differently, the doorway lies about what it
opened.

**D-4 — Export defects are fixed in the export before extraction**, and recorded
in §2. Hand-patching without recording is what accumulates a second, undocumented
design system inside `designs/`.

**D-5 — Labels are display-only; ids are the contract.** The export ships
"System design", "Backend & REST APIs", "Behavioural". The API's `z.enum` is over
`SEED_TOPIC_IDS` — `system-design`, `backend-rest-apis`, `behavioral`,
`frontend-internals`, `nodejs`, `postgres`. The form submits ids, never labels. A
label posted as a topic is a 400.

**D-6 — First run is built, not cut.** The doorway reads a session count
server-side to gate the "No interviews yet." line (G6). This is the only reason the
screen touches the database, and it is accepted deliberately.

**D-7 — Failure copy mirrors the room's three kinds.** The room already
distinguishes `provider-unavailable`, `quota-exhausted` and `unusable-response`,
and disables Retry on the non-retryable one. The doorway reuses that distinction
rather than inventing a second vocabulary for the same provider failures. A live
Retry on an exhausted quota is a button guaranteed to fail, which is its own
defect.

**D-8 — A way out of the room is out of scope.** Nothing links back from
`/interview/[id]` to the doorway. The room's End session path is the designed exit,
the room shows almost nothing by decision ([[adr-0005]]), and #11 owns the landing
surface. Adding navigation chrome to a room that has already been built, judged and
merged would re-open issue #6's HITL verdict for no gain here. Browser back works.

---

## 2. Defects in the export — fix before extraction

Found by reading `designs/start-interview.html`. Each is fixed **in the export**,
then the shipped screen is written from the corrected file.

### X1 — Stray `+` breaks `.screen-main` · trivial, but load-bearing

Line 188 reads `+    .screen-main {`. A leading `+` (a diff artifact that survived
export) makes the selector invalid, so the entire `.screen-main` rule — the grid,
the centring, the responsive padding — is dropped by the CSS parser. The screen's
main layout block silently does nothing.

- [x] Remove the stray `+` at line 188
- [x] Re-render and confirm the centred layout actually appears

This is the same class as issue #6's X1/X2: a generated-export typo that is
invisible until rendered, and that otherwise ships.

### X2 — The palette is redeclared inline · must not reach `src/`

Lines 20–72 redeclare the entire Graphite/Cobalt palette as `--color-*` literals
(`--color-background-base:#0c0d0f`, `--color-accent:#7898ff`, and the full light
block). Pass 3 §8 explicitly said *"Pass 2's export redeclared the entire palette
inline — do not repeat that."* It repeated it.

- [x] Record the redeclaration (annotate in the export; no restructure needed)
- [x] **Consequence for extraction:** not one hex from lines 20–72 may appear in
      `src/`. The screen consumes the `@theme inline` keys from `globals.css`
      (`bg-background-base`, `text-text-secondary`, `border-border-default`,
      `text-accent`) which already resolve to these same values via `--graphite-*`

The export's values do match `globals.css`, so this is a discipline defect, not a
colour defect — but it is the exact route by which a hex reaches `src/`.

### X3 — Five duplicated state blocks → one component tree

The export repeats the whole screen five times (`default`, `practice`, `starting`,
`failed`, `first-run`), each with its own radio `name` prefix, its own duplicated
`aria-describedby` id, and its own copy of every option. That is the correct shape
for a *proof sheet* — it is what makes the states judgeable together — and the
wrong shape for shipped code.

- [x] No fix to the export; this is the intended proof-sheet shape
- [x] **Consequence for extraction:** the shipped screen is **one** state-driven
      component tree, per `DESIGN-WORKFLOW.md`. Five copies of the markup in `src/`
      would be the single clearest sign the workflow's rule was broken

### X4 — The prototype's fake timing and redirect are discarded

The export's script fakes the whole transaction: a `setTimeout(..., 900)` stands in
for session creation, then `location.assign('designs/interview-room.html')`. Pass 3
§8 said "static shape and feel only… submission, validation, routing and state are
ordinary implementation work".

- [x] No fix to the export; it is reference for *look*, not behaviour
- [x] **Consequence:** `starting` is entered when the real request is in flight and
      left when it settles — never on a timer. Its duration is the request's
      duration. The 900ms is not a design spec to reproduce

### X5 — Practice cost wording drifts from the room · the reason for D-3

The export says **"Excluded from the Readiness Verdict"**. The room's shipped
`PracticeMarker` (`src/app/interview/[id]/components.tsx:60`) says **"Excluded from
Readiness Verdict"** — no "the". The doorway's promise and the room's marker are
the same claim rendered twice, and they already disagree.

- [x] Pick one canonical string and use it in both. Adopt the export's
      "Excluded from the Readiness Verdict" (it reads as prose rather than a label)
- [x] Enforce structurally by lifting the marker (§3), not by remembering

---

## 3. Shared inventory — lift before the screen

Per D-3 and `DESIGN-WORKFLOW.md`'s "extract on second use". Do this **first**, so
the doorway is built from shared pieces rather than retrofitted onto them.

### S1 — Label maps move to the domain · small

`TOPIC_LABELS`, `STYLE_LABELS`, `LENGTH_LABELS` are currently private consts at
`src/app/interview/[id]/room.tsx:18-36`. They are domain data, not room styling.

- [x] Create `src/lib/session/labels.ts` exporting the three maps
- [x] ~~Type the topic map so it must cover every `SEED_TOPIC_IDS` member — a
      missing id should fail `tsc`~~ **Amended: not reachable.** `SEED_TOPIC_IDS`
      is `[string, ...string[]]`, built from a runtime `Set`, so it carries no
      literals to key a `Record` on. `labels.ts` hand-writes the tuple and
      `labels.test.ts` asserts the two sets match — a missing label fails a
      **test**, not a compile. Agreed with the user before implementing
- [x] Export style/length maps keyed by `SessionStyle` / `SessionLength`
- [x] Re-point `room.tsx` at the shared maps; delete the local consts
- [x] Keep the room's existing `?? view.context.topic` fallback behaviour intact

**Acceptance:** the room renders identical context text; `pnpm test` green; adding
a seventh seed topic without a label fails `labels.test.ts`.

### S2 — `PracticeMarker` → `src/components/ui/` · small

Currently private to the room. The doorway needs the same mark with the same
promise (X5).

- [x] Move to `src/components/ui/practice-marker.tsx`
- [x] Single canonical cost string, used by both consumers
- [x] Keep the existing dotted-circle treatment and `aria-hidden` on the glyph
- [x] Re-point the room's import; no visual change in the room

**Acceptance:** room's practice state renders exactly as before; both screens
render byte-identical cost copy.

### S3 — The error banner → `src/components/ui/banner.tsx` · medium

The room's `FailureBanner` couples the banner *visual* (border-y, `!` glyph,
title + detail, `role="alert"`) to room-specific *actions* (Retry / End session)
and to `RoomFailure`. The doorway needs the visual with a different action and a
different failure type.

- [x] Extract the presentational shell: `role="alert"`, the mark, title, detail,
      and a slot for actions. No knowledge of `RoomFailure`
- [x] Rebuild the room's `FailureBanner` on top of it, keeping its retryable /
      non-retryable button logic and copy unchanged
- [x] Doorway composes the same shell with a single Retry action
- [x] Preserve the `color-mix` border treatment via tokens, not a new hex

**Acceptance:** every existing room test still passes untouched — this is a
refactor, and the room's behaviour is frozen. If a room test needs editing to stay
green, the extraction changed behaviour and is wrong.

---

## 4. The screen

### G1 — Route and shell · small

- [x] `src/app/page.tsx` — delete the harness (D-1), replace with the doorway
- [x] Server component shell; the form itself is a client component
- [x] Pin `data-theme="dark"` on the screen container (D-2)
- [x] **Verify the pin is not inert** — issue #6's X4 was exactly this attribute
      matching nothing. Confirm in a browser on a *light-mode machine*, not in jsdom

### G2 — State model · medium

One component tree, four states, no duplicated markup (X3).

```
idle ──submit──▶ starting ──ok────▶ router.push('/interview/[id]')
                     │
                     └──fail──▶ failed ──retry──▶ starting
```

- [x] `idle | starting | failed` as a single discriminated state
- [x] `practice` is a *selection*, not a state — the export's separate
      `data-state="practice"` block is proof-sheet shape, not a state machine
- [x] `first-run` is a *variant of idle* driven by data (no sessions yet), not a
      fourth state. See G6
- [x] Selections survive failure — Pass 3 §6d: *"the user's four choices must not
      be lost"*. State lives above the request, so a failed POST never resets it
- [x] `starting` is entered on request start and left on settle (X4)

### G3 — The form · large

- [x] Defaults chosen so the screen is answerable in one keypress (Pass 3 §3):
      topic `system-design`, style `big tech`, length `standard`, practice off —
      matching the export's `checked` attributes
- [x] Topic / style / length as radio groups in `fieldset` + `legend`, per Pass 3 §7
- [x] Values are **ids**, labels are display-only (D-5). Submit
      `{ topic, style, length, practice }` and nothing else — the schema is
      `.strict()` and a stray key is a 400
- [x] **Never send `difficulty`.** Not as `undefined`, not as a default. The schema
      rejects it, and the screen must not know the concept exists
- [x] Practice opt-in as a peer input (Pass 3 §3 — "level with the other three"),
      with its cost programmatically associated via `aria-describedby`, using the
      shared marker from S2
- [x] Style/length glosses rendered as description, never as an ordered ramp

### G4 — Submission and the way into the room · medium

- [x] `POST /api/sessions` with the four fields
- [x] On 201: `router.push('/interview/' + sessionId)`
- [x] On failure: `failed`, selections intact, retry available
- [x] **Never echo raw error text** (Pass 3 §6d, and the repo convention). The route
      already returns distinct shapes for 400 / 429 / 503 / 502 / 500 — map them to
      calm copy here, do not render `error` from the body
- [x] Map status to the room's three kinds (D-7), reusing its vocabulary:

      | status          | kind                   | Retry            |
      | --------------- | ---------------------- | ---------------- |
      | 503             | `provider-unavailable` | live             |
      | 429             | `quota-exhausted`      | disabled         |
      | 502             | `unusable-response`    | live             |
      | 500 / network   | `provider-unavailable` | live             |

- [x] Honour `Retry-After` on 429 if present — the route already sets the header
- [x] **400 is a bug, not a user condition.** With a fixed option set and
      ids-as-contract (D-5), a rejected config means the form posted something the
      `.strict()` schema refuses — my defect, not something the user can act on. It
      must not get reassuring "try again" copy that normalises it. Render the
      generic failure, and make it loud in development rather than silent
- [x] Guard double-submit: `starting` disables the action, and a second submit
      while in flight is a no-op
- [x] Compose the request with an abort on unmount so a resolved fetch cannot
      `setState` on a dead tree

### G5 — Accessibility and keyboard · medium

Carried requirements from Pass 3 §7, and a defect Pass 2 actually shipped.

- [x] Every label paired with its control — the export wraps inputs in `<label>`,
      which is structurally sound; keep that rather than re-minting `for`/`id`
- [x] Zero "no label associated with a form field" console issues
- [x] `fieldset`/`legend` for each group, so a screen reader announces a set
- [x] Practice cost associated via `aria-describedby` — the export's five
      duplicated ids collapse to one (X3), so use `useId()` rather than a literal
- [x] Submittable from anywhere via Enter; visible focus ring on every control
- [x] `starting` announces itself; `failed` is `role="alert"` and takes focus
- [x] Respect `prefers-reduced-motion` on every transition

### G6 — First run · small

Built, per D-6.

- [x] "No interviews yet." rendered when the user has no sessions
- [x] Read the count server-side in the existing page render; do not add a client
      fetch, and do not add a route handler for it
- [x] Existence check, not a tally — `count` with `take: 1`, or `findFirst`
      selecting `id`. The number must never reach the client: a session count is
      adjacent to the performance information §5 forbids
- [x] It must not feel broken, and must not compensate with encouragement
      (Pass 3 §6e)
- [x] Server-rendered, so it costs no client state and cannot flash the wrong
      variant on load

---

## 5. What must not appear

Absent, not styled down. Asserted in tests (§6), not merely reviewed.

- Any difficulty control — slider, level, number, "hard mode", or style/length
  presented as an ordered ramp
- Any performance information — score, verdict, proficiency, trend, streak, or a
  topic framed as a weakness
- Token counts, cost, session ids, phase or state badges (everything the deleted
  harness showed)
- Encouraging micro-copy
- A timer, question count, or anything implying session shape. `turnCap` and
  `probeBudget` exist per length and **must never be visible or inferable** — do
  not render "8 questions" or "~20 min"

---

## 6. Testing

Tier 1 only, per `docs/adr/0011` — fast, deterministic, **no model calls**.
`src/**/*.test.tsx`, jsdom project, `@/lib/db` and fetch mocked.

- [x] **The forbidden-content test.** Reuse the room's `FORBIDDEN` pattern
      approach (`room.test.tsx:30`), extended with `/difficulty/i`, `/score/i`,
      `/readiness/i` (except the practice cost string), `/\d+\s*(min|questions)/i`.
      Assert the screen rendered *first* — "no counter appears" is vacuously true
      of a blank page, a trap the room's test already documents
- [x] **The contract test.** Submitting posts exactly
      `{ topic, style, length, practice }` with **id** values, and no `difficulty`
      key. This is the test that catches D-5 drift
- [x] **Defaults test.** On arrival, one keypress submits a valid body
- [x] **Selection-survives-failure test.** Choose non-defaults, force a rejected
      POST, assert every choice is still selected in `failed`
- [x] **Navigation test.** A 201 pushes `/interview/<id>`; a failure pushes nothing
- [x] **No-raw-error test.** A 500 carrying a detailed body renders none of it
- [x] **Label-association test.** Every input resolves to an accessible name
- [x] S1–S3 refactors: existing room tests pass unedited — **one sanctioned
      exception**, the X5 copy string in `room.test.tsx`, which changed because the
      canonical practice cost changed. No assertion was weakened to stay green

### Browser verification (Always Works™)

jsdom cannot see the two defects that mattered most in issue #6. Required before
calling this done:

- [x] Real `pnpm dev`, real Postgres, real session created, real landing in the room
- [x] **On a light-mode machine** — confirm the dark pin is live, not inert (X4/D-2)
- [x] Desktop and ~400px
- [x] A forced failure (stop the provider / block the route) reaching `failed` with
      selections intact, then a successful retry
- [x] Zero console errors, zero label-association warnings
- [x] Contrast measured on borderline surfaces, not assumed

---

## 7. The HITL judgement

Acceptance criterion: *"Reads as the doorway to a calm room, not a settings page."*
Pass 3 §9 makes state (a) the whole issue — "everything else is secondary".

This cannot be self-certified. After the browser pass, present the resting state
and get an explicit judgement from the user before the issue closes. If it reads
as a form, the fix goes back to the design agent (a *look* problem), not into
hand-patched CSS — per `DESIGN-WORKFLOW.md`, "what goes back to the design agent".

---

## 8. Sequencing

1. §2 — fix export defects (X1, X5 decision), record the rest
2. §3 — S1, S2, S3 lifts, room tests green and unedited throughout
3. §4 — G1, G2, G3, G4, then G5, G6
4. §6 — Tier 1 tests alongside, browser pass at the end
5. §7 — HITL judgement
6. Review section below

Verify continuously rather than at the end — issue #6's G1 governing constraint.

---

## 9. Out of scope

- The dashboard (#11). If it ships, its primary action points here
- **A way out of the room back to the doorway** (D-8). The room's End session path
  is the designed exit; #11 owns the landing surface
- Topic selection driven by proficiency (#10, #16)
- Resuming an existing session (#14)
- Voice
- Any new dependency. No data-fetching library — `fetch` against the existing
  route handlers ([[adr-0008]])

---

## Review

### §2 — Export defects (complete)

**X1 fixed.** The stray `+` at line 188 is removed. It was invalidating the whole
`.screen-main` selector, so the grid, centring and responsive padding were being
dropped by the CSS parser — the screen's main layout block did nothing. Verified
by `grep -c '^+'` returning 0 and the selector parsing at both line 188 and 324.

**X2 recorded, not restructured.** Lines 20–72 redeclare the palette inline,
exactly what Pass 3 §8 forbade. Values match `globals.css`, so it is a discipline
defect rather than a colour one. Enforced at extraction instead: no hex from the
export reached `src/` — the screen consumes `bg-background-base`,
`text-text-secondary`, `border-border-default`, `bg-accent-subtle` and friends.

**X3 recorded.** Five duplicated state blocks are correct proof-sheet shape. The
shipped screen is one state-driven tree; `Phase` is a discriminated union and the
markup appears once.

**X4 recorded.** The prototype's `setTimeout(…, 900)` and
`location.assign('designs/interview-room.html')` are discarded. `starting` is
entered when the request starts and left when it settles, so its duration is the
request's duration.

**X5 fixed, and it justified D-3.** The export said "Excluded from **the**
Readiness Verdict"; the room's shipped marker said "Excluded from Readiness
Verdict". Two copies of one claim had already drifted before a second consumer
existed. Now one exported `PRACTICE_COST`.

### §3 — Shared inventory (complete)

`src/lib/session/labels.ts`, `src/components/ui/practice-marker.tsx`,
`src/components/ui/banner.tsx`. Committed separately (`9f61d08`) so the
behaviour-preserving lift stays reviewable apart from the new screen.

**Deviation from the plan, agreed with the user.** S1 was to make a missing label
fail `tsc`. That is not reachable: `SEED_TOPIC_IDS` is typed `[string, ...string[]]`
because it is built from a runtime `Set`, so it carries no literals to key a
`Record` on. Recovering the guarantee would mean narrowing `topicId` in
`questions.ts` — the source of truth for two zod schemas — in service of a UI
label map. Chosen instead: a hand-written literal tuple in `labels.ts`, plus
`labels.test.ts` asserting it and `SEED_TOPIC_IDS` are the same set. A seeded
topic with no label now fails a **test** rather than a compile, one step weaker
than planned, with no risk to merged schema code.

**Acceptance bar held.** Room tests pass with exactly one edit: the X5 copy string
in `room.test.tsx`. That is a deliberate copy change, not a behaviour change, and
it is the only line of room test code touched. `components.tsx` shrank 75 lines.

### §4 — The screen (complete, pending browser verification)

`src/app/page.tsx` is a server component doing the G6 existence check;
`src/app/start-interview.tsx` owns the form and the network.

- **Harness deleted** (D-1), 422 lines. `scripts/verify-persona.ts` never imported
  it — the issue's premise was wrong, verified by reading its imports.
- **Dark pinned** (D-2) with the `[data-theme]` scoping note carried from #6's X4.
- **G6 is an existence check**, not a tally: `findFirst` selecting `id` on the
  indexed `userId`. The count never reaches the client.
- **400 deliberately absent** from the failure map (D-7), with the reasoning in a
  `!` note at the call site.
- **Reduced motion**: the spinner uses `motion-safe:`/`motion-reduce:` as the room
  does. The first draft animated unconditionally, violating Pass 3 §7.

### Testing evidence

| Check | Result |
| --- | --- |
| `pnpm test` | 348 passed / 30 files (was 330 / 28 at baseline) |
| `npx tsc --noEmit` | clean |
| `pnpm lint` | exit 0 |
| `pnpm build` | compiled; `/` emitted as a dynamic server route |
| Doorway tests | 13 passed |

**The forbidden-content assertions were proved to bite**, not assumed. Injecting
`Difficulty: 3` into the orientation copy turned exactly the two rendering tests
red with `expected … not to match /\bdifficulty\b/i`; the file was then restored
and re-verified at 0 occurrences and 13/13 green. A screen-content assertion that
has never failed is not evidence.

### §6 — Browser pass (run, on :3002)

Driven through Chrome DevTools against the running dev server, real Postgres and
real Gemini. Captures in `.screenshots/` (gitignored).

**X4 does not recur — the dark pin is live.** With `prefers-color-scheme: light`
actively emulated, the pinned container computes `background: rgb(12,13,15)` and
`color: rgb(241,243,245)`, and `--graphite-bg-base` resolves to `#0c0d0f`. The
attribute is doing work rather than matching nothing. This was the single most
likely defect and the reason the pass was non-negotiable.

**Layout.** Desktop 1440: topic in 2 columns (380px each), style and length in 3
(253px each), content capped at 760px. Emulated 400px: all three groups collapse
to one column, no horizontal overflow (`scrollWidth === innerWidth === 400`),
20px side gutters, full-width 360px action, and **zero touch targets under 44px**.

**Contrast, measured rather than assumed** (WCAG AA needs 4.5:1 for normal text):

| pair | ratio |
| --- | --- |
| gloss on selected (accent-subtle) | **5.03** |
| gloss unselected | 6.22 |
| selected label | 7.03 |
| primary button | 7.34 |
| orientation / legend / practice cost | 10.2 |
| unselected label | 17.48 |

The gloss-on-selected pair is the thinnest margin on the screen and it is 11px
text. It passes, but it is the first thing to revisit if the palette moves.

**`starting` is real, and `room-pulse` actually runs.** Captured mid-flight: button
"Starting interview" and disabled, `aria-busy="true"`, the live region announcing
"Creating your interview.", all three fieldsets disabled, and three bars with
`animationName: "room-pulse"`, `animationPlayState: "running"`. No test could see
this — it was the open question flagged before the pass.

**Failure path, forced with a 503.** Banner rendered with the doorway's own copy;
focus moved to the alert wrapper; all four non-default selections survived
(`nodejs` / `tough` / `deep` / practice checked); action relabelled to "Retry" and
stayed enabled; the server's "Model provider is temporarily unavailable" string
never reached the DOM; no session row was written.

**The real path, end to end.** The first live submit hit a genuine transient 503
from Gemini — unplanned, and better evidence than the forced one: the doorway
showed the banner, kept the selections, and wrote a `FAILED` row (never
`COMPLETED`, per the convention). Clicking **Retry** then created
`cmu0bvrvu0003mc40iui44l2u` and **landed in the room**, whose composer rendered and
whose stored config is exactly `system-design / big tech / standard`, `difficulty: 3`,
`practice: false`, `probeBudget: 2`, `turnCap: 16` — difficulty system-owned, never
sent by the form.

**Console: zero errors** on load, at 400px, and on the success path. The only entry
across the whole pass was the expected 503 resource error during the failure.

### §6 — Re-verified after merging `main` (PR #33)

The first browser pass predates PR #33, which replaced the seed lookup in
`createInterviewSession` with `getAvailableQuestionForTopic` — a database path
through the new `Question` / `UserQuestionExposure` tables. Evidence gathered
against the old path does not carry, so the success path was re-proven.

**A 500 appeared first, and it was the environment, not this branch.** Every
`POST /api/sessions` returned 500, including `system-design`, which has two
approved authored questions — so not the thin-bank theory. Out-of-band on Node
22, `getAvailableQuestionForTopic('system-design', …)` returned
`seed-sys-scaling-reads`, the generated client knew `question` and
`userQuestionExposure`, and `question.count` returned 10. The dev server had been
running since 14:24, before the 22:50 merge that added the migration and
`src/lib/questions/*`. Restarting it on the pinned Node 22.22.2, after
`prisma generate`, fixed it. No code change was needed or made.

**Re-proven on the fresh server**, real Postgres and real Gemini:

- Dark pin still live under emulated light: `rgb(12,13,15)` on `rgb(241,243,245)`
- `POST /api/sessions 201 in 3.8s` → `GET /interview/… 200` in the server log
- The room rendered with its composer, header reading
  "System design · Big tech · Standard" through the lifted label maps
- A matching `ACTIVE` row with the submitted config, difficulty system-owned at 3
- Zero console messages on load and on the success path
- `UserQuestionExposure` rows written on the doorway's own path, confirming #33's
  exposure tracking fires through this screen

Verification sessions and exposure rows were deleted afterwards; the database is
back to its pre-pass state.

### §7 — HITL judgement: **passes**

Made by the user against `.screenshots/doorway-desktop-1440.png` (the resting
state at desktop, which is what gets seen every day): it reads as the doorway to a
calm room, not a settings page.

That was #32's real acceptance criterion and the reason it carried `hitl` — the one
thing no test could answer. Pass 3 §9 put it above everything else: *"State (a)
reads as a doorway to a calm room, not a settings page. This is the whole issue…
Everything else is secondary."*

No re-run of Pass 3 is needed. The export stands as built.

### Discovered limitations

**The question bank is thin, and the doorway is what exposes it.** `SEED_QUESTIONS`
holds ten questions across six topics, but `nodejs` and `behavioral` have exactly
**one** each. The doorway offers all six as equals, and until now this was only
reachable by hand-POSTing. Raised as issue #34 rather than papered over here.

**Updated after merging `main`.** PR #33 landed while this branch was open and
changes the picture: `getAvailableQuestionForConcept` now falls through to lazy
generation when a user has seen every cached question for a concept, so a topic
can no longer run dry mid-interview — the failure mode #34 was filed for. What
survives is smaller: the ten authored questions are the `approved: true` rows, so
the two thin topics fall through to unapproved generated questions sooner, and per
[[adr-0001]]/[[adr-0002]] any session served an unapproved question records its
proficiency deltas at **half weight**. A curation chore, not a blocking defect.
#34 has been reframed accordingly rather than closed.
