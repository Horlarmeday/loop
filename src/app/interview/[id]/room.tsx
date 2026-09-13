'use client';

import type { ReactNode } from 'react';
import type { RoomView } from '@/lib/interview/session-view';

const STYLE_LABELS: Record<string, string> = {
  startup: 'Startup',
  'big tech': 'Big tech',
  tough: 'Tough',
};

const LENGTH_LABELS: Record<string, string> = {
  quick: 'Quick',
  standard: 'Standard',
  deep: 'Deep',
};

const TOPIC_LABELS: Record<string, string> = {
  'system-design': 'System design',
  'frontend-internals': 'Frontend internals',
  'backend-rest-apis': 'Backend & REST APIs',
  nodejs: 'Node.js',
  postgres: 'Postgres',
  behavioral: 'Behavioural',
};

export interface RoomProps {
  view: RoomView;
  header?: ReactNode;
  children?: ReactNode;
  composer?: ReactNode;
}

/**
 * The room shell: a full-viewport grid of header / stage / composer.
 *
 * ! data-theme sits on the room rather than on <html>. The room is dark by
 * ! design (DESIGN.md §3) while the rest of the app still follows the system
 * ! preference, and globals.css scopes light to [data-theme='light'], so a
 * ! room-scoped attribute pins it without forcing the shell.
 */
export function Room({ view, header, children, composer }: RoomProps) {
  return (
    <div
      data-theme="dark"
      data-practice={view.practice ? '' : undefined}
      className="bg-background-base text-text-primary grid min-h-dvh grid-rows-[auto_minmax(0,1fr)_auto]"
    >
      {header ?? <RoomHeaderPlaceholder view={view} />}
      <main className="grid items-center px-6 py-10 sm:px-12 lg:px-16">
        {children}
      </main>
      {composer}
    </div>
  );
}

function RoomHeaderPlaceholder({ view }: { view: RoomView }) {
  return (
    <header className="border-border-subtle flex min-h-16 items-center gap-6 border-b px-5 py-2 sm:px-12 lg:px-16">
      <span className="font-semibold tracking-tight">Loop</span>
      <SessionContext view={view} />
    </header>
  );
}

/**
 * Topic, style and length — the things the user chose, shown quietly as context.
 * Nothing here reports progress or performance (Pass 2 §5).
 */
export function SessionContext({ view }: { view: RoomView }) {
  const parts = [
    TOPIC_LABELS[view.context.topic] ?? view.context.topic,
    STYLE_LABELS[view.context.style] ?? view.context.style,
    LENGTH_LABELS[view.context.length] ?? view.context.length,
  ];

  return (
    <div className="text-text-tertiary hidden flex-wrap gap-2 text-xs sm:flex">
      {parts.map((part, index) => (
        <span key={part}>
          {index > 0 ? (
            <span aria-hidden="true" className="text-border-strong mr-2">
              ·
            </span>
          ) : null}
          {part}
        </span>
      ))}
    </div>
  );
}
