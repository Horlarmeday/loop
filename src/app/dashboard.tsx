import Link from 'next/link';
import { StatusBanner } from '@/components/ui/status-banner';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { TrendSparkline } from '@/components/ui/trend-sparkline';
import type { DashboardData } from '@/lib/dashboard/types';

export function Dashboard({
  data,
  error = false,
}: {
  data: DashboardData;
  error?: boolean;
}) {
  const {
    topicReadiness,
    recommendation,
    trends,
    reviewQueue,
    isReportPending,
  } = data;
  const { measured, unmeasured, measuredCount, unmeasuredCount } =
    topicReadiness;

  // Derive lede copy
  let lede =
    'Current evidence points to one concept. The recommendation changes when the evidence changes.';
  if (error) {
    lede =
      'Previously available readings remain identifiable as stale while the current request is retried.';
  } else if (isReportPending) {
    lede =
      'The completed interview is recorded. Its measurements do not appear until evaluation finishes.';
  } else if (measuredCount === 0) {
    lede =
      'Loop has no interview evidence yet. Establish a baseline before it recommends a specific gap.';
  } else if (recommendation.kind === 'regression') {
    lede =
      'Direction is reported without alarm or reward. Both movements use the same visual weight.';
  } else if (unmeasuredCount > 0) {
    lede = `${measuredCount} topic${measuredCount === 1 ? ' has' : 's have'} usable evidence. The remaining readings stay explicitly unmeasured.`;
  }

  const hasMixedBands = measuredCount > 0 && unmeasuredCount > 0;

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
          What to do now
        </span>
        <ThemeToggle />
      </header>

      {/* Surface */}
      <div className="min-h-[calc(100dvh-57px)]">
        <main
          className="mx-auto w-[min(1080px,calc(100%-48px))] max-w-[1080px] px-0 py-[clamp(40px,7vh,80px)] pb-[72px] outline-none"
          tabIndex={-1}
        >
          <header className="mb-8 flex items-end justify-between gap-6">
            <div>
              <span className="text-text-tertiary mb-1.5 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                Today
              </span>
              <h1 className="text-text-primary mb-2 text-[clamp(25px,3vw,36px)] leading-[1.15] font-bold tracking-[-0.035em]">
                What to do now
              </h1>
              <p className="text-text-secondary m-0 max-w-[64ch] text-[15px] leading-normal">
                {lede}
              </p>
            </div>
          </header>

          <div className="grid gap-6">
            {/* Status Banner */}
            {isReportPending && (
              <StatusBanner
                title="Your report is being prepared."
                detail="The current topic readings and trends remain unchanged until the report is available."
              />
            )}

            {/* Error Banner */}
            {error && (
              <div
                role="alert"
                className="border-danger/45 flex items-start gap-3 border-y py-3.5"
              >
                <span
                  aria-hidden="true"
                  className="border-danger text-danger mt-[3px] grid size-[18px] flex-none place-items-center border font-mono text-[10px] font-bold"
                >
                  !
                </span>
                <div>
                  <strong className="text-danger block text-sm">
                    Dashboard data is unavailable.
                  </strong>
                  <span className="text-text-secondary mt-[3px] block text-sm">
                    Your saved interviews are unchanged. Retry to load the
                    latest readings.
                  </span>
                </div>
              </div>
            )}

            {/* Topic Readings */}
            <section
              className={`border-border-default border-y ${error ? 'opacity-60' : ''}`}
              aria-labelledby="topic-readiness-heading"
            >
              <div className="text-text-tertiary flex justify-between gap-4 py-2.5 font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                <span id="topic-readiness-heading">
                  {error
                    ? 'Last available topic readings'
                    : isReportPending
                      ? 'Current topic readings'
                      : 'Topic readings'}
                </span>
                <span>
                  {error
                    ? 'Not current'
                    : isReportPending
                      ? 'Before pending report'
                      : `${measuredCount} measured${unmeasuredCount > 0 ? ` · ${unmeasuredCount} unmeasured` : ''}`}
                </span>
              </div>

              <div
                className={`border-border-subtle grid gap-5 border-t py-4.5 ${
                  hasMixedBands ? 'grid-cols-1 md:grid-cols-2' : ''
                }`}
              >
                {measuredCount > 0 && (
                  <section
                    className="min-w-0"
                    aria-labelledby="measured-band-head"
                  >
                    <div className="text-text-tertiary mb-2 flex items-center justify-between gap-3 font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                      <span id="measured-band-head">Measured</span>
                      <span className="tabular-nums">
                        {measuredCount} topic{measuredCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <ul className="border-border-subtle m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-x-5 gap-y-0 border-t p-0">
                      {measured.map((t) => (
                        <li
                          key={t.topicId}
                          className="border-border-subtle border-b"
                        >
                          <Link
                            href={`/verdict?topic=${t.topicId}#${t.topicId}`}
                            className="hover:bg-background-raised/60 grid min-h-[46px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 no-underline transition-colors"
                          >
                            <span className="text-text-primary text-[13px] font-[560] leading-[1.35]">
                              {t.title}
                            </span>
                            <span className="text-text-secondary text-right font-mono text-xs font-semibold tabular-nums">
                              {t.formattedScore}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {unmeasuredCount > 0 && (
                  <section
                    className="min-w-0"
                    aria-labelledby="unmeasured-band-head"
                  >
                    <div className="text-text-tertiary mb-2 flex items-center justify-between gap-3 font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                      <span id="unmeasured-band-head">Not yet measured</span>
                      <span className="tabular-nums">
                        {unmeasuredCount} topic
                        {unmeasuredCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <ul className="border-border-subtle m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-x-5 gap-y-0 border-t p-0">
                      {unmeasured.map((t) => (
                        <li
                          key={t.topicId}
                          className="border-border-subtle border-b"
                        >
                          <Link
                            href={`/verdict?topic=${t.topicId}#${t.topicId}`}
                            className="text-text-secondary hover:bg-background-raised/60 grid min-h-[46px] grid-cols-[10px_minmax(0,1fr)] items-center gap-3 py-2 no-underline transition-colors"
                          >
                            <span className="unknown-mark" aria-hidden="true" />
                            <span className="text-text-secondary text-[13px] font-[560] leading-[1.35]">
                              {t.title}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </section>

            {/* Recommendation Card */}
            <section
              className="border-border-default grid grid-cols-1 items-end gap-8 border-y py-7.5 md:grid-cols-[minmax(0,1fr)_auto]"
              aria-labelledby="recommendation-title"
            >
              <div>
                <span className="text-text-tertiary mb-1.5 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                  {recommendation.eyebrow}
                </span>
                <h2
                  id="recommendation-title"
                  className="text-text-primary mb-1.5 max-w-[28ch] text-[clamp(22px,3vw,30px)] leading-[1.18] font-bold tracking-[-0.03em]"
                >
                  {recommendation.title}
                </h2>
                <p className="text-text-secondary m-0 max-w-[60ch] text-[15px] leading-normal">
                  {recommendation.description}
                </p>
              </div>

              {error ? (
                // eslint-disable-next-line @next/next/no-html-link-for-pages
                <a
                  href="/"
                  className="bg-accent text-background-sunken hover:bg-accent-hover inline-flex min-h-11 min-w-[156px] items-center justify-center rounded-[var(--radius)] px-4 py-2 text-[13px] font-semibold no-underline transition-colors"
                >
                  Retry
                </a>
              ) : (
                <Link
                  href={recommendation.ctaHref}
                  className="bg-accent text-background-sunken hover:bg-accent-hover inline-flex min-h-11 min-w-[156px] items-center justify-center rounded-[var(--radius)] px-4 py-2 text-[13px] font-semibold no-underline transition-colors"
                >
                  {recommendation.ctaLabel}
                </Link>
              )}
            </section>

            {/* Evidence Grid */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {trends.map((t) => (
                <TrendSparkline key={t.topicId} trend={t} />
              ))}

              <section className="border-border-default bg-background-raised min-h-[152px] rounded-[var(--panel-radius)] border p-4">
                <div className="mb-3.5 flex items-baseline justify-between gap-3">
                  <strong className="text-text-primary text-[13px] font-semibold">
                    Review queue
                  </strong>
                  <span className="text-text-tertiary font-mono text-[10px]">
                    Due now
                  </span>
                </div>
                <output className="text-text-primary my-4 block font-mono text-[30px] leading-none font-[650] tabular-nums">
                  {reviewQueue.count}
                </output>
                <span className="text-text-secondary block text-[13px]">
                  {reviewQueue.summaryCopy}
                </span>
                {reviewQueue.count > 0 && (
                  <p className="text-text-tertiary mt-3 text-[11px]">
                    {reviewQueue.dimensionNote}
                  </p>
                )}
              </section>
            </div>

            {/* Secondary Routes */}
            <nav
              className="flex flex-wrap justify-between gap-x-6 gap-y-2 pt-1"
              aria-label="Dashboard detail"
            >
              <Link
                href="/verdict"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors after:text-text-tertiary after:content-['→']"
              >
                View readiness verdicts
              </Link>
              <Link
                href="/outcomes"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors after:text-text-tertiary after:content-['→']"
              >
                Real interview outcomes
              </Link>
              <Link
                href="/feedback"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors after:text-text-tertiary after:content-['→']"
              >
                Evaluator feedback
              </Link>
              <Link
                href="/proficiency"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors after:text-text-tertiary after:content-['→']"
              >
                View proficiency map
              </Link>
              <Link
                href="/history"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors after:text-text-tertiary after:content-['→']"
              >
                View interview history
              </Link>
            </nav>
          </div>
        </main>
      </div>
    </div>
  );
}
