import type { ReactNode } from 'react';

export function StatusBanner({
  title,
  detail,
}: {
  title: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <div
      role="status"
      className="border-border-default flex items-start gap-3 border-y py-3.5"
    >
      <span
        aria-hidden="true"
        className="border-accent text-accent mt-0.5 grid size-[18px] flex-none place-items-center border font-mono text-[10px] leading-none font-bold"
      >
        ··
      </span>
      <div>
        <strong className="text-text-primary block text-sm font-semibold">
          {title}
        </strong>
        {detail ? (
          <span className="text-text-secondary mt-1 block text-sm">
            {detail}
          </span>
        ) : null}
      </div>
    </div>
  );
}
