import type { PredictionAccuracySummary } from '@/lib/outcomes/types';

const PLOT_LEFT = 44;
const PLOT_RIGHT = 540;
const PLOT_TOP = 16;
const PLOT_BOTTOM = 116;

function yForPercent(percent: number): number {
  const clamped = Math.max(0, Math.min(100, percent));
  return PLOT_BOTTOM - (clamped / 100) * (PLOT_BOTTOM - PLOT_TOP);
}

export function AccuracyTimelineChart({
  accuracy,
}: {
  accuracy: PredictionAccuracySummary;
}) {
  const { sampleSize, sampleState, hitRatePercent, timeline, matches } =
    accuracy;

  const statusBadge =
    sampleState === 'calibrated'
      ? `Calibrated · n = ${sampleSize}`
      : sampleState === 'small_sample'
        ? `Small sample · n = ${sampleSize}`
        : `n = ${sampleSize}`;

  const chartAriaLabel =
    sampleState === 'empty'
      ? 'No real interview outcomes recorded yet (n = 0).'
      : sampleState === 'single'
        ? `1 real interview outcome recorded (${matches} of 1 matched). Too early for a hit rate.`
        : `Prediction accuracy over ${sampleSize} real interview outcomes: ${hitRatePercent}% (${matches} of ${sampleSize} matched).`;

  const pointsWithCoords = timeline.map((pt, idx) => {
    const x =
      timeline.length <= 1
        ? (PLOT_LEFT + PLOT_RIGHT) / 2
        : PLOT_LEFT + (idx / (timeline.length - 1)) * (PLOT_RIGHT - PLOT_LEFT);
    const effectivePercent =
      pt.cumulativeAccuracyPercent !== null
        ? pt.cumulativeAccuracyPercent
        : pt.matched
          ? 100
          : 0;
    const y = yForPercent(effectivePercent);
    return { ...pt, x, y };
  });

  // Cumulative accuracy line starts at point index 1 (n = 2) so n = 1 is never plotted as a rate
  const cumulativePoints = pointsWithCoords.slice(1);
  const pathD =
    cumulativePoints.length >= 2
      ? cumulativePoints
          .map(
            (pt, i) =>
              `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`,
          )
          .join(' ')
      : null;

  return (
    <section
      aria-labelledby="accuracy-timeline-heading"
      className="border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-5"
    >
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2
            id="accuracy-timeline-heading"
            className="text-text-primary m-0 text-[15px] font-semibold tracking-[-0.01em]"
          >
            Prediction accuracy over time
          </h2>
          <p className="text-text-tertiary m-0 mt-0.5 text-xs">
            Cumulative agreement between Loop’s standing verdict at record time
            and real interview results
          </p>
        </div>
        <span className="text-text-tertiary font-mono text-[11px] font-semibold tabular-nums">
          {statusBadge}
        </span>
      </div>

      {sampleState === 'empty' && (
        <div className="border-border-default text-text-tertiary flex min-h-[120px] items-center justify-center border-y border-dashed px-4 text-center text-xs">
          No real interview outcomes recorded yet (n = 0).
        </div>
      )}

      {sampleState === 'single' && (
        <div className="border-border-default text-text-secondary flex min-h-[120px] items-center justify-center border-y border-dashed px-4 text-center text-xs">
          Accuracy over time appears after 2 recorded outcomes (currently n =
          1). A single outcome is not a hit rate.
        </div>
      )}

      {(sampleState === 'small_sample' || sampleState === 'calibrated') && (
        <>
          <svg
            className="mb-3 block h-[148px] w-full"
            viewBox="0 0 560 140"
            role="img"
            aria-label={chartAriaLabel}
          >
            {[
              { label: '100%', y: PLOT_TOP },
              { label: '50%', y: (PLOT_TOP + PLOT_BOTTOM) / 2 },
              { label: '0%', y: PLOT_BOTTOM },
            ].map((tick) => (
              <g key={tick.label}>
                <line
                  x1={PLOT_LEFT}
                  x2={PLOT_RIGHT}
                  y1={tick.y}
                  y2={tick.y}
                  className="stroke-gridline [stroke-width:1]"
                />
                <text
                  x={PLOT_LEFT - 8}
                  y={tick.y + 3}
                  textAnchor="end"
                  className="fill-axis font-mono text-[10px]"
                >
                  {tick.label}
                </text>
              </g>
            ))}

            {pathD ? (
              <path
                d={pathD}
                className={
                  sampleState === 'small_sample'
                    ? 'stroke-series-1 fill-none [stroke-dasharray:5_4] [stroke-width:1.75] [vector-effect:non-scaling-stroke]'
                    : 'stroke-series-1 fill-none [stroke-width:1.75] [vector-effect:non-scaling-stroke]'
                }
              />
            ) : null}

            {pointsWithCoords.map((pt) => {
              if (pt.errorKind === 'match') {
                return (
                  <circle
                    key={pt.outcomeId}
                    cx={pt.x}
                    cy={pt.y}
                    r={4}
                    className="fill-background-raised stroke-series-1 [stroke-width:1.75]"
                  />
                );
              }
              if (pt.errorKind === 'false_pass') {
                return (
                  <polygon
                    key={pt.outcomeId}
                    points={`${pt.x},${pt.y - 5} ${pt.x + 5},${pt.y} ${pt.x},${pt.y + 5} ${pt.x - 5},${pt.y}`}
                    className="fill-background-raised stroke-danger [stroke-width:1.75]"
                  />
                );
              }
              return (
                <rect
                  key={pt.outcomeId}
                  x={pt.x - 4}
                  y={pt.y - 4}
                  width={8}
                  height={8}
                  className="fill-background-raised stroke-text-secondary [stroke-width:1.75]"
                />
              );
            })}

            <text
              x={PLOT_LEFT}
              y={134}
              className="fill-axis font-mono text-[10px]"
            >
              #1
            </text>
            <text
              x={PLOT_RIGHT}
              y={134}
              textAnchor="end"
              className="fill-axis font-mono text-[10px]"
            >
              #{sampleSize}
            </text>
          </svg>

          <div className="text-text-tertiary flex flex-wrap items-center justify-between gap-3 text-[11px]">
            <span>
              {sampleState === 'calibrated'
                ? `Calibrated across n = ${sampleSize} real outcomes (${matches} matched)`
                : `Small sample across n = ${sampleSize} real outcomes (${matches} matched · dashed until n = ${accuracy.calibrationThreshold})`}
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[10px]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="border-series-1 inline-block size-2 rounded-full border-[1.5px]"
                />
                Matched
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="border-danger inline-block size-2 rotate-45 border-[1.5px]"
                />
                False pass
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="border-text-secondary inline-block size-2 border-[1.5px]"
                />
                False not-ready
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
