import { VERDICT_THRESHOLDS, type VerdictEvidence } from '@/lib/verdict/types';

type CriterionStatus = 'met' | 'unmet' | 'unmeasured';

interface CriterionRow {
  id: string;
  label: string;
  target: string;
  value: string;
  status: CriterionStatus;
}

function buildCriteriaRows(evidence: VerdictEvidence): CriterionRow[] {
  const {
    assessedCount,
    totalCount,
    coveragePercent,
    topicScore,
    measuredSessionCount,
    averageSessionScore,
    failingConcepts,
    lowestDimension,
    recentScoreDelta,
    isRegression,
  } = evidence;

  const coverageStatus: CriterionStatus =
    assessedCount === 0
      ? 'unmeasured'
      : coveragePercent >= VERDICT_THRESHOLDS.MIN_COVERAGE_PERCENT
        ? 'met'
        : 'unmet';

  const floorStatus: CriterionStatus =
    assessedCount === 0
      ? 'unmeasured'
      : failingConcepts.length === 0
        ? 'met'
        : 'unmet';

  const floorValue =
    assessedCount === 0
      ? 'Not yet measured'
      : failingConcepts.length === 0
        ? `0 below ${VERDICT_THRESHOLDS.MIN_CONCEPT_SCORE_FLOOR.toFixed(1)}`
        : `${failingConcepts.length} below ${VERDICT_THRESHOLDS.MIN_CONCEPT_SCORE_FLOOR.toFixed(1)}`;

  const proficiencyStatus: CriterionStatus =
    topicScore === null
      ? 'unmeasured'
      : topicScore >= VERDICT_THRESHOLDS.MIN_TOPIC_PROFICIENCY
        ? 'met'
        : 'unmet';

  const proficiencyValue =
    topicScore === null ? 'Not yet measured' : `${topicScore.toFixed(1)} / 100`;

  const hasLowDimension =
    lowestDimension !== null &&
    lowestDimension.averageScore < VERDICT_THRESHOLDS.MIN_SESSION_AVG_SCORE;

  const sessionsMet =
    measuredSessionCount >= VERDICT_THRESHOLDS.MIN_MEASURED_SESSIONS &&
    averageSessionScore !== null &&
    averageSessionScore >= VERDICT_THRESHOLDS.MIN_SESSION_AVG_SCORE &&
    !hasLowDimension;

  const sessionsStatus: CriterionStatus =
    measuredSessionCount === 0 ? 'unmeasured' : sessionsMet ? 'met' : 'unmet';

  let sessionsValue = 'Not yet measured';
  if (measuredSessionCount > 0) {
    const base = `${measuredSessionCount} session${
      measuredSessionCount === 1 ? '' : 's'
    } · avg ${averageSessionScore !== null ? averageSessionScore.toFixed(1) : '—'} / 10`;
    sessionsValue = hasLowDimension
      ? `${base} (${lowestDimension.name} ${lowestDimension.averageScore.toFixed(1)})`
      : base;
  }

  const regressionStatus: CriterionStatus =
    recentScoreDelta === null ? 'unmeasured' : isRegression ? 'unmet' : 'met';

  const regressionValue =
    recentScoreDelta === null
      ? 'Not yet measured'
      : `${recentScoreDelta >= 0 ? '+' : ''}${recentScoreDelta.toFixed(1)}`;

  return [
    {
      id: 'coverage',
      label: 'Topic coverage',
      target: `≥ ${VERDICT_THRESHOLDS.MIN_COVERAGE_PERCENT}%`,
      value: `${coveragePercent}% (${assessedCount}/${totalCount})`,
      status: coverageStatus,
    },
    {
      id: 'concept-floor',
      label: 'Concept floor',
      target: `≥ ${VERDICT_THRESHOLDS.MIN_CONCEPT_SCORE_FLOOR.toFixed(1)}`,
      value: floorValue,
      status: floorStatus,
    },
    {
      id: 'topic-proficiency',
      label: 'Topic proficiency',
      target: `≥ ${VERDICT_THRESHOLDS.MIN_TOPIC_PROFICIENCY.toFixed(1)}`,
      value: proficiencyValue,
      status: proficiencyStatus,
    },
    {
      id: 'measured-sessions',
      label: 'Measured sessions',
      target: `≥ ${VERDICT_THRESHOLDS.MIN_MEASURED_SESSIONS} · avg ≥ ${VERDICT_THRESHOLDS.MIN_SESSION_AVG_SCORE.toFixed(1)}`,
      value: sessionsValue,
      status: sessionsStatus,
    },
    {
      id: 'regression',
      label: 'No active regression',
      target: `Δ ≥ ${VERDICT_THRESHOLDS.MAX_REGRESSION_DELTA.toFixed(1)}`,
      value: regressionValue,
      status: regressionStatus,
    },
  ];
}

function StatusIndicator({ status }: { status: CriterionStatus }) {
  if (status === 'unmeasured') {
    return <span aria-label="Unmeasured" className="unknown-mark shrink-0" />;
  }

  if (status === 'met') {
    return (
      <span
        aria-label="Met"
        className="text-accent font-mono text-[11px] font-semibold"
      >
        PASS
      </span>
    );
  }

  return (
    <span
      aria-label="Unmet"
      className="text-text-secondary font-mono text-[11px] font-semibold"
    >
      HOLD
    </span>
  );
}

export function CriteriaChecklist({
  evidence,
  className = '',
}: {
  evidence: VerdictEvidence;
  className?: string;
}) {
  const rows = buildCriteriaRows(evidence);

  return (
    <section
      aria-label="Senior bar criteria"
      className={`border-border-default bg-background-raised rounded-[var(--panel-radius)] border p-4 ${className}`.trim()}
    >
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h3 className="text-text-primary m-0 text-[13px] font-semibold">
          Senior bar criteria
        </h3>
        <span className="text-text-tertiary font-mono text-[10px] tracking-wider uppercase">
          Target / Reading
        </span>
      </div>
      <ul className="border-border-subtle m-0 list-none border-t p-0">
        {rows.map((row) => (
          <li
            key={row.id}
            className="border-border-subtle grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b py-2 last:border-b-0"
          >
            <div className="min-w-0">
              <span className="text-text-primary block text-[13px] font-medium">
                {row.label}
              </span>
              <span className="text-text-tertiary block font-mono text-[11px] tabular-nums">
                Req {row.target} · {row.value}
              </span>
            </div>
            <StatusIndicator status={row.status} />
          </li>
        ))}
      </ul>
    </section>
  );
}
