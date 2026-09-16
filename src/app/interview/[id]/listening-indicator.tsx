import type { ReactElement } from 'react';

export type ListeningIndicatorState =
  'playing' | 'listening' | 'holding' | 'interrupting' | 'muted';

export interface ListeningIndicatorProps {
  state: ListeningIndicatorState;
  className?: string;
}

export function ListeningIndicator({
  state,
  className = '',
}: ListeningIndicatorProps): ReactElement {
  const classes = ['listen', state, className].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      aria-hidden="true"
      data-testid="listening-indicator"
    >
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
