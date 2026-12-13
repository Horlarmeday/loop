import { VERDICT_THRESHOLDS, type TopicVerdict } from '@/lib/verdict/types';

export function CalibrationCaveat({
  calibration,
  className = '',
}: {
  calibration: TopicVerdict['calibration'];
  className?: string;
}) {
  const { status, sampleSize, accuracyPercent } = calibration;
  const isCalibrated = status === 'calibrated';
  const outcomeNoun = `REAL OUTCOME${sampleSize === 1 ? '' : 'S'}`;

  const headline = isCalibrated
    ? `CALIBRATED · BASED ON ${sampleSize} ${outcomeNoun}${
        accuracyPercent !== null ? ` · ${accuracyPercent}% HIT RATE` : ''
      }`
    : `UNCALIBRATED · BASED ON ${sampleSize} ${outcomeNoun}`;

  let body: string;
  if (isCalibrated) {
    body =
      'Verdict accuracy is tracked against recorded real interview outcomes for this bar.';
  } else if (sampleSize === 0) {
    body =
      'No real interview outcomes have been recorded against this bar yet. Verdicts are biased toward Not Ready until real outcomes accumulate: a false pass costs an interview, while a false not-ready costs extra preparation.';
  } else {
    body = `${sampleSize} of ${VERDICT_THRESHOLDS.CALIBRATION_MIN_OUTCOMES} real interview outcomes recorded for calibration. Verdicts remain biased toward Not Ready while the sample is small.`;
  }

  return (
    <div
      role="note"
      aria-label="Calibration status"
      className={`border-border-strong bg-background-sunken rounded-[var(--radius)] border border-l-2 px-3.5 py-3 ${
        isCalibrated ? 'border-l-accent' : 'border-l-border-strong'
      } ${className}`.trim()}
    >
      <div className="mb-1 flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider uppercase">
        <span
          aria-hidden="true"
          className={isCalibrated ? 'text-accent' : 'text-text-primary'}
        >
          {isCalibrated ? '[✓]' : '[!]'}
        </span>
        <span className="text-text-primary">{headline}</span>
      </div>
      <p className="text-text-secondary m-0 text-[13px] leading-snug">{body}</p>
    </div>
  );
}
