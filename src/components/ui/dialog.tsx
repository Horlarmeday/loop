'use client';

import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export interface DialogProps {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  actions: ReactNode;
  onDismiss: () => void;
}

export function Dialog({
  open,
  title,
  description,
  actions,
  onDismiss,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  // ! onDismiss is read through a ref so it is not an effect dependency. Callers
  // ! pass inline arrows, so depending on it re-ran the whole effect on every
  // ! parent render: cleanup refocused the opener, setup then re-captured
  // ! document.activeElement and yanked focus back, discarding the user's tab
  // ! position. The room re-renders constantly underneath an open dialog.
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  // ! Focus is restored to whatever opened the dialog, not to document.body.
  // ! Losing the end control after dismissing strands a keyboard user, and the
  // ! end control must stay reachable at every moment ([[adr-0005]]).
  useEffect(() => {
    if (!open) return;

    const opener = document.activeElement as HTMLElement | null;
    openerRef.current = opener;
    const panel = panelRef.current;

    // ! Query for the fallback only if the marked control is absent. Chaining
    // ! these with ?? runs both: focus() returns undefined, so the left side is
    // ! always nullish and the fallback steals focus from [data-autofocus].
    const initial =
      panel?.querySelector<HTMLElement>('[data-autofocus]') ??
      panel?.querySelector<HTMLElement>(FOCUSABLE);
    initial?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismissRef.current();
        return;
      }

      if (event.key !== 'Tab' || !panel) return;

      const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      opener?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    // ! --graphite-*, not --color-*: the public tokens are emitted on :root
    // ! only, so a hand-written var(--color-…) ignores a [data-theme] subtree.
    <div className="fixed inset-0 grid min-h-dvh place-items-center bg-[color-mix(in_srgb,var(--graphite-bg-sunken)_76%,transparent)] p-6">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className="border-border-strong bg-background-overlay shadow-overlay w-full max-w-[440px] rounded-[10px] border p-6"
      >
        <h1 id={titleId} className="text-xl leading-snug font-semibold">
          {title}
        </h1>
        {description ? (
          <p id={descriptionId} className="text-text-secondary mt-2">
            {description}
          </p>
        ) : null}
        <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row">
          {actions}
        </div>
      </div>
    </div>
  );
}
