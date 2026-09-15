import { PRACTICE_COST } from '@/lib/session/labels';

export type SessionClass = 'normal' | 'practice' | 'partial';

export function SessionMarker({
  sessionClass,
  showCost = false,
  className = '',
}: {
  sessionClass: SessionClass;
  showCost?: boolean;
  className?: string;
}) {
  return (
    <div className={`inline-grid gap-px ${className}`}>
      <span className="text-text-secondary inline-flex items-center gap-2 font-mono text-[10px] leading-4 font-semibold tracking-wide uppercase">
        {sessionClass === 'normal' && (
          <span
            aria-hidden="true"
            className="border-border-strong bg-text-secondary block size-2 border"
          />
        )}
        {sessionClass === 'practice' && (
          <span
            aria-hidden="true"
            className="border-border-strong block size-2 rounded-full border bg-[repeating-linear-gradient(135deg,transparent_0_2px,var(--graphite-unmeasured)_2px_3px)]"
          />
        )}
        {sessionClass === 'partial' && (
          <span
            aria-hidden="true"
            className="border-border-strong block size-2 rounded-[1px] border border-dashed"
          />
        )}
        {sessionClass === 'normal'
          ? 'Normal'
          : sessionClass === 'practice'
            ? 'Practice'
            : 'Partial'}
      </span>
      {sessionClass === 'practice' && showCost ? (
        <small className="text-text-tertiary text-[10px]">
          {PRACTICE_COST}
        </small>
      ) : null}
    </div>
  );
}
