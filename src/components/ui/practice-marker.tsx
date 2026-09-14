import { PRACTICE_COST } from '@/lib/session/labels';

/**
 * Persistent, quiet, never a badge and never a warning — the user must not
 * forget mid-session that this one is excluded from the verdict ([[adr-0009]]).
 *
 * ! Shared by the doorway and the room, which each owned a copy and had already
 * ! drifted on the cost wording. The string lives in one place now.
 */
export function PracticeMarker({ showCost = true }: { showCost?: boolean }) {
  return (
    <div className="grid gap-px">
      <span className="text-text-secondary flex items-center gap-2 font-mono text-[10px] leading-4 font-semibold tracking-wide uppercase">
        <span
          aria-hidden="true"
          className="border-border-strong block size-2 rounded-full border bg-[repeating-linear-gradient(135deg,transparent_0_2px,var(--graphite-unmeasured)_2px_3px)]"
        />
        Practice
      </span>
      {showCost ? (
        <small className="text-text-tertiary text-[10px]">
          {PRACTICE_COST}
        </small>
      ) : null}
    </div>
  );
}
