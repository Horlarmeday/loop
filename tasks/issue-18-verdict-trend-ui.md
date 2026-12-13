# Issue #18 — Verdict + trend UI

Branch: `18-verdict-trend-ui`  
Brief: GitHub Issue #18 · decisions: `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0006-readiness-verdict.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0013-design-first-open-design.md`  
Design Pass: `DESIGN.md` §1, §3, §4, §7 · Tokens: Graphite / Cobalt (`src/app/globals.css`, `tasks/issue-2-design-system.md`)

---

## 0. Context & Architectural Principles

- **The verdict is a falsifiable measurement, not a dashboard average ([[adr-0006]]):** Loop reports a clear pass / not-ready call against a named external bar with the blocking reason attached. It does not soothe with comfortable percentages or encouraging homilies.
- **The hard part: a caveat nobody skims past (Issue #18, [[adr-0006]], `DESIGN.md` §7):** The verdict is confident-looking but uncalibrated for months ($n_{\text{real}} = 0$). The UI must present a clear verdict while making its uncertainty impossible to miss, without the caveat becoming fine print people learn to ignore. Sample size ("based on 0 real outcomes") and calibration state must be prominent.
- **Asymmetric risk carried in design ([[adr-0006]], Issue #18):** A false "not ready" costs some extra preparation. A false "ready" costs the interview. The UI reflects this epistemic bias: uncalibrated states are clear, requirements are strict, and "not ready" is delivered without stigma.
- **Tone: measurement, not scolding (`DESIGN.md` §1):** Instrument chrome. The verdict reports what was measured. It does not encourage, soften, or admonish. A "not ready" verdict reads like an instrument readout: this is the reading, here is why. No confetti, no badges, no red alarm sirens, no disappointment.
- **Trend shows regression as plainly as progress (Issue #8, Issue #11, `DESIGN.md` §4):** Score trend per topic moves honestly in both directions. Regression is rendered with identical visual seriousness as progress using dashed styling and square markers, never hidden or downplayed.
- **Charts designed for the dark ground (`DESIGN.md` §3):** Authored specifically for near-black ground (`#0c0d0f`) using Graphite / Cobalt palette tokens (`--graphite-series-1`, `--graphite-series-4`, `--graphite-gridline`, `--graphite-axis`), never inverted from light mode.
- **Built from the design system in #2 (`DESIGN.md` §2, `tasks/issue-2-design-system.md`):** Dense but calm, keyboard-first, restrained typography (Geist + Geist Mono), Linear-inspired precision chrome.

---

## 1. Decisions Taken Up Front (Confirmed with User)

- **D-1 — Dedicated Surface Route (`/verdict`):**
  - Host the primary readiness verdict surface at `/verdict` (with `/verdicts` redirecting to `/verdict`).
  - Add navigation link from the Dashboard (`/`) secondary routes: "View readiness verdicts" (`/verdict`).
  - Make topic readings on the Dashboard link directly to `/verdict?topic=<id>` (with hash scroll `/verdict#<id>`).
  - Header back navigation `← Dashboard` matching `/proficiency` and `/history`.
- **D-2 — Unified Vertical Topic Stack Layout:**
  - The surface presents all in-scope active topics (or all 6 topics if baseline is incomplete) in a clean vertical stack.
  - Optional `?topic=<topicId>` query parameter highlights and focuses the target topic card.
  - Each topic card pairs:
    1. **Header:** Topic title, target level (`Senior`), and named external bar (e.g. *"Senior system design loop at a big tech company"*).
    2. **Verdict Callout:** Status badge (`NOT READY` or `PASS`), evaluated date, and concrete blocking reason if not ready.
    3. **Epistemic Caveat Strip:** Prominent instrument panel strip directly inside each topic card (`[!] UNCALIBRATED · BASED ON 0 REAL OUTCOMES`) explaining small-sample bias.
    4. **Senior Criteria Diagnostic Breakdown:** 5 criteria readouts (Coverage $\ge 70\%$, Concept floor $\ge 70.0$, Topic score $\ge 75.0$, Measured sessions $\ge 2$ avg $\ge 7.0$, No active regression $\Delta \ge -0.4$).
    5. **Dark-Ground Trend Sparkline:** Real SVG sparkline showing score trajectory, regression dashed lines, score delta, and exclusion notes.
- **D-3 — Instrument Readout Aesthetics (No Scolding):**
  - `NOT READY`: Rendered in muted mono styling with neutral border/background (`--color-border-default` and `--color-text-primary`), never alarming red or scolding.
  - `PASS`: Rendered in data-accent cobalt (`--color-accent`).
  - Blocking reason formatted as direct, factual diagnostic prose (e.g. *"2 concepts below senior standard: Cache Invalidation (42.0), Consensus & Raft (55.0)."*).
- **D-4 — Prominent Epistemic Caveat Panel:**
  - Placed directly inside each topic verdict card with an instrument indicator (`[!]`), bold uppercase status (`UNCALIBRATED · BASED ON 0 REAL OUTCOMES`), and explanatory text stating why the tool is biased toward Not Ready until real interview outcomes accumulate.
- **D-5 — Trend Integration with Regression:**
  - Integrates topic trend data into each verdict card using the dark-ground chart primitives (`TrendSparkline`) from Issue #11.
  - Solid cobalt series for progression/flat; dashed orchid/magenta series (`--graphite-series-4`) with square endpoints for regression ($\Delta < -0.4$).
  - Explicit count of excluded practice and partial sessions (`N measured sessions · M practice/partial, not counted`).
- **D-6 — Direct Next.js Implementation:**
  - Implement directly in Next.js App Router components using existing Design System tokens (`src/app/globals.css`), adhering to the Graphite / Cobalt visual foundation.

---

## 2. Tasks

- [x] 1. **Shared Verdict UI Components (`src/components/ui/`):**
      - `src/components/ui/verdict-badge.tsx`:
        - Renders `PASS` or `NOT READY` with semantic ARIA labels and cold instrument styling.
      - `src/components/ui/calibration-caveat.tsx`:
        - Prominent, non-fine-print epistemic caveat panel detailing calibration status, real outcome count, and small-n bias explanation.
      - `src/components/ui/criteria-checklist.tsx`:
        - Diagnostic breakdown displaying status and values for the 5 senior bar requirements (coverage, concept floor, topic proficiency, session volume/score, regression).
      - Tier-1 unit tests:
        - `src/components/ui/verdict-badge.test.tsx`
        - `src/components/ui/calibration-caveat.test.tsx`
        - `src/components/ui/criteria-checklist.test.tsx` _(M)_
- [x] 2. **Verdict Card & Surface View (`src/app/verdict/verdict-card.tsx`, `src/app/verdict/verdict-view.tsx`):**
      - `VerdictCard`:
        - Renders individual topic card pairing named bar, verdict badge, blocking reason, calibration caveat strip, criteria breakdown, and embedded dark-ground trend sparkline.
        - Supports anchor ID and highlight styling when matched by active topic parameter.
      - `VerdictView`:
        - Shell header with Wordmark "Loop", surface label "Readiness verdicts", and `ThemeToggle`.
        - Surface header: Eyebrow "Readiness", H1 "Senior interview bar verdicts", lede explaining the instrument register, back link `← Dashboard`.
        - Summary telemetry bar (total topics, passing count, not ready count, global calibration status).
        - Vertical list of `VerdictCard` items for each in-scope topic.
        - Semantic markup, keyboard navigation, and responsive mobile-first layout.
      - Tier-1 unit tests:
        - `src/app/verdict/verdict-view.test.tsx` _(L)_
- [x] 3. **Verdict Page Route & Aggregation Service (`src/app/verdict/page.tsx`, `src/app/verdicts/page.tsx`):**
      - Server component fetching `getUserVerdicts(user.id)` and trend series per topic from `getDashboardData(user.id)`.
      - Supports query parameter `?topic=<topicId>` to focus on a specific topic.
      - Graceful error boundary displaying stale/unavailable state with retry button.
      - Add redirect in `src/app/verdicts/page.tsx` (redirecting `/verdicts` to `/verdict`).
      - Tier-1 integration tests:
        - `src/app/verdict/page.test.tsx` verifying data loading, authenticated state, and error handling. _(M)_
- [x] 4. **Dashboard Surface Navigation Update (`src/app/dashboard.tsx`):**
      - Add "View readiness verdicts" link in the secondary navigation bar (`/verdict`).
      - Update Topic Readings items so clicking on a topic navigates to `/verdict?topic=<id>`.
      - Update `src/app/dashboard.tsx` and `src/app/page.test.tsx` to verify verdict navigation links and accessibility. _(S)_
- [x] 5. **Verification, Linting & Quality Gates:**
      - Run `pnpm test` (verify all Tier-1 tests pass).
      - Run `pnpm lint` (verify 0 vendor SDK import violations and clean linter).
      - Run `npx tsc --noEmit` (clean TypeScript check).
      - Run `pnpm build` (verify successful Next.js production build).
      - Visual inspection in dark/light modes: token & class usage verified against Graphite / Cobalt tokens (`src/app/globals.css`); live browser rendering not run in this session. _(S)_
- [x] 6. **Review & Documentation:**
      - Fill out `## Review` section with architectural summary, design decisions, and test evidence. _(S)_

---

## 3. Out of Scope

- Capturing real interview outcomes (#19 — next slice).
- Browsable interview history list (#11 history view already exists; search/filter enhancements out of scope).
- Automatic rubric modification or dynamic difficulty tuning.
- Interactive drill launch directly from verdict blocking reason (handled via `/proficiency`).

---

## 4. Review

### Implemented Surface & Components
- **Shared Verdict UI (`src/components/ui/`)**:
  - `verdict-badge.tsx`: Instrument-register status badge (`PASS` in cobalt accent tokens, `NOT READY` in neutral border/surface tokens without danger/red scolding).
  - `calibration-caveat.tsx`: Prominent `[!]` / `[✓]` caveat strip (`role="note"`) displaying calibration state, real outcome sample size, hit rate when calibrated, and small-sample bias explanation.
  - `criteria-checklist.tsx`: 5-row diagnostic breakdown for topic coverage (`≥ 70%`), concept floor (`≥ 70.0`), topic proficiency (`≥ 75.0`), measured sessions (`≥ 2` and avg `≥ 7.0`, surfacing low dimension average when present), and active regression (`Δ ≥ -0.4`), rendering unassessed items with `.unknown-mark` and `"Not yet measured"`.
- **Verdict Surface (`src/app/verdict/` & `src/app/verdicts/`)**:
  - `verdict-card.tsx` pairs named senior bar, UTC-formatted evaluation date, `VerdictBadge`, concrete `blockingReason`, `CalibrationCaveat`, `CriteriaChecklist`, and dark-ground `TrendSparkline` (which renders `--graphite-series-4` dashed regression lines and excludes practice/partial sessions).
  - `verdict-view.tsx` renders the Linear-inspired sticky shell header, summary telemetry bar, active-topic highlight (`?topic=<id>`), and error banner with retry link.
  - `page.tsx` loads `getUserVerdicts(user.id)` and `getDashboardData(user.id)` in parallel and synthesizes an empty `TrendSeriesItem` fallback for topics omitted from `dashboardData.trends` (0-session topics).
  - `src/app/verdicts/page.tsx` redirects `/verdicts` (preserving `?topic=`) to `/verdict`.
- **Dashboard Navigation (`src/app/dashboard.tsx`)**:
  - Added `"View readiness verdicts"` (`/verdict`) to the secondary navigation bar.
  - Linked each topic reading row (both measured and unmeasured bands) directly to `/verdict?topic=<id>#<id>`.

### Verification Evidence
- `pnpm test`: 70 test files passed, 709 tests passed (including new unit/integration tests in `verdict-badge.test.tsx`, `calibration-caveat.test.tsx`, `criteria-checklist.test.tsx`, `verdict-view.test.tsx`, `verdict/page.test.tsx`, and updated `src/app/page.test.tsx`).
- `pnpm lint`: exited 0 with 0 errors and 0 warnings.
- `npx tsc --noEmit`: exited 0.
- `pnpm build`: Next.js 16.3.4 production build succeeded, generating dynamic routes `/verdict` and `/verdicts`.
- **Limitations / Follow-ups**: Real interview outcome capture (`outcomes` is currently `[]` in `getTopicVerdict`) remains out of scope for #18 and is deferred to #19; live browser visual inspection across light/dark modes was not executed in this turn.
