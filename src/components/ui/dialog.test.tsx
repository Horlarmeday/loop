import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button';
import { Dialog } from './dialog';

function EndSession({ onEnd = () => {} }: { onEnd?: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>End</Button>
      <Dialog
        open={open}
        onDismiss={() => setOpen(false)}
        title="End this session?"
        description="This interview will be evaluated as partial and excluded from the readiness verdict."
        actions={
          <>
            <Button
              variant="secondary"
              data-autofocus
              onClick={() => setOpen(false)}
            >
              Keep working
            </Button>
            <Button variant="danger" onClick={onEnd}>
              End session
            </Button>
          </>
        }
      />
    </>
  );
}

describe('Dialog', () => {
  it('renders nothing while closed', () => {
    render(<EndSession />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is a modal dialog labelled by its title and described by its copy', async () => {
    render(<EndSession />);
    await userEvent.click(screen.getByRole('button', { name: 'End' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('End this session?');
    expect(dialog).toHaveAccessibleDescription(
      'This interview will be evaluated as partial and excluded from the readiness verdict.',
    );
  });

  it('moves focus to the marked control on open', async () => {
    render(<EndSession />);
    await userEvent.click(screen.getByRole('button', { name: 'End' }));

    expect(screen.getByRole('button', { name: 'Keep working' })).toHaveFocus();
  });

  it('honours [data-autofocus] even when it is not the first focusable control', async () => {
    function LaterAutofocus() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>End</Button>
          <Dialog
            open={open}
            onDismiss={() => setOpen(false)}
            title="End this session?"
            actions={
              <>
                <Button variant="danger">End session</Button>
                <Button variant="secondary" data-autofocus>
                  Keep working
                </Button>
              </>
            }
          />
        </>
      );
    }

    render(<LaterAutofocus />);
    await userEvent.click(screen.getByRole('button', { name: 'End' }));

    // Guards a real defect: chaining the marked lookup and the fallback with ??
    // runs both, because focus() returns undefined, so the first focusable
    // control silently stole focus whenever it was not the marked one.
    expect(screen.getByRole('button', { name: 'Keep working' })).toHaveFocus();
  });

  it('closes on Escape', async () => {
    render(<EndSession />);
    await userEvent.click(screen.getByRole('button', { name: 'End' }));

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('restores focus to the control that opened it', async () => {
    render(<EndSession />);
    const opener = screen.getByRole('button', { name: 'End' });

    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');

    // Losing the end control after dismissing would strand a keyboard user in
    // a room whose exit must stay reachable at every moment.
    expect(opener).toHaveFocus();
  });

  it('traps Tab inside the dialog, wrapping in both directions', async () => {
    render(<EndSession />);
    await userEvent.click(screen.getByRole('button', { name: 'End' }));

    const keep = screen.getByRole('button', { name: 'Keep working' });
    const end = screen.getByRole('button', { name: 'End session' });

    expect(keep).toHaveFocus();
    await userEvent.tab();
    expect(end).toHaveFocus();

    await userEvent.tab();
    expect(keep).toHaveFocus();

    await userEvent.tab({ shift: true });
    expect(end).toHaveFocus();
  });

  it('holds focus when the parent re-renders underneath an open dialog', async () => {
    function Rerendering() {
      const [open, setOpen] = useState(false);
      const [tick, setTick] = useState(0);

      return (
        <>
          <Button onClick={() => setOpen(true)}>End</Button>
          <Button onClick={() => setTick((t) => t + 1)}>Tick {tick}</Button>
          <Dialog
            open={open}
            // Inline arrow: a fresh identity on every render, which is what
            // callers actually pass.
            onDismiss={() => setOpen(false)}
            title="End this session?"
            actions={
              <>
                <Button variant="secondary" data-autofocus>
                  Keep working
                </Button>
                <Button variant="danger">End session</Button>
              </>
            }
          />
        </>
      );
    }

    render(<Rerendering />);
    await userEvent.click(screen.getByRole('button', { name: 'End' }));

    const end = screen.getByRole('button', { name: 'End session' });
    await userEvent.tab();
    expect(end).toHaveFocus();

    // The room re-renders constantly underneath the end dialog (draft, phase,
    // transcript). Re-running the focus effect would discard the tab position
    // and could leave the restore target pointing inside the panel.
    act(() => {
      screen.getByRole('button', { name: /^Tick/ }).click();
    });

    expect(end).toHaveFocus();
  });

  it('still restores focus to the opener after a parent re-render', async () => {
    function Rerendering() {
      const [open, setOpen] = useState(false);
      const [tick, setTick] = useState(0);

      return (
        <>
          <Button onClick={() => setOpen(true)}>End</Button>
          <Button onClick={() => setTick((t) => t + 1)}>Tick {tick}</Button>
          <Dialog
            open={open}
            onDismiss={() => setOpen(false)}
            title="End this session?"
            actions={<Button data-autofocus>Keep working</Button>}
          />
        </>
      );
    }

    render(<Rerendering />);
    const opener = screen.getByRole('button', { name: 'End' });
    await userEvent.click(opener);

    act(() => {
      screen.getByRole('button', { name: /^Tick/ }).click();
    });
    await userEvent.keyboard('{Escape}');

    expect(opener).toHaveFocus();
  });

  it('runs its action without dismissing on its own', async () => {
    const onEnd = vi.fn();
    render(<EndSession onEnd={onEnd} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
