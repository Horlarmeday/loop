# Issue #15 — Report UI: Takeaway, model answer, dimension scores, gaps

Branch: `15-report-ui`  
Brief: GitHub Issue #15 · decisions: `docs/adr/0002-proficiency-model.md`, `docs/adr/0003-evaluator-trust.md`, `docs/adr/0006-readiness-verdict.md`, `docs/adr/0007-provider-routing.md`, `docs/adr/0008-no-job-runner-phase-1.md`, `docs/adr/0009-session-config-difficulty.md`, `docs/adr/0010-abandoned-sessions.md`, `docs/adr/0011-two-tier-testing.md`, `docs/adr/0012-stopping-condition.md`, `docs/adr/0013-design-first-open-design.md`  
Design: `DESIGN.md` §6, `designs/loop-visual-foundation.html`

---

## Decisions taken up front

Settled with the user before implementation:

- **D-1 — Dedicated route (`/interview/[id]/report`):**  
  The report is an editorial reading surface (`DESIGN.md` §2, §6) requiring generous line length (~64–68ch), calm typography, back-navigation to Dashboard (`/`) and History (`/history`), and full long-form transcript review. It is hosted at `/interview/[id]/report`.
- **D-2 — Strict learning sequence:**  
  DOM and visual order is strictly:  
  `Primary Takeaway → Model Answer → Dimension Scores → Concept Gaps & Strengths → Verbatim Transcript`.  
  Scores are never the headline (`DESIGN.md` §6).
- **D-3 — Headline takeaway derivation:**  
  Takeaway is derived from the highest-severity gap note (`gaps.find(g => g.severity === 'high') ?? gaps[0]`), falling back to a structured synthesis of findings if no gaps were detected. No database schema migration or evaluator prompt rework is required.
- **D-4 — In-room completion transition:**  
  When an interview ends and enters the terminal waiting state (`"Your report is being prepared."`), the room polls `/api/sessions/[id]/report`. Once the report is ready, it presents a primary `"View report →"` button linking directly to `/interview/[id]/report`, while keeping `"Return to Loop"` available (no jarring layout shifts or auto-redirects).
- **D-5 — "Drill this gap" action link:**  
  Every gap button links to:  
  `/start-interview?topic=<topicId>&concept=<conceptId>&mode=drill`  
  This integrates cleanly with the existing doorway and topic selector, laying the groundwork for the upcoming Tutor drill slices.
- **D-6 — Verbatim transcript presentation:**  
  Rendered below gaps and strengths as a clean, full-width dialogue section with speaker labels (`[Interviewer]` / `[You]`) and comfortable dark-theme reading measure.
- **D-7 — Confronting, unsoftened instrument register (`DESIGN.md` §1):**  
  Strictly zero celebratory or encouraging copy ("good job", "nice", confetti, level-ups). A regressed score is shown dropping.
- **D-8 — Explicit session class legibility (`DESIGN.md` §7, [[adr-0009]], [[adr-0010]]):**  
  Normal, Practice, and Partial session classes are marked prominently with `SessionMarker`. Practice and Partial reports carry visible, plain notices stating that the session is excluded from the Readiness Verdict.
- **D-9 — Dark-first with light theme support (`DESIGN.md` §3):**  
  Authored with Graphite / Cobalt tokens, Geist font, accessible WCAG AA contrast.
- **D-10 — Report feedback out of scope:**  
  Per Issue #15, thumbs up/down feedback capture is deferred to its own slice.

---

## Tasks

- [x] 1. **Report Domain Service & Data Aggregation (`src/lib/report/service.ts`, `types.ts`):**
      - Implement `getReportViewData(sessionId: string, userId: string)`:
        - Query session, report, reportJob, and messages from Prisma.
        - Verify session belongs to user (return `null` for not found / forbidden).
        - Resolve in-scope concept IDs to concept titles and summaries via `@/lib/curriculum`.
        - Determine session class (`normal`, `practice`, `partial`), duration in minutes, and date label.
        - Derive headline `takeaway` from top-severity gap.
        - Calculate overall score and dimension scores.
      - Implement pure helper `deriveTakeawaySentence(gaps, strengths, overall)`.
      - Tier-1 unit tests in `src/lib/report/service.test.ts`. _(M)_
- [x] 2. **Shared UI & Report Components (`src/components/report/` or `src/app/interview/[id]/report/`):**
      - `ReportHeader`: Wordmark, back navigation (`← Dashboard`, `History`), theme toggle, session metadata, prominent `SessionMarker`, and verdict exclusion notice for Practice/Partial.
      - `TakeawaySection`: Eyebrow, prominent confronting takeaway sentence (~18–20px Geist, max-w-[56ch]).
      - `ModelAnswerSection`: High-signal senior exemplar response with editorial styling, left border in `--color-border-strong`, max-w-[68ch].
      - `DimensionScoresSection`: 4 evaluator dimensions (correctness, depth, tradeoffs, communication) with tabular figures, neutral magnitude bars (no green/red approval ramps), and overall score readout.
      - `GapsSection`: Concept gaps sorted by severity, with severity badge, critique note, and `Drill this concept →` action link.
      - `StrengthsSection`: Concept strengths with evidence from transcript.
      - `TranscriptSection`: Verbatim session dialogue with speaker roles (`[Interviewer]` / `[You]`) and comfortable reading typography.
      - `ReportPendingState`: Live polling component checking `/api/sessions/[id]/report` while `ReportJob` is `PENDING` or `PROCESSING`.
      - `ReportFailedState`: Non-leaking error banner with retry or dashboard return.
      - Tier-1 tests for individual sections. _(L)_
