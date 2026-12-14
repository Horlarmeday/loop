import Link from 'next/link';
import { CalibrationCaveat } from '@/components/ui/calibration-caveat';
import { CriteriaChecklist } from '@/components/ui/criteria-checklist';
import { TrendSparkline } from '@/components/ui/trend-sparkline';
import { VerdictBadge } from '@/components/ui/verdict-badge';
import type { TrendSeriesItem } from '@/lib/dashboard/types';
import type { TopicVerdict } from '@/lib/verdict/types';

const evaluatedDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatEvaluatedDate(date: Date): string {
  const parsed = date instanceof Date ? date : new Date(date);
  return evaluatedDateFormatter.format(parsed);
}

export function VerdictCard({
  verdict,
  trend,
  highlighted = false,
}: {
  verdict: TopicVerdict;
  trend: TrendSeriesItem;
  highlighted?: boolean;
}) {
  const headingId = `verdict-${verdict.topicId}-heading`;
  const calloutCopy =
    verdict.status === 'PASS'
      ? 'All senior bar criteria are currently met.'
      : (verdict.blockingReason ??
        `Overall performance does not meet the senior bar for ${verdict.topicTitle}.`);

  return (
    <article
      id={verdict.topicId}
      aria-labelledby={headingId}
      data-highlighted={highlighted ? 'true' : undefined}
      className={`bg-background-raised scroll-mt-20 rounded-[var(--panel-radius)] border p-5 transition-colors ${
        highlighted
          ? 'border-accent ring-accent ring-1'
          : 'border-border-default'
      }`}
    >
      {/* 1. Card Header */}
      <header className="border-border-subtle flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h2
              id={headingId}
              className="text-text-primary m-0 text-[18px] leading-tight font-semibold tracking-[-0.02em]"
            >
              {verdict.topicTitle}
            </h2>
            <span className="border-border-default bg-background-sunken text-text-tertiary rounded-[var(--radius)] border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase">
              {verdict.namedBar.targetLevel}
            </span>
          </div>
          <p className="text-text-secondary m-0 text-[13px] leading-snug">
            Bar: {verdict.namedBar.title}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1.5 max-[600px]:items-start">
          <VerdictBadge status={verdict.status} />
          <span className="text-text-tertiary font-mono text-[10px] tabular-nums">
            Evaluated {formatEvaluatedDate(verdict.evaluatedAt)}
          </span>
          <Link
            href={`/outcomes?topic=${verdict.topicId}`}
            className="text-accent hover:text-accent-hover font-mono text-[11px] font-semibold no-underline"
          >
            Record real outcome
          </Link>
        </div>
      </header>

      <div className="mt-4 grid gap-4">
        {/* 2. Verdict Callout / Blocking Reason */}
        <p className="text-text-primary m-0 text-[14px] leading-normal font-medium">
          {calloutCopy}
        </p>

        {/* 3. Epistemic Caveat Strip */}
        <CalibrationCaveat calibration={verdict.calibration} />

        {/* 4. Criteria Diagnostic + Dark-Ground Trend Sparkline */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <CriteriaChecklist evidence={verdict.evidence} />
          <TrendSparkline trend={trend} />
        </div>
      </div>
    </article>
  );
}
