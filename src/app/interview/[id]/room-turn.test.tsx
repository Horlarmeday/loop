import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SessionOver, TurnFailed } from './live-room';
import { Room } from './room';
import { toFailure } from './use-room';
import type { RoomView } from '@/lib/interview/session-view';

const view: RoomView = {
  sessionId: 'session-1',
  status: 'ACTIVE',
  practice: false,
  context: { topic: 'system-design', style: 'startup', length: 'quick' },
  prompt: {
    id: 'm1',
    content: 'Design cache invalidation across distributed caches.',
    isFollowUp: false,
  },
  transcript: [
    {
      id: 'm1',
      role: 'INTERVIEWER',
      content: 'Design cache invalidation across distributed caches.',
    },
  ],
};

async function answer(text: string) {
  await userEvent.type(screen.getByLabelText('Your answer'), text);
  await userEvent.click(screen.getByRole('button', { name: /Submit/ }));
}

describe('Room — taking a turn', () => {
  it('replaces the question with the follow-up, one prompt at a time', async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      prompt: { content: 'What breaks first?', isFollowUp: true },
      isCompleted: false,
    });

    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);
    await answer('Write-through with a short TTL.');

    expect(onSubmit).toHaveBeenCalledWith('Write-through with a short TTL.');

    await waitFor(() =>
      expect(screen.getByText('What breaks first?')).toBeInTheDocument(),
    );
    expect(screen.getByText('Follow-up')).toBeInTheDocument();
    // The previous question is gone: no scrolling thread.
    expect(
      screen.queryByText(
        'Design cache invalidation across distributed caches.',
      ),
    ).not.toBeInTheDocument();
    // And the composer is empty, ready for the next answer.
    expect(screen.getByLabelText('Your answer')).toHaveValue('');
  });

  it('shows the waiting state while the interviewer is responding', async () => {
    let release: (value: unknown) => void = () => {};
    const onSubmit = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);
    await answer('An answer.');

    expect(screen.getByText('Interviewer is responding')).toBeInTheDocument();
    // The answer has left the screen, as in a real interview.
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();

    release({
      prompt: { content: 'And then?', isFollowUp: true },
      isCompleted: false,
    });
    await waitFor(() =>
      expect(screen.getByText('And then?')).toBeInTheDocument(),
    );
  });

  it('keeps the answer editable behind the banner on every failure', async () => {
    for (const status of [503, 429, 502]) {
      const onSubmit = vi
        .fn()
        .mockRejectedValue(new TurnFailed(toFailure(status)!));
      const { unmount } = render(
        <Room initialMode="text" view={view} onSubmit={onSubmit} />,
      );

      await answer('Write-through with a short TTL.');

      await waitFor(() =>
        expect(screen.getByRole('alert')).toBeInTheDocument(),
      );
      // The question is still lit and the answer is still editable: a banner
      // over a live room, not a wall in front of it. Scoped to the visible
      // question — the announcer carries the same words for screen readers.
      expect(
        screen.getByText(
          'Design cache invalidation across distributed caches.',
          {
            selector: 'blockquote',
          },
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Your answer')).toHaveValue(
        'Write-through with a short TTL.',
      );
      // Never the raw provider text.
      expect(screen.getByRole('alert').textContent).not.toMatch(
        /gemini|5\d\d|error|exception/i,
      );

      unmount();
    }
  });

  it('retries with the revised answer, not the one that failed', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new TurnFailed(toFailure(502)!))
      .mockResolvedValueOnce({
        prompt: { content: 'What breaks first?', isFollowUp: true },
        isCompleted: false,
      });

    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);
    await answer('First attempt.');
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());

    await userEvent.type(screen.getByLabelText('Your answer'), ' Revised.');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() =>
      expect(screen.getByText('What breaks first?')).toBeInTheDocument(),
    );
    expect(onSubmit).toHaveBeenLastCalledWith('First attempt. Revised.');
  });

  it('withholds retry when the quota is gone, without counting down', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new TurnFailed(toFailure(429)!));
    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);

    await answer('An answer.');
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());

    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry later' })).toBeDisabled();
    // A ticking timer would read as pace, which this room never shows.
    expect(document.body.textContent).not.toMatch(/\d+\s*(second|minute|s\b)/i);
  });

  it('holds the quota lockout against the composer, not just the banner', async () => {
    // Regression: the banner disabled its own Retry on a 429, but the composer
    // stayed mounted with a live Submit, so ⌘↵ and the button both reached the
    // exhausted provider anyway — the lockout was decoration.
    const onSubmit = vi.fn().mockRejectedValue(new TurnFailed(toFailure(429)!));
    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);

    await answer('An answer.');
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(onSubmit).toHaveBeenCalledTimes(1);

    // The keyboard path is the one that bypassed the disabled button.
    await userEvent.type(
      screen.getByLabelText('Your answer'),
      '{Meta>}{Enter}{/Meta}',
    );
    expect(screen.getByRole('button', { name: /Submit/ })).toBeDisabled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('never tells the user a failed answer was saved', async () => {
    // The turn is not persisted on any failure path — the service rethrows
    // before writing the candidate message — so "saved" invited the user to
    // leave and lose it.
    for (const status of [503, 429, 502]) {
      const onSubmit = vi
        .fn()
        .mockRejectedValue(new TurnFailed(toFailure(status)!));
      const { unmount } = render(
        <Room initialMode="text" view={view} onSubmit={onSubmit} />,
      );

      await answer('An answer.');
      await waitFor(() =>
        expect(screen.getByRole('alert')).toBeInTheDocument(),
      );

      expect(screen.getByRole('alert').parentElement?.textContent).not.toMatch(
        /saved/i,
      );

      unmount();
    }
  });

  it('ends the room when the server says the interview is already over', async () => {
    // Regression: a 409 was classified as a provider fault, so an interview the
    // server had already completed — turn cap hit, or ended in another tab —
    // told the user the interviewer was "temporarily unavailable" and offered a
    // Retry that could only 409 again.
    const onSubmit = vi.fn().mockRejectedValue(new SessionOver());
    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);

    await answer('An answer.');

    await waitFor(() =>
      expect(
        screen.getByText('This interview is complete.'),
      ).toBeInTheDocument(),
    );

    // Not a failure banner, and nothing left to retry against a closed session.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/temporarily unavailable/i);
    // The composer is gone: the interview is over, not paused.
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
  });

  it('treats an empty response as a failure rather than crashing the room', async () => {
    // Regression: Room dereferenced the resolved turn directly, so a handler
    // that resolved undefined threw inside the state updater and took the whole
    // room down mid-interview — losing the answer the user had just written,
    // which is the one outcome the failure handling exists to prevent.
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);

    await answer('Write-through with a short TTL.');

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByLabelText('Your answer')).toHaveValue(
      'Write-through with a short TTL.',
    );
    expect(
      screen.getByText('Design cache invalidation across distributed caches.', {
        selector: 'blockquote',
      }),
    ).toBeInTheDocument();
  });

  it('goes terminal when the turn ends the interview', async () => {
    const onSubmit = vi
      .fn()
      .mockResolvedValue({ prompt: null, isCompleted: true });

    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);
    await answer('Final answer.');

    await waitFor(() =>
      expect(
        screen.getByText('This interview is complete.'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
  });

  it('stays live when the server refuses to end the session', async () => {
    const onEnd = vi.fn().mockRejectedValue(new Error('Failed to end session'));
    render(<Room initialMode="text" view={view} onEnd={onEnd} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    await waitFor(() => expect(onEnd).toHaveBeenCalled());
    // The interview is still running, so the room must not claim otherwise.
    expect(
      screen.queryByText('This interview is complete.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Your answer')).toBeInTheDocument();
  });

  it('goes terminal once the server agrees the session is over', async () => {
    const onEnd = vi.fn().mockResolvedValue(undefined);
    render(<Room initialMode="text" view={view} onEnd={onEnd} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    await waitFor(() =>
      expect(
        screen.getByText('This interview is complete.'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
