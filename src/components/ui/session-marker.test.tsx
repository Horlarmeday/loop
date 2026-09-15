import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SessionMarker } from './session-marker';

describe('SessionMarker', () => {
  it('renders Normal session marker', () => {
    render(<SessionMarker sessionClass="normal" />);
    expect(screen.getByText('Normal')).toBeInTheDocument();
  });

  it('renders Practice session marker with optional cost', () => {
    const { rerender } = render(<SessionMarker sessionClass="practice" />);
    expect(screen.getByText('Practice')).toBeInTheDocument();
    expect(screen.queryByText(/Readiness Verdict/)).not.toBeInTheDocument();

    rerender(<SessionMarker sessionClass="practice" showCost />);
    expect(
      screen.getByText(/Excluded from the Readiness Verdict/),
    ).toBeInTheDocument();
  });

  it('renders Partial session marker', () => {
    render(<SessionMarker sessionClass="partial" />);
    expect(screen.getByText('Partial')).toBeInTheDocument();
  });
});
