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
  variant = 'danger',
}: {
  title: ReactNode;
  detail?: ReactNode;
  actions?: ReactNode;
  variant?: 'danger' | 'info';
}) {
  const isInfo = variant === 'info';

  return (
    <div className="grid gap-4">
      <div
        role={isInfo ? 'status' : 'alert'}
        className={`flex items-start gap-3 border-y py-3.5 ${
          isInfo
            ? 'border-border-default'
            : 'border-[color-mix(in_srgb,var(--graphite-danger)_45%,var(--graphite-border-default))]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`mt-[3px] grid size-[18px] flex-none place-items-center border font-mono text-[10px] leading-none font-bold ${
            isInfo ? 'border-accent text-accent' : 'border-danger text-danger'
          }`}
        >
          {isInfo ? 'i' : '!'}
        </span>
        <div>
          <strong
            className={`block text-sm ${
              isInfo ? 'text-text-primary' : 'text-danger'
            }`}
          >
            {title}
          </strong>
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
