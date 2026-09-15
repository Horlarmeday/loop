import type { TrendSeriesItem } from '@/lib/dashboard/types';

export function TrendSparkline({ trend }: { trend: TrendSeriesItem }) {
  const exclusions: string[] = [];
  if (trend.practiceCount > 0) {
    exclusions.push(`${trend.practiceCount} practice`);
  }
  if (trend.partialCount > 0) {
    exclusions.push(`${trend.partialCount} partial`);
  }

  let exclusionsCopy = '';
  if (trend.sessionCount === 0 && exclusions.length === 0) {
    exclusionsCopy = ' · practice and partial sessions are not counted';
  } else if (exclusions.length > 0) {
    exclusionsCopy = ` · ${exclusions.join(', ')}, not counted`;
  }

  const lastPoint = trend.points[trend.points.length - 1];

  return (
    <section className="border-border-default bg-background-raised min-h-[152px] rounded-[var(--panel-radius)] border p-4">
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <strong className="text-text-primary text-[13px] font-semibold">
          {trend.topicTitle}{' '}
          {trend.state === 'empty' &&
          trend.sessionCount === 0 &&
          trend.topicId === 'overall'
            ? ''
            : 'trend'}
        </strong>
        <span className="text-text-tertiary font-mono text-[10px]">
          {trend.state === 'empty'
            ? 'Overall score'
            : `${trend.sessionCount} session${trend.sessionCount === 1 ? '' : 's'}`}
        </span>
      </div>

      {trend.state === 'empty' && (
        <div className="border-border-default text-text-tertiary flex min-h-[72px] items-center justify-center border-y border-dashed text-xs">
          Trend appears after two measured sessions
        </div>
      )}

      {trend.state === 'single' && (
        <div
          className="border-gridline relative flex min-h-[72px] items-center justify-center border-y"
          role="img"
          aria-label={trend.ariaLabel}
        >
          <div
            aria-hidden="true"
            className="border-series-1 bg-background-raised size-1.5 rounded-full border-[1.5px]"
          />
        </div>
      )}

      {trend.state === 'series' && lastPoint && (
        <>
          <svg
            className="mb-2 block h-[72px] w-full"
            viewBox="0 0 320 72"
            role="img"
            aria-label={trend.ariaLabel}
          >
            <path
              d="M1 60.5H319"
              className="stroke-gridline [stroke-width:1] [vector-effect:non-scaling-stroke]"
            />
            <path
              d={trend.svgPath}
              className={
                trend.isRegression
                  ? 'stroke-series-4 fill-none [stroke-dasharray:5_4] [stroke-width:1.5] [vector-effect:non-scaling-stroke]'
                  : 'stroke-series-1 fill-none [stroke-width:1.5] [vector-effect:non-scaling-stroke]'
              }
            />
            {trend.isRegression ? (
              <path
                d={`M${lastPoint.x - 4} ${lastPoint.y - 4}h8v8h-8z`}
                className="fill-background-raised stroke-series-4 [stroke-width:1.5] [vector-effect:non-scaling-stroke]"
              />
            ) : (
              <circle
                cx={lastPoint.x}
                cy={lastPoint.y}
                r={3}
                className="fill-background-raised stroke-series-1 [stroke-width:1.5] [vector-effect:non-scaling-stroke]"
              />
            )}
          </svg>
          <div className="text-text-secondary flex flex-wrap justify-between gap-x-4 gap-y-1.5 text-xs">
            <span
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                trend.direction === 'down' || trend.isRegression
                  ? "text-text-secondary before:text-negative-delta before:content-['↓_']"
                  : trend.direction === 'up'
                    ? "text-text-secondary before:text-series-1 before:content-['↑_']"
                    : 'text-text-secondary'
              }`}
            >
              {trend.delta?.toFixed(1)}
            </span>
            <span>{trend.deltaLabel}</span>
          </div>
        </>
      )}

      <p className="text-text-tertiary mt-2 text-[11px]">
        {trend.sessionCount} measured session
        {trend.sessionCount === 1 ? '' : 's'}
        {exclusionsCopy}
      </p>
    </section>
  );
}
