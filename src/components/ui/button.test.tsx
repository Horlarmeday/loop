import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, Shortcut } from './button';

describe('Button', () => {
  it('defaults to type="button" so it never submits a form by accident', () => {
    render(<Button>End</Button>);
    expect(screen.getByRole('button', { name: 'End' })).toHaveAttribute(
      'type',
      'button',
    );
  });

  it('submits when explicitly asked to', () => {
    render(<Button type="submit">Submit</Button>);
    expect(screen.getByRole('button', { name: 'Submit' })).toHaveAttribute(
      'type',
      'submit',
    );
  });

  it('renders every variant the foundation defines', () => {
    const variants = ['primary', 'secondary', 'ghost', 'danger'] as const;
    for (const variant of variants) {
      const { unmount } = render(<Button variant={variant}>{variant}</Button>);
      expect(screen.getByRole('button', { name: variant })).toBeInTheDocument();
      unmount();
    }
  });

  it('does not fire while disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Retry later
      </Button>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Retry later' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Retry later' })).toBeDisabled();
  });

  it('is reachable and activatable by keyboard alone', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>End</Button>);

    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'End' })).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders a keyboard hint as a kbd element', () => {
    render(
      <Button>
        Submit <Shortcut>⌘ ↵</Shortcut>
      </Button>,
    );
    expect(screen.getByText('⌘ ↵').tagName).toBe('KBD');
  });
});
