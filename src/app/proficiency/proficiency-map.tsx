import Link from 'next/link';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import type { ProficiencyMapData } from '@/lib/dashboard/types';

export function ProficiencyMap({
  data,
  error = false,
}: {
  data: ProficiencyMapData;
  error?: boolean;
}) {
  const { topics, totalMeasured, totalConcepts } = data;

  const lede = error
    ? 'Proficiency data is currently unavailable. Displaying previously recorded readings.'
    : totalMeasured >= 30
      ? 'Magnitude is comparable within each topic. Remaining unknowns retain the same explicit treatment used on day one.'
      : 'Unmeasured concepts are unknown, not zero. Measured rows remain visible without turning the rest of the map into a failure surface.';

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
          Proficiency map
        </span>
        <ThemeToggle />
      </header>

      {/* Surface */}
      <div className="min-h-[calc(100dvh-57px)]">
        <main
          className="mx-auto w-[min(1080px,calc(100%-48px))] max-w-[1080px] px-0 py-[clamp(40px,7vh,80px)] pb-[72px] outline-none"
          tabIndex={-1}
        >
          <header className="mb-8 flex flex-wrap items-end justify-between gap-6 max-[720px]:grid max-[720px]:gap-3.5">
            <div>
              <span className="text-text-tertiary mb-1.5 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase">
                Proficiency map
              </span>
              <h1 className="text-text-primary mb-2 text-[clamp(25px,3vw,36px)] leading-[1.15] font-bold tracking-[-0.035em]">
                {totalMeasured} of {totalConcepts} concepts measured
              </h1>
              <p className="text-text-secondary m-0 max-w-[64ch] text-[15px] leading-normal">
                {lede}
              </p>
            </div>
            <Link
              href="/"
              className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors before:text-text-tertiary before:content-['←']"
            >
              Dashboard
            </Link>
          </header>

          {error && (
            <div
              className="border-danger/30 bg-danger-subtle text-danger mb-6 flex items-start gap-3 rounded-[var(--panel-radius)] border p-3.5"
              role="alert"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 grid size-[18px] flex-none place-items-center font-mono text-[11px] font-bold"
              >
                !
              </span>
              <div>
                <strong className="block text-sm font-semibold">
                  Proficiency map data is unavailable.
                </strong>
                <span className="mt-1 block text-sm">
                  We could not fetch the latest proficiency state.
                </span>
              </div>
            </div>
          )}

          <div className="grid gap-4">
            {topics.map((topic) => {
              let hasRenderedFirstUnmeasured = false;

              return (
                <section
                  key={topic.topicId}
                  className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border"
                  aria-labelledby={`topic-${topic.topicId}-heading`}
                >
                  <header className="border-border-default flex items-baseline justify-between gap-4 border-b px-4 py-3.5">
                    <h2
                      id={`topic-${topic.topicId}-heading`}
                      className="text-text-primary text-[13px] font-semibold"
                    >
                      {topic.topicTitle}
                    </h2>
                    <span className="text-text-tertiary font-mono text-[10px] tabular-nums">
                      {topic.measuredCount} / {topic.totalCount} measured
                    </span>
                  </header>
                  <ul className="m-0 list-none p-0 px-4">
                    {topic.concepts.map((concept) => {
                      if (concept.assessed && concept.score !== null) {
                        return (
                          <li
                            key={concept.id}
                            className="border-border-subtle grid min-h-[42px] grid-cols-[minmax(180px,1.4fr)_minmax(150px,1fr)_40px] items-center gap-4 border-b last:border-b-0 max-[720px]:grid-cols-[minmax(0,1fr)_36px] max-[720px]:gap-x-3 max-[720px]:gap-y-2 max-[720px]:py-2.5"
                            style={
                              {
                                '--value': `${concept.trackPercent}%`,
                              } as React.CSSProperties
                            }
                          >
                            <span className="text-text-primary text-[13px]">
                              {concept.title}
                            </span>
                            <span
                              className="track max-[720px]:col-span-1"
                              aria-hidden="true"
                            >
                              <i />
                            </span>
                            <output className="text-text-secondary text-right font-mono text-[11px] font-semibold tabular-nums max-[720px]:col-start-2 max-[720px]:row-span-2">
                              {concept.formattedScore}
                            </output>
                          </li>
                        );
                      }

                      const isFirstUnmeasured = !hasRenderedFirstUnmeasured;
                      hasRenderedFirstUnmeasured = true;

                      return (
                        <li
                          key={concept.id}
                          className="border-border-subtle grid min-h-[42px] grid-cols-[minmax(180px,1.4fr)_minmax(150px,1fr)_40px] items-center gap-4 border-b last:border-b-0 max-[720px]:grid-cols-[minmax(0,1fr)_36px] max-[720px]:gap-x-3 max-[720px]:gap-y-2 max-[720px]:py-2.5"
                        >
                          <span className="text-text-primary text-[13px]">
                            {concept.title}
                          </span>
                          {isFirstUnmeasured ? (
                            <span
                              className="unmeasured-track max-[720px]:col-span-1"
                              aria-hidden="true"
                            >
                              <span className="sr-only">Not yet measured</span>
                            </span>
                          ) : (
                            <span className="text-text-tertiary text-[11px] max-[720px]:col-span-1">
                              Not yet measured
                            </span>
                          )}
                          <output
                            aria-label="Not yet measured"
                            className="text-text-tertiary text-right font-mono text-[11px] font-semibold tabular-nums max-[720px]:col-start-2 max-[720px]:row-span-2"
                          >
                            —
                          </output>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </main>
      </div>
    </div>
  );
}
