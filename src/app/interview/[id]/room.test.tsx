import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FailureBanner } from './components';
import { SessionOver } from './live-room';
import { Room } from './room';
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

/** Anything that would tell the user how they are doing or how far through they are. */
const FORBIDDEN = [
  /\bscore\b/i,
  /\bprogress\b/i,
  /question\s*\d/i,
  /turn\s*\d/i,
  /\d+\s*of\s*\d+/i,
  /\bhint\b/i,
  /\bremaining\b/i,
  /\bdifficulty\b/i,
  /\bwell done\b/i,
  /\bgood\b/i,
  /\bnice\b/i,
];

function expectNothingForbidden() {
  const text = document.body.textContent ?? '';
  for (const pattern of FORBIDDEN) {
    expect(text).not.toMatch(pattern);
  }
  expect(document.querySelector('progress')).toBeNull();
  expect(document.querySelector('[role="progressbar"]')).toBeNull();
  expect(document.querySelector('meter')).toBeNull();
}

describe('Room', () => {
  it('renders the question, and nothing that reports performance or pace', async () => {
    render(<Room initialMode="text" view={view} />);

    // Assert the room actually rendered before asserting what is absent —
    // "no counter appears" is vacuously true of a blank page. Scoped to the
    // visible question: the same words also sit in the screen-reader announcer.
    expect(
      screen.getByText('Design cache invalidation across distributed caches.', {
        selector: 'blockquote',
      }),
    ).toBeInTheDocument();
    // Deliberately unscoped, announcer included: forbidden content must not be
    // spoken either.
    expectNothingForbidden();

    // And still nothing forbidden once the user is mid-answer.
    await userEvent.type(
      screen.getByLabelText('Your answer'),
      'Write-through.',
    );
    expect(screen.getByLabelText('Your answer')).toHaveValue('Write-through.');
    expectNothingForbidden();
  });

  it('keeps the transcript closed on load, including a mid-interview reload', () => {
    render(
      <Room
        view={{
          ...view,
          transcript: [
            ...view.transcript,
            { id: 'm2', role: 'YOU', content: 'Write-through with a TTL.' },
            { id: 'm3', role: 'INTERVIEWER', content: 'What breaks first?' },
          ],
        }}
      />,
    );

    expect(
      screen.queryByRole('complementary', {
        name: 'Interview transcript reference',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('Write-through with a TTL.'),
    ).not.toBeInTheDocument();
  });

  it('opens the transcript beside the live question, and closes it on Escape', async () => {
    render(<Room initialMode="text" view={view} />);

    await userEvent.click(screen.getByRole('button', { name: 'Transcript' }));
    const panel = screen.getByRole('complementary', {
      name: 'Interview transcript reference',
    });
    expect(panel).toBeInTheDocument();

    // Reference, not the new centre of gravity: question and input stay reachable.
    expect(
      screen.getByText('Design cache invalidation across distributed caches.', {
        selector: 'blockquote',
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Your answer')).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(panel).not.toBeInTheDocument();
  });

  it('marks the follow-up so a probe is not mistaken for a new question', () => {
    render(
      <Room
        view={{
          ...view,
          prompt: { id: 'm3', content: 'What breaks first?', isFollowUp: true },
        }}
      />,
    );

    expect(screen.getByText('Follow-up')).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('offers the way out at every moment, and confirms before taking it', async () => {
    const onEnd = vi.fn();
    render(<Room initialMode="text" view={view} onEnd={onEnd} />);

    const end = screen.getByRole('button', { name: 'End' });
    await userEvent.click(end);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('End this session?');
    expect(onEnd).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Keep working' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onEnd).not.toHaveBeenCalled();
    expect(end).toHaveFocus();

    await userEvent.click(end);
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('submits the answer with ⌘↵ as well as the button', async () => {
    // Resolves a real turn: Room awaits this and drives the state machine on
    // the result, so a void mock would exercise the failure path instead.
    const onSubmit = vi.fn().mockResolvedValue({
      prompt: { content: 'What breaks first?', isFollowUp: true },
      isCompleted: false,
    });
    render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);

    await userEvent.type(
      screen.getByLabelText('Your answer'),
      'Write-through.',
    );
    await userEvent.keyboard('{Meta>}{Enter}{/Meta}');
    expect(onSubmit).toHaveBeenCalledWith('Write-through.');

    // A completed turn empties the composer, so the button path needs its own
    // answer — submitting nothing is refused, which is the correct behaviour.
    await waitFor(() =>
      expect(screen.getByLabelText('Your answer')).toHaveValue(''),
    );
    await userEvent.type(screen.getByLabelText('Your answer'), 'And a second.');
    await userEvent.click(screen.getByRole('button', { name: /Submit/ }));

    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenLastCalledWith('And a second.');
  });

  it('will not submit an empty answer', () => {
    render(<Room initialMode="text" view={view} />);
    expect(screen.getByRole('button', { name: /Submit/ })).toBeDisabled();
  });

  // The room never calls failTurn itself yet — onSubmit is unwired — so the
  // banner is exercised through its own contract rather than through the UI.
  describe('FailureBanner', () => {
    it('does not restate the answer, which now stays editable in the composer', () => {
      render(
        <FailureBanner
          failure={{ kind: 'provider-unavailable', retryable: true }}
          onRetry={vi.fn()}
          onEnd={vi.fn()}
        />,
      );

      // The read-only copy was the reason the draft could not be revised.
      expect(screen.queryByText('Saved answer')).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(
        /temporarily unavailable/i,
      );
      expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
    });

    it('offers no retry on an exhausted quota, but still a way out', () => {
      render(
        <FailureBanner
          failure={{ kind: 'quota-exhausted', retryable: false }}
          onRetry={vi.fn()}
          onEnd={vi.fn()}
        />,
      );

      expect(
        screen.getByRole('button', { name: 'Retry later' }),
      ).toBeDisabled();
      expect(
        screen.getByRole('button', { name: 'End session' }),
      ).toBeInTheDocument();
    });
  });

  it('marks a practice session while it runs, across phases', async () => {
    render(<Room initialMode="text" view={{ ...view, practice: true }} />);

    expect(screen.getByText('Practice')).toBeInTheDocument();
    expect(
      screen.getByText('Excluded from the Readiness Verdict'),
    ).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Your answer'), 'An answer.');
    expect(screen.getByText('Practice')).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('says an interview is complete without saying why it ended', () => {
    render(<Room initialMode="text" view={{ ...view, status: 'COMPLETED' }} />);

    expect(screen.getByText('This interview is complete.')).toBeInTheDocument();
    expect(
      screen.getByText('Your report is being prepared.'),
    ).toBeInTheDocument();

    // Naming the reason would retroactively reveal the turn cap.
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/out of time|turn cap|limit|you ended/i);
    expectNothingForbidden();

    // Nothing left to end or reveal.
    expect(
      screen.queryByRole('button', { name: 'End' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
  });

  it('distinguishes an interrupted session from a finished one', () => {
    render(<Room initialMode="text" view={{ ...view, status: 'FAILED' }} />);

    expect(
      screen.getByText('This session ended unexpectedly.', { selector: 'h1' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('This interview is complete.'),
    ).not.toBeInTheDocument();
    expectNothingForbidden();
  });

  it('never tells a crashed session it timed out, which is not what happened', () => {
    render(<Room initialMode="text" view={{ ...view, status: 'FAILED' }} />);

    // There is no expiry mechanism; claiming silence blamed the user for a
    // fault the system hit.
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/expired|30 minutes|silence/i);
  });

  it('completes when the server says the session was already ended', async () => {
    // Regression: every end failure rendered "it is still running — try again",
    // including a 409, which means the opposite. The server had already closed
    // the session, so each retry could only 409 again.
    const onEnd = vi.fn().mockRejectedValue(new SessionOver());
    render(<Room initialMode="text" view={view} onEnd={onEnd} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    await waitFor(() =>
      expect(
        screen.getByText('This interview is complete.'),
      ).toBeInTheDocument(),
    );
    // The ending is the ordinary one: a 409 must not be distinguishable from a
    // normal finish, or it hints at the turn cap (Pass 2 §7g).
    expect(document.body.textContent).not.toMatch(/still running|try again/i);
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('does not go terminal when the session could not be ended', async () => {
    const onEnd = vi.fn().mockRejectedValue(new Error('409'));
    render(<Room initialMode="text" view={view} onEnd={onEnd} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    expect(onEnd).toHaveBeenCalledTimes(1);

    // Still running: the question, the composer and the way out all survive.
    expect(
      screen.queryByText('This interview is complete.'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Design cache invalidation across distributed caches.', {
        selector: 'blockquote',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /could not be ended\. It is still running/i,
    );

    // And the user can get back to answering.
    await userEvent.click(screen.getByRole('button', { name: 'Keep working' }));
    expect(screen.getByLabelText('Your answer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End' })).toBeInTheDocument();
  });

  describe('announcements and keyboard', () => {
    function liveRegion() {
      return document.querySelector('[aria-live="polite"]');
    }

    it('announces through one region that outlives every phase change', async () => {
      const onSubmit = vi.fn().mockResolvedValue({
        prompt: { content: 'What breaks first?', isFollowUp: true },
        isCompleted: false,
      });
      render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);

      // Exactly one polite region, and it holds the opening question.
      expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
      const region = liveRegion();
      expect(region).toHaveTextContent(
        'Design cache invalidation across distributed caches.',
      );

      await userEvent.type(screen.getByLabelText('Your answer'), 'An answer.');
      await userEvent.click(screen.getByRole('button', { name: /Submit/ }));

      // The same node carries every subsequent utterance. A region that is
      // unmounted and remounted announces nothing, which is why the prompt and
      // the waiting indicator do not own one.
      await waitFor(() =>
        expect(liveRegion()).toHaveTextContent('Follow-up. What breaks first?'),
      );
      expect(liveRegion()).toBe(region);
      expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    });

    it('says nothing about pace or progress when it speaks', async () => {
      render(<Room initialMode="text" view={view} />);
      expectNothingForbidden();
      expect(liveRegion()?.textContent).not.toMatch(
        /\d+\s*of\s*\d+|question\s*\d/i,
      );
    });

    it('pins the waiting bars static under prefers-reduced-motion', async () => {
      let release: (value: unknown) => void = () => {};
      const onSubmit = vi
        .fn()
        .mockReturnValue(new Promise((resolve) => (release = resolve)));
      render(<Room initialMode="text" view={view} onSubmit={onSubmit} />);

      await userEvent.type(screen.getByLabelText('Your answer'), 'An answer.');
      await userEvent.click(screen.getByRole('button', { name: /Submit/ }));

      const bar = document.querySelector('[aria-hidden="true"] i');
      // The animation is gated on motion-safe and a static fallback on
      // motion-reduce, so the utility survives extraction from the export.
      expect(bar?.className).toContain('motion-safe:animate-');
      expect(bar?.className).toContain('motion-reduce:');

      release({ prompt: null, isCompleted: true });
      await waitFor(() =>
        expect(
          screen.getByText('This interview is complete.'),
        ).toBeInTheDocument(),
      );
    });

    it('reaches every control with the keyboard alone', async () => {
      render(<Room initialMode="text" view={view} />);

      await userEvent.tab();
      expect(screen.getByRole('button', { name: 'Transcript' })).toHaveFocus();

      await userEvent.tab();
      expect(screen.getByRole('button', { name: 'End' })).toHaveFocus();

      await userEvent.tab();
      expect(screen.getByLabelText('Your answer')).toHaveFocus();

      // Opening the transcript by keyboard and dismissing it with Escape.
      await userEvent.tab({ shift: true });
      await userEvent.tab({ shift: true });
      expect(screen.getByRole('button', { name: 'Transcript' })).toHaveFocus();
      await userEvent.keyboard('{Enter}');
      expect(
        screen.getByRole('complementary', {
          name: 'Interview transcript reference',
        }),
      ).toBeInTheDocument();
      await userEvent.keyboard('{Escape}');
      expect(
        screen.queryByRole('complementary', {
          name: 'Interview transcript reference',
        }),
      ).not.toBeInTheDocument();
    });

    it('pairs every label with its control', () => {
      render(<Room initialMode="text" view={view} />);

      // getByLabelText only resolves through a real for/id pairing — issue #2's
      // carried D5 requirement, and the defect the export shipped as forgroep=.
      expect(screen.getByLabelText('Your answer')).toBeInTheDocument();
      for (const control of document.querySelectorAll(
        'textarea,input,select',
      )) {
        expect(control.id).not.toBe('');
        expect(
          document.querySelector(`label[for="${control.id}"]`),
        ).toBeInTheDocument();
      }
    });
  });

  it('reaches the terminal state even though the question is still held', async () => {
    render(<Room initialMode="text" view={view} onEnd={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    // prompt stays non-null after ending, so the terminal state must key off
    // phase — `prompt === null` would never fire here.
    expect(screen.getByText('This interview is complete.')).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Design cache invalidation across distributed caches.',
      ),
    ).not.toBeInTheDocument();
  });

  describe('Voice Mode (Default & Degradation)', () => {
    it('renders voice stage by default without text composer', () => {
      render(<Room view={view} />);

      expect(screen.getByTestId('voice-stage')).toBeInTheDocument();
      expect(screen.getByTestId('listening-indicator')).toBeInTheDocument();
      expect(screen.getByText('Listening')).toBeInTheDocument();
      expect(
        screen.getByRole('switch', { name: /mute microphone/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /finish answer/i }),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
    });

    it('renders microphone unavailable banner when mic error occurs', () => {
      const mockMic = {
        status: 'denied' as const,
        isMuted: false,
        audioLevel: 0,
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn(),
        mute: vi.fn(),
        unmute: vi.fn(),
        toggleMute: vi.fn(),
      };

      render(<Room view={view} injectedMicrophone={mockMic} />);

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('Microphone unavailable')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /retry microphone/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /continue in text/i }),
      ).toBeInTheDocument();
    });

    it('morphs to composer on clicking continue in text from mic error', async () => {
      const mockMic = {
        status: 'denied' as const,
        isMuted: false,
        audioLevel: 0,
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn(),
        mute: vi.fn(),
        unmute: vi.fn(),
        toggleMute: vi.fn(),
      };

      render(<Room view={view} injectedMicrophone={mockMic} />);

      const continueBtn = screen.getByRole('button', {
        name: /continue in text/i,
      });
      await userEvent.click(continueBtn);

      expect(screen.getByLabelText('Your answer')).toBeInTheDocument();
      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(screen.getByText('Microphone unavailable')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Continuing in text mode. Your session and previous responses are intact.',
        ),
      ).toBeInTheDocument();
    });

    it('renders audio playback suspended banner when audio context is suspended', () => {
      const mockPlayback = {
        isPlaying: false,
        isSuspended: true,
        playChunk: vi.fn(),
        stop: vi.fn(),
        interrupt: vi.fn(),
        resumeAudio: vi.fn(),
      };

      render(<Room view={view} injectedPlayback={mockPlayback} />);

      expect(screen.getByText('Audio playback suspended')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /enable audio/i }),
      ).toBeInTheDocument();
    });

    it('renders terminal state with 9-bar listening indicator in voice room', () => {
      render(<Room view={{ ...view, status: 'COMPLETED' }} />);

      expect(
        screen.getByText('This interview is complete.'),
      ).toBeInTheDocument();
      expect(screen.getByTestId('listening-indicator')).toBeInTheDocument();
      expect(screen.getByTestId('listening-indicator')).toHaveClass(
        'listen',
        'holding',
      );
    });
  });
});
