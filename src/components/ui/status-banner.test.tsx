import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBanner } from './status-banner';

describe('StatusBanner', () => {
  it('renders title and detail with role="status"', () => {
    render(
      <StatusBanner
        title="Your report is being prepared."
        detail="The current topic readings remain unchanged."
      />,
    );

    const banner = screen.getByRole('status');
    expect(banner).toBeInTheDocument();
    expect(
      screen.getByText('Your report is being prepared.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The current topic readings remain unchanged.'),
    ).toBeInTheDocument();
  });
});