- [x] 3. **Page Route Integration (`src/app/interview/[id]/report/page.tsx`):**
      - Create Server Component loading `getReportViewData`.
      - Return 404 for unauthorized or non-existent sessions.
      - Render `ReportPendingState` if job is running.
      - Render `ReportFailedState` if job failed.
      - Render full `ReportView` when complete.
      - Tier-1 tests in `src/app/interview/[id]/report/page.test.tsx` covering all states: normal, practice, partial, pending, failed, not found. _(M)_
- [x] 4. **Cross-Screen Navigation & In-Room Transition:**
      - Update `/history` (`src/app/history/interview-history.tsx`): Session rows for completed reports link to `/interview/[id]/report`.
      - Update `/interview/[id]` live room terminal state (`src/app/interview/[id]/components.tsx`, `live-room.tsx`): Poll report status; when ready, display primary button `"View report →"` linking to `/interview/[id]/report`.
      - Tier-1 tests for `/history` and `TerminalState` updates. _(S)_
- [x] 5. **Full Verification Suite:**
      - Run `pnpm test` (assert all 600+ tests pass, plus new report tests).
      - Check absence of celebratory words and forbidden copy (`expectNothingForbidden`).
      - Run `pnpm lint`, `npx tsc --noEmit`, `pnpm build`.
      - Manual browser verification across viewports and dark/light themes.
      - Fill out `## Review` section with changes summary and verification evidence. _(S)_

---

## Review

### Changes Summary
1. **Report Domain Models & Aggregator (`src/lib/report/`):**
   - Created `types.ts` with strict types: `ReportViewData`, `ReportGapItem`, `ReportStrengthItem`, `ReportDimensionScores`, `ReportTranscriptTurn`.
   - Created `service.ts`:
     - Implemented `deriveTakeawaySentence()` that leads with the highest-severity gap critique note, or clean factual fallbacks without celebratory phrasing.
     - Implemented `getReportViewData()` handling Prisma loading, user isolation, concept resolution from curriculum, metadata formatting, session class classification (`normal`, `practice`, `partial`), and transcript reconstruction with `[Interviewer]` / `[You]` role mapping.
   - 8 Tier-1 tests in `src/lib/report/service.test.ts`.

2. **Report Page & UI Components (`src/app/interview/[id]/report/`):**
   - Editorial report view in `report-view.tsx` with strict order prescribed by `DESIGN.md` §6:
     `Takeaway → Model Answer → Dimension Scores → Gaps → Strengths → Verbatim Transcript`.
   - Added unsoftened verdict exclusion notices and `SessionMarker` for Practice and Partial sessions (`DESIGN.md` §7).
   - Plain tabular display for 4 evaluator dimensions (correctness, depth, tradeoffs, communication) with neutral magnitude bars and zero green-means-good color ramps.
   - Drill action links on every gap: `/start-interview?topic=<topicId>&concept=<conceptId>&mode=drill`.
   - Handled pending report generation with client poller `report-pending.tsx` (`PENDING` / `PROCESSING`).
   - Handled report failure with unmasked, secure banner `report-failed.tsx`.
   - Server Component `page.tsx` resolving session report or returning `notFound()`.
   - 6 Tier-1 tests in `page.test.tsx` verifying all states, access control, and strict `expectNothingForbidden()` asserting no congratulatory or celebratory copy exists in rendered output.

3. **Room Transition & History Integration:**
   - Updated `TerminalState` and `CompletedTerminal` in `src/app/interview/[id]/components.tsx`: polls `/api/sessions/[id]/report`; displays primary `"View report →"` button when ready without jumping or disrupting `"Return to Loop"`.
   - Plumbed `onViewReport` in `Stage` and `live-room.tsx`, with updated tests in `live-room.test.tsx`.
   - Updated `getInterviewHistoryData` in `src/lib/dashboard/service.ts` to include `hasReport: Boolean(s.report)`.
   - Updated `src/app/history/interview-history.tsx` to link sessions with reports to `/interview/[id]/report`.
   - Updated `src/app/history/page.test.tsx` to assert report link routing.

### Verification Evidence
- **Vitest Suite**: `pnpm test` passed 60 test files, 636 tests passing (0 failures).
- **Vendor SDK Boundary & ESLint**: `pnpm lint` passed with 0 errors, 0 warnings.
- **TypeScript Compiler**: `npx tsc --noEmit` exited cleanly with 0 type errors.
- **Production Build**: `pnpm build` completed successfully, registering dynamic route `/interview/[id]/report`.
- **Instrument Tone**: Verified absence of exclamation marks, congratulatory phrases, or gaming mechanics in all report surfaces via `expectNothingForbidden()`.
- **Robust State Guards**: Gated concept fetching and transcript generation behind completed reports; guarded against fabricating scores for un-evaluated sessions; bounded polling with AbortController and terminal failure handling.
