import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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
    render(<Room view={view} />);

    // Assert the room actually rendered before asserting what is absent —
    // "no counter appears" is vacuously true of a blank page.
    expect(
      screen.getByText('Design cache invalidation across distributed caches.'),
    ).toBeInTheDocument();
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
    render(<Room view={view} />);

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
    render(<Room view={view} onEnd={onEnd} />);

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
    const onSubmit = vi.fn();
    render(<Room view={view} onSubmit={onSubmit} />);

    await userEvent.type(
      screen.getByLabelText('Your answer'),
      'Write-through.',
    );
    await userEvent.keyboard('{Meta>}{Enter}{/Meta}');
    expect(onSubmit).toHaveBeenCalledWith('Write-through.');

    await userEvent.click(screen.getByRole('button', { name: /Submit/ }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it('will not submit an empty answer', () => {
    render(<Room view={view} />);
    expect(screen.getByRole('button', { name: /Submit/ })).toBeDisabled();
  });

  it('marks a practice session while it runs, across phases', async () => {
    render(<Room view={{ ...view, practice: true }} />);

    expect(screen.getByText('Practice')).toBeInTheDocument();
    expect(
      screen.getByText('Excluded from Readiness Verdict'),
    ).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Your answer'), 'An answer.');
    expect(screen.getByText('Practice')).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('says an interview is complete without saying why it ended', () => {
    render(<Room view={{ ...view, status: 'COMPLETED' }} />);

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
    render(<Room view={{ ...view, status: 'EXPIRED' }} />);

    expect(screen.getByText('This session has expired.')).toBeInTheDocument();
    expect(
      screen.queryByText('This interview is complete.'),
    ).not.toBeInTheDocument();
    expectNothingForbidden();
  });

  it('reaches the terminal state even though the question is still held', async () => {
    render(<Room view={view} onEnd={vi.fn()} />);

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
});
