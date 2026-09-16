import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  ListeningIndicator,
  type ListeningIndicatorState,
} from './listening-indicator';

describe('ListeningIndicator Component (Tier-1 Tests)', () => {
  it('renders exactly 9 equalizer bars with aria-hidden="true"', () => {
    const { getByTestId, container } = render(
      <ListeningIndicator state="listening" />,
    );
    const indicator = getByTestId('listening-indicator');

    expect(indicator).toBeInTheDocument();
    expect(indicator).toHaveAttribute('aria-hidden', 'true');
    expect(indicator).toHaveClass('listen', 'listening');

    const bars = container.querySelectorAll('.listen i');
    expect(bars.length).toBe(9);
  });

  const states: ListeningIndicatorState[] = [
    'playing',
    'listening',
    'holding',
    'interrupting',
    'muted',
  ];

  states.forEach((state) => {
    it(`renders state class "${state}" correctly`, () => {
      const { getByTestId } = render(<ListeningIndicator state={state} />);
      const indicator = getByTestId('listening-indicator');
      expect(indicator).toHaveClass('listen', state);
    });
  });

  it('applies custom className alongside state classes', () => {
    const { getByTestId } = render(
      <ListeningIndicator state="holding" className="custom-class" />,
    );
    const indicator = getByTestId('listening-indicator');
    expect(indicator).toHaveClass('listen', 'holding', 'custom-class');
  });
});
