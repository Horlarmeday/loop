import Link from 'next/link';
import { SessionMarker } from '@/components/ui/session-marker';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import type { HistorySessionItem } from '@/lib/dashboard/types';

export function InterviewHistory({
  sessions,
  error = false,
}: {
  sessions: HistorySessionItem[];
  error?: boolean;
}) {
  const hasSessions = sessions.length > 0;

  const lede = error
    ? 'Interview history is currently unavailable. Displaying previously recorded sessions.'
    : !hasSessions
      ? 'History begins after a session is created. There is nothing to resume or summarise.'
      : 'Normal, practice and partial interviews share one list. Inclusion is stated in both marker geometry and score text.';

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
          Interview history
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
                Interview history
              </span>
              <h1 className="text-text-primary mb-2 text-[clamp(25px,3vw,36px)] leading-[1.15] font-bold tracking-[-0.035em]">
                {hasSessions
                  ? 'Measured and excluded sessions'
                  : 'No interviews recorded'}
              </h1>
              <p className="text-text-secondary m-0 max-w-[64ch] text-[15px] leading-normal">
                {lede}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/feedback"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors after:text-text-tertiary after:content-['→']"
              >
                Evaluator feedback
              </Link>
              <Link
                href="/"
                className="text-text-secondary hover:text-text-primary inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold no-underline transition-colors before:text-text-tertiary before:content-['←']"
              >
                Dashboard
              </Link>
            </div>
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
                  Interview history is unavailable.
                </strong>
                <span className="mt-1 block text-sm">
                  We could not fetch the latest session history.
                </span>
              </div>
            </div>
          )}

          {!hasSessions ? (
            <section
              className="border-border-default grid min-h-[46vh] content-center justify-items-start border-y border-dashed py-12"
              aria-labelledby="history-empty-title"
            >
              <h2
                id="history-empty-title"
                className="text-text-primary mb-2 text-[22px] font-bold"
              >
                The list is empty.
              </h2>
              <p className="text-text-secondary mb-6 max-w-[52ch] text-[15px]">
                Complete or end an interview and its recorded class will appear
                here.
              </p>
              <Link
                href="/start-interview"
                className="bg-accent text-background-sunken hover:bg-accent-hover inline-flex min-h-11 min-w-[156px] items-center justify-center rounded-[var(--radius)] px-4 py-2 text-[13px] font-semibold no-underline transition-colors"
              >
                Start interview
              </Link>
            </section>
          ) : (
            <>
              <div className="border-border-default border-y" role="list">
                {sessions.map((session) => {
                  const href = session.hasReport
                    ? `/interview/${session.id}/report`
                    : `/interview/${session.id}`;

                  return (
                    <Link
                      key={session.id}
                      href={href}
                      role="listitem"
                      className="border-border-subtle hover:bg-background-raised/50 grid min-h-[58px] grid-cols-[minmax(0,1.4fr)_minmax(130px,0.8fr)_100px_86px_24px] items-center gap-4 border-b py-2 text-text-primary no-underline transition-colors last:border-b-0 max-[720px]:grid-cols-[minmax(0,1fr)_auto_20px] max-[720px]:gap-x-3 max-[720px]:gap-y-2 max-[720px]:py-3"
                    >
                      <div className="min-w-0 max-[720px]:col-span-1">
                        <strong className="text-text-primary text-[13px] font-semibold block">
                          {session.topicTitle}
                        </strong>
                        <span className="text-text-tertiary text-[11px] block truncate">
                          {session.questionPrompt}
                        </span>
                      </div>
                      <span className="text-text-tertiary text-[11px] max-[720px]:col-start-1 max-[720px]:row-start-2">
                        {session.dateLabel} · {session.durationMinutes} min
                      </span>
                      <div className="flex items-center gap-2 max-[720px]:col-start-2 max-[720px]:row-start-1 max-[720px]:justify-self-end">
                        <SessionMarker sessionClass={session.sessionClass} />
                        {session.resumable && (
                          <span
                            className="border-accent/40 bg-accent-subtle text-accent hover:bg-accent/20 rounded px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase transition-colors"
                            aria-label="Resume interrupted session"
                          >
                            Resume
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-right tabular-nums max-[720px]:col-start-2 max-[720px]:row-start-2 max-[720px]:justify-self-end ${
                          session.scoreLabel !== 'Excluded'
                            ? 'font-mono text-[12px] font-[650] text-text-primary'
                            : 'text-[12px] font-medium text-text-tertiary'
                        }`}
                      >
                        {session.scoreLabel}
                      </span>
                      <span
                        className="row-arrow text-right text-[18px] text-text-tertiary max-[720px]:col-start-3 max-[720px]:row-span-2"
                        aria-hidden="true"
                      >
                        ›
                      </span>
                    </Link>
                  );
                })}
              </div>
              <p className="text-text-tertiary mt-6 text-[11px]">
                Scores use the evaluator’s four dimensions: correctness, depth,
                tradeoffs and communication. Practice and partial interviews
                remain recorded but do not enter the trend.
              </p>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
