import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VerdictBadge } from './verdict-badge';

describe('VerdictBadge', () => {
  it('renders PASS with cobalt accent styling and accessible status label', () => {
    render(<VerdictBadge status="PASS" />);

    const badge = screen.getByRole('status', {
      name: 'Readiness verdict: Pass',
    });
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('PASS');
    expect(badge.className).toContain('text-accent');
    expect(badge.className).toContain('bg-accent-subtle');
  });

  it('renders NOT READY with neutral instrument styling and no danger/red classes', () => {
    render(<VerdictBadge status="NOT_READY" />);

    const badge = screen.getByRole('status', {
      name: 'Readiness verdict: Not ready',
    });
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('NOT READY');
    expect(badge.className).toContain('text-text-primary');
    expect(badge.className).toContain('border-border-default');
    expect(badge.className).not.toContain('danger');
    expect(badge.className).not.toContain('red');
  });
});
