import type { VerdictStatus } from '@/lib/verdict/types';

export function VerdictBadge({
  status,
  className = '',
}: {
  status: VerdictStatus;
  className?: string;
}) {
  const isPass = status === 'PASS';
  const label = isPass ? 'PASS' : 'NOT READY';
  const ariaLabel = isPass
    ? 'Readiness verdict: Pass'
    : 'Readiness verdict: Not ready';

  return (
    <span
      role="status"
      aria-label={ariaLabel}
      className={`inline-flex items-center rounded-[var(--radius)] border px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider uppercase ${
        isPass
          ? 'border-accent/50 bg-accent-subtle text-accent'
          : 'border-border-default bg-background-sunken text-text-primary'
      } ${className}`.trim()}
    >
      {label}
    </span>
  );
}
