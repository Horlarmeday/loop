import type { ReactNode } from 'react';

/**
 * A banner over a screen that keeps its content — never a replacement screen,
 * and never an echo of raw error text.
 *
 * ! Presentational only: it knows nothing about RoomFailure or about session
 * ! creation. The room and the doorway both fail against the same provider and
 * ! must not look like two different products while doing it.
 *
 * ! --graphite-*, not --color-*: the public tokens are emitted on :root only,
 * ! so a hand-written var(--color-…) ignores a [data-theme] subtree.
 */
export function Banner({
  title,
  detail,
  actions,
}: {
  title: ReactNode;
  detail?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="grid gap-4">
      <div
        role="alert"
        className="flex items-start gap-3 border-y border-[color-mix(in_srgb,var(--graphite-danger)_45%,var(--graphite-border-default))] py-3.5"
      >
        <span
          aria-hidden="true"
          className="border-danger text-danger mt-[3px] grid size-[18px] flex-none place-items-center border font-mono text-[10px] leading-none font-bold"
        >
          !
        </span>
        <div>
          <strong className="text-danger block text-sm">{title}</strong>
          {detail ? (
            <span className="text-text-secondary mt-[3px] block text-sm">
              {detail}
            </span>
          ) : null}
        </div>
      </div>

      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
