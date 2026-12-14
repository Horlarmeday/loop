import Link from 'next/link';
import { SessionMarker } from '@/components/ui/session-marker';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import type { ReportViewData } from '@/lib/report/types';
import { ReportFeedback } from './report-feedback';

export function ReportView({ data }: { data: ReportViewData }) {
  const {
    sessionId,
    topicId,
    topicTitle,
    sessionStyle,
    sessionLength,
    sessionClass,
    dateLabel,
    durationMinutes,
    overallScore,
    takeaway,
    modelAnswer,
    dimensionScores,
    gaps,
    strengths,
    transcript,
    isPartial,
    isPractice,
    feedbackVerdict,
    feedbackNote,
  } = data;

  return (
    <div className="bg-background-base text-text-primary min-h-dvh">
      {/* Shell Header */}
      <header className="border-border-subtle bg-background-base/95 sticky top-0 z-20 grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 border-b px-6 backdrop-blur-md">
        <Link
          href="/"
          className="text-text-primary font-[680] tracking-[-0.025em] no-underline"
        >
          Loop
        </Link>
        <span className="text-text-tertiary truncate text-center font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
          Interview Report · {topicTitle}
        </span>
        <ThemeToggle />
      </header>

      {/* Surface */}
      <main className="mx-auto w-[min(780px,calc(100%-48px))] max-w-[780px] px-0 py-[clamp(40px,7vh,72px)] pb-[96px] outline-none">
        {/* Navigation Breadcrumb */}
        <div className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors before:text-text-tertiary before:content-['←']"
          >
            Dashboard
          </Link>
          <Link
            href="/history"
            className="text-text-secondary hover:text-text-primary text-[13px] font-semibold no-underline transition-colors"
          >
            All sessions
          </Link>
        </div>

        {/* Session Metadata & Prominent Class Distinction */}
        <div className="border-border-subtle mb-10 border-b pb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-text-tertiary mb-1.5 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                {topicTitle} · {sessionStyle} · {sessionLength}
              </span>
              <h1 className="text-text-primary text-[clamp(24px,3.5vw,32px)] leading-[1.2] font-bold tracking-[-0.03em]">
                Evaluation Report
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <SessionMarker sessionClass={sessionClass} />
              <span className="text-text-tertiary text-xs">
                {dateLabel} · {durationMinutes} min
              </span>
            </div>
          </div>

          {/* Unsoftened Verdict Exclusion Notice for Practice or Partial */}
          {(isPractice || isPartial) && (
            <div
              role="note"
              className="border-border-default bg-background-raised/60 text-text-secondary mt-5 rounded border p-3.5 text-xs leading-relaxed"
            >
              <strong className="text-text-primary block font-medium mb-0.5">
                {isPractice ? 'Practice Session' : 'Partial Session'}
              </strong>
              {isPractice
                ? 'Run below system difficulty. This session trains proficiency and updates concept memory, but is excluded from the Readiness Verdict.'
                : 'Abandoned or ended before all rounds completed. Evaluated on available substantive answers; excluded from the Readiness Verdict.'}
            </div>
          )}
        </div>

        {/* 
          1. ORDER: TAKEAWAY FIRST (DESIGN.md §6)
          Lead with one specific sentence naming the most important thing to fix.
          Confronting, not softened, actionable.
        */}
        <section aria-labelledby="takeaway-heading" className="mb-12">
          <span
            id="takeaway-heading"
            className="text-text-tertiary mb-2 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
          >
            Primary takeaway
          </span>
          <p className="text-text-primary max-w-[56ch] text-[clamp(17px,2.2vw,20px)] leading-[1.45] font-semibold tracking-[-0.015em]">
            {takeaway}
          </p>
        </section>

        {/* 
          2. ORDER: MODEL ANSWER SECOND
          What an articulate, high-signal senior answer sounds like.
        */}
        {modelAnswer && (
          <section aria-labelledby="model-answer-heading" className="mb-12">
            <span
              id="model-answer-heading"
              className="text-text-tertiary mb-2.5 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
            >
              Model response
            </span>
            <div className="border-border-strong text-text-secondary max-w-[68ch] border-l-2 pl-4 text-[15px] leading-[1.65]">
              {modelAnswer}
            </div>
          </section>
        )}

        {/* 
          3. ORDER: DIMENSION SCORES THIRD
          Shown plainly, unsoftened, not the headline.
        */}
        <section
          aria-labelledby="dimensions-heading"
          className="border-border-default mb-12 border-y py-6"
        >
          <div className="mb-5 flex items-baseline justify-between">
            <span
              id="dimensions-heading"
              className="text-text-tertiary block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
            >
              Evaluator dimensions
            </span>
            <span className="font-mono text-xs tabular-nums text-text-secondary">
              Overall:{' '}
              <strong className="text-text-primary font-semibold">
                {overallScore}
              </strong>{' '}
              / 10
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-4">
            <DimensionRow
              label="Correctness"
              score={dimensionScores.correctness}
            />
            <DimensionRow label="Depth" score={dimensionScores.depth} />
            <DimensionRow
              label="Trade-offs"
              score={dimensionScores.tradeoffs}
            />
            <DimensionRow
              label="Communication"
              score={dimensionScores.communication}
            />
          </div>
        </section>

        {/* 
          4. ORDER: GAPS FOURTH (EVERY GAP LINKS TO A DRILL)
        */}
        <section aria-labelledby="gaps-heading" className="mb-12">
          <div className="mb-4">
            <span
              id="gaps-heading"
              className="text-text-tertiary block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
            >
              Identified gaps ({gaps.length})
            </span>
          </div>

          {gaps.length === 0 ? (
            <p className="text-text-secondary text-sm">
              No specific concept gaps were identified in this session.
            </p>
          ) : (
            <div className="border-border-default border-y divide-y divide-border-subtle">
              {gaps.map((gap) => (
                <article
                  key={gap.conceptId}
                  className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                >
                  <div className="min-w-0 max-w-[54ch]">
                    <div className="flex items-center gap-2 mb-1">
                      <strong className="text-text-primary text-[14px] font-semibold">
                        {gap.conceptTitle}
                      </strong>
                      <span className="border-border-default bg-background-sunken text-text-secondary rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider">
                        {gap.severity} magnitude
                      </span>
                    </div>
                    <p className="text-text-secondary text-[13px] leading-normal m-0">
                      {gap.note}
                    </p>
                  </div>
                  <div className="flex-none">
                    <Link
                      href={`/start-interview?topic=${encodeURIComponent(
                        topicId,
                      )}&concept=${encodeURIComponent(
                        gap.conceptId,
                      )}&mode=drill`}
                      className="border-border-default bg-background-raised text-text-primary hover:bg-background-overlay inline-flex min-h-9 items-center justify-center rounded border px-3 py-1.5 text-xs font-semibold no-underline transition-colors whitespace-nowrap"
                    >
                      Drill this concept →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* 
          5. STRENGTHS (IF PRESENT)
        */}
        {strengths.length > 0 && (
          <section aria-labelledby="strengths-heading" className="mb-12">
            <div className="mb-4">
              <span
                id="strengths-heading"
                className="text-text-tertiary block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
              >
                Demonstrated strengths ({strengths.length})
              </span>
            </div>

            <div className="border-border-default border-y divide-y divide-border-subtle">
              {strengths.map((st) => (
                <article key={st.conceptId} className="py-3.5">
                  <strong className="text-text-primary text-[13px] font-semibold block mb-0.5">
                    {st.conceptTitle}
                  </strong>
                  <p className="text-text-secondary text-[13px] leading-normal m-0 max-w-[64ch]">
                    {st.note}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* 
          6. EVALUATOR JUDGEMENT FEEDBACK
        */}
        <ReportFeedback
          sessionId={sessionId}
          initialVerdict={feedbackVerdict}
          initialNote={feedbackNote}
        />

        {/* 
          7. FULL VERBATIM TRANSCRIPT
          Long-form editorial measure in dark theme.
        */}
        <section aria-labelledby="transcript-heading" className="pt-4">
          <div className="mb-5 flex items-baseline justify-between border-b border-border-subtle pb-3">
            <span
              id="transcript-heading"
              className="text-text-tertiary block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
            >
              Session transcript
            </span>
            <span className="text-text-tertiary text-xs">
              {transcript.length} turns
            </span>
          </div>

          <div className="space-y-6 max-w-[68ch]">
            {transcript.map((turn, i) => (
              <div key={turn.id || i} className="space-y-1.5">
                <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                  [{turn.role === 'INTERVIEWER' ? 'Interviewer' : 'You'}]
                </span>
                <p className="text-text-secondary text-[14px] leading-[1.6] whitespace-pre-wrap m-0">
                  {turn.content}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function DimensionRow({ label, score }: { label: string; score: number }) {
  const percent = Math.min(100, Math.max(0, score * 10));

  return (
    <div className="grid grid-cols-[88px_1fr_28px] items-center gap-3 text-xs">
      <span className="text-text-secondary font-medium">{label}</span>
      <div className="border-border-default bg-background-sunken h-2 w-full overflow-hidden rounded-[1px] border">
        <div
          className="bg-series-1 h-full transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <output className="text-text-primary text-right font-mono text-[12px] font-semibold tabular-nums">
        {score}
      </output>
    </div>
  );
}
