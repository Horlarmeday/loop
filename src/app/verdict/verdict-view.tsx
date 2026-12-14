import Link from 'next/link';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import type { TrendSeriesItem } from '@/lib/dashboard/types';
import type { TopicVerdict } from '@/lib/verdict/types';
import { VerdictCard } from './verdict-card';

export interface VerdictTopicItem {
  verdict: TopicVerdict;
  trend: TrendSeriesItem;
}

export function VerdictView({
  items,
  activeTopicId,
  recordedOutcomeCount,
  error = false,
}: {
  items: VerdictTopicItem[];
  activeTopicId?: string;
  recordedOutcomeCount?: number;
  error?: boolean;
}) {
  const totalCount = items.length;
  const passingCount = items.filter((i) => i.verdict.status === 'PASS').length;
  const notReadyCount = totalCount - passingCount;
  const totalOutcomes =
    recordedOutcomeCount ??
    items.reduce((sum, i) => sum + i.verdict.calibration.sampleSize, 0);
  const allCalibrated =
    totalCount > 0 &&
    items.every((i) => i.verdict.calibration.status === 'calibrated');

  const lede = error
    ? 'Readiness verdict readings are currently unavailable. Retry to load the latest measurements.'
    : 'Each topic is judged against a named senior interview bar with its blocking reason, calibration sample size, and measured score trajectory.';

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
          Readiness verdicts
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
                Readiness
              </span>
              <h1 className="text-text-primary mb-2 text-[clamp(25px,3vw,36px)] leading-[1.15] font-bold tracking-[-0.035em]">
                Senior interview bar verdicts
              </h1>
              <p className="text-text-secondary m-0 max-w-[64ch] text-[15px] leading-normal">
                {lede}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/outcomes"
                className="border-border-default bg-background-raised text-text-primary hover:bg-background-overlay inline-flex min-h-11 items-center justify-center rounded-[var(--radius)] border px-3.5 py-2 text-[13px] font-semibold no-underline transition-colors"
              >
                Record real outcome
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
              className="border-danger/30 bg-danger-subtle text-danger mb-6 flex flex-wrap items-center justify-between gap-4 rounded-[var(--panel-radius)] border p-4"
              role="alert"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid size-[18px] flex-none place-items-center font-mono text-[11px] font-bold"
                >
                  !
                </span>
                <div>
                  <strong className="block text-sm font-semibold">
                    Readiness verdicts are unavailable.
                  </strong>
                  <span className="mt-1 block text-sm">
                    Your saved interviews are unchanged. Retry to load the
                    latest readings.
                  </span>
                </div>
              </div>
              <a
                href="/verdict"
                className="border-danger/50 text-danger hover:bg-danger/10 inline-flex min-h-9 items-center justify-center rounded-[var(--radius)] border px-3.5 py-1.5 text-[13px] font-semibold no-underline transition-colors"
              >
                Retry
              </a>
            </div>
          )}

          {!error && totalCount > 0 && (
            <section
              aria-label="Verdict summary"
              className="border-border-default mb-6 grid grid-cols-2 gap-4 border-y py-3.5 sm:grid-cols-4"
            >
              <div>
                <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                  Topics in scope
                </span>
                <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                  {totalCount}
                </span>
              </div>
              <div>
                <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                  Passing bar
                </span>
                <span className="text-accent mt-1 block font-mono text-base font-semibold tabular-nums">
                  {passingCount}
                </span>
              </div>
              <div>
                <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                  Not ready
                </span>
                <span className="text-text-primary mt-1 block font-mono text-base font-semibold tabular-nums">
                  {notReadyCount}
                </span>
              </div>
              <div>
                <span className="text-text-tertiary block font-mono text-[10px] font-semibold tracking-wider uppercase">
                  Calibration
                </span>
                <span className="text-text-secondary mt-1 block font-mono text-xs font-semibold tabular-nums">
                  {allCalibrated ? 'Calibrated' : 'Uncalibrated'} ·{' '}
                  {totalOutcomes} real outcome{totalOutcomes === 1 ? '' : 's'}
                </span>
                <Link
                  href="/outcomes"
                  className="text-accent hover:text-accent-hover mt-1 inline-block font-mono text-[11px] font-semibold no-underline"
                >
                  Accuracy log →
                </Link>
              </div>
            </section>
          )}

          {!error && totalCount === 0 && (
            <div className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-6 text-sm">
              <p className="text-text-secondary m-0">
                No topics are currently in scope for readiness evaluation.
              </p>
            </div>
          )}

          {!error && totalCount > 0 && (
            <div className="grid gap-6">
              {items.map(({ verdict, trend }) => (
                <VerdictCard
                  key={verdict.topicId}
                  verdict={verdict}
                  trend={trend}
                  highlighted={activeTopicId === verdict.topicId}
                />
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
