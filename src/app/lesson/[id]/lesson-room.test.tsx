import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  GradedTurnPayload,
  LessonRecap,
  LessonTurnView,
  LessonView,
} from '@/lib/tutor';
import { LessonRoom } from './lesson-room';
import { LessonSessionOver, LessonTurnFailed, toLessonFailure } from './sse';

const FORBIDDEN_PATTERNS = [
  /\bgreat job\b/i,
  /\bcongratulations\b/i,
  /\bwell done\b/i,
  /\bawesome\b/i,
  /\bnice work\b/i,
  /\bcelebrat/i,
  /\bstreak\b/i,
  /\bbadge\b/i,
  /\bxp\b/i,
  /\bconfetti\b/i,
];

function visibleTextExcludingIcons(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove());
  return clone.textContent ?? '';
}

function expectNothingForbidden() {
  const text = visibleTextExcludingIcons(document.body);
  for (const pattern of FORBIDDEN_PATTERNS) {
    expect(text).not.toMatch(pattern);
  }
  expect(text).not.toContain('!');
  expect(document.querySelector('progress')).toBeNull();
  expect(document.querySelector('[role="progressbar"]')).toBeNull();
  expect(document.querySelector('meter')).toBeNull();
}

function makeView(overrides: Partial<LessonView> = {}): LessonView {
  return {
    sessionId: 'lesson-1',
    status: 'ACTIVE',
    topicId: 'system-design',
    currentConcept: {
      conceptId: 'cache-invalidation',
      title: 'Cache invalidation',
      mode: 'ARTICULATE',
    },
    path: [
      {
        conceptId: 'cache-invalidation',
        title: 'Cache invalidation',
        startingMode: 'ARTICULATE',
      },
      {
        conceptId: 'rate-limiting',
        title: 'Rate limiting',
        startingMode: 'EXPLAIN',
      },
    ],
    conceptIndex: 0,
    currentPrompt: {
      kind: 'articulation',
      phase: 'ARTICULATING',
      text: 'Explain Cache invalidation as you would to a senior interviewer in ~90 seconds, naming tradeoffs unprompted.',
    },
    completionReason: null,
    fellBackToExplain: false,
    phase: 'ARTICULATING',
    isCompleted: false,
    recap: null,
    messages: [
      {
        id: 'm1',
        role: 'TUTOR',
        content:
          'Take a run at cache invalidation as you would explain it to a senior interviewer.',
        conceptId: 'cache-invalidation',
        createdAt: '2026-12-15T09:00:00Z',
      },
    ],
    ...overrides,
  };
}

describe('LessonRoom', () => {
  it('renders warm tutor dialogue, concept rail, articulation prompt, and nothing celebratory', () => {
    render(<LessonRoom view={makeView()} />);

    expect(screen.getByText('Lesson · System design')).toBeInTheDocument();
    expect(screen.getByText('Tutor')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Take a run at cache invalidation as you would explain it to a senior interviewer.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Articulation prompt · ~90s')).toBeInTheDocument();
    expect(screen.getByLabelText('Your explanation')).toBeInTheDocument();

    expectNothingForbidden();
  });

  it('streams grade readout, incremental tutor deltas, and transitions into the next quiz prompt', async () => {
    const user = userEvent.setup();
    let capturedOnGrade: ((grade: GradedTurnPayload) => void) | undefined;
    let capturedOnDelta: ((chunk: string) => void) | undefined;
    let resolveTurn: ((turn: LessonTurnView) => void) | undefined;

    const onSubmitTurn = vi.fn(
      ({
        onGrade,
        onDelta,
      }: {
        content: string;
        onGrade: (grade: GradedTurnPayload) => void;
        onDelta: (chunk: string) => void;
      }) => {
        capturedOnGrade = onGrade;
        capturedOnDelta = onDelta;
        return new Promise<LessonTurnView>((resolve) => {
          resolveTurn = resolve;
        });
      },
    );

    render(<LessonRoom view={makeView()} onSubmitTurn={onSubmitTurn} />);

    await user.type(
      screen.getByLabelText('Your explanation'),
      'We invalidate on write and keep a short TTL.',
    );
    await user.click(screen.getByRole('button', { name: /Send/ }));

    expect(onSubmitTurn).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Reading your answer…')).toBeInTheDocument();
    expect(
      screen.getByText('We invalidate on write and keep a short TTL.'),
    ).toBeInTheDocument();

    act(() => {
      capturedOnGrade?.({
        kind: 'articulation',
        result: {
          verdict: 'SHAKY',
          missed: ['Stampede protection'],
          seniorWouldName: ['Write-through vs cache-aside latency'],
          whatToCut: [],
          gapReason: null,
          summary: 'Needs concrete tradeoffs.',
        },
      });
    });

    expect(
      screen.getByText('Articulation · Needs tightening'),
    ).toBeInTheDocument();
    expect(screen.getByText('Stampede protection')).toBeInTheDocument();
    expect(
      screen.getByText('Write-through vs cache-aside latency'),
    ).toBeInTheDocument();

    act(() => {
      capturedOnDelta?.('Good framing so far. ');
      capturedOnDelta?.('Tighten the stampede protection tradeoff.');
    });

    expect(
      screen.getByText(
        'Good framing so far. Tighten the stampede protection tradeoff.',
      ),
    ).toBeInTheDocument();

    const completedTurn: LessonTurnView = {
      sessionId: 'lesson-1',
      status: 'ACTIVE',
      phase: 'EXPLAINING',
      mode: 'EXPLAIN',
      currentConcept: {
        conceptId: 'rate-limiting',
        title: 'Rate limiting',
      },
      path: makeView().path,
      conceptIndex: 1,
      currentPrompt: {
        kind: 'quiz',
        phase: 'EXPLAINING',
        text: 'Why does a sliding window log require more memory than a token bucket?',
      },
      completionReason: null,
      fellBackToExplain: false,
      isCompleted: false,
      recap: null,
      grade: {
        kind: 'articulation',
        result: {
          verdict: 'SHAKY',
          missed: ['Stampede protection'],
          seniorWouldName: ['Write-through vs cache-aside latency'],
          whatToCut: [],
          gapReason: null,
          summary: 'Needs concrete tradeoffs.',
        },
      },
      tutorMessage: {
        id: 'm2',
        role: 'TUTOR',
        content:
          'Let us switch to rate limiting. Think of a token bucket like a refillable tank.',
        conceptId: 'rate-limiting',
        createdAt: '2026-12-15T09:02:00Z',
      },
    };

    act(() => {
      resolveTurn?.(completedTurn);
    });

    await waitFor(() => {
      expect(screen.getByText('Check-in question')).toBeInTheDocument();
    });
    expect(
      screen.getByText(
        'Why does a sliding window log require more memory than a token bucket?',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Your answer')).toHaveValue('');
    expectNothingForbidden();
  });

  it('preserves user draft on retryable 503 failure and locks submission on 429', async () => {
    const user = userEvent.setup();
    const onSubmitTurn = vi
      .fn()
      .mockRejectedValueOnce(new LessonTurnFailed(toLessonFailure(503)))
      .mockRejectedValueOnce(new LessonTurnFailed(toLessonFailure(429)));

    render(<LessonRoom view={makeView()} onSubmitTurn={onSubmitTurn} />);

    await user.type(
      screen.getByLabelText('Your explanation'),
      'My detailed draft answer.',
    );
    await user.click(screen.getByRole('button', { name: /Send/ }));

    await waitFor(() => {
      expect(screen.getByText('Tutor could not respond.')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Your explanation')).toHaveValue(
      'My detailed draft answer.',
    );

    const retryButton = screen.getByRole('button', { name: 'Retry' });
    expect(retryButton).toBeEnabled();
    await user.click(retryButton);

    await waitFor(() => {
      expect(screen.getByText('Tutor cannot respond yet.')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Your explanation')).toHaveValue(
      'My detailed draft answer.',
    );
    expect(screen.getByLabelText('Your explanation')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
    expectNothingForbidden();
  });

  it('reconciles with server view on 409 LessonSessionOver and displays recap with drill links', async () => {
    const user = userEvent.setup();
    const recap: LessonRecap = {
      knownWell: [
        {
          conceptId: 'cache-invalidation',
          conceptTitle: 'Cache invalidation',
          note: 'Clear tradeoffs on write-through vs cache-aside.',
        },
      ],
      toReview: [
        {
          conceptId: 'rate-limiting',
          conceptTitle: 'Rate limiting',
          note: 'Revisit sliding window memory tradeoffs.',
        },
      ],
    };

    const syncedView = makeView({
      status: 'COMPLETED',
      phase: 'RECAP',
      isCompleted: true,
      completionReason: 'CONCEPTS_COMPLETED',
      currentPrompt: null,
      recap,
    });

    const onSubmitTurn = vi.fn().mockRejectedValueOnce(new LessonSessionOver());
    const onSyncSession = vi.fn().mockResolvedValueOnce(syncedView);

    render(
      <LessonRoom
        view={makeView()}
        onSubmitTurn={onSubmitTurn}
        onSyncSession={onSyncSession}
      />,
    );

    await user.type(screen.getByLabelText('Your explanation'), 'Late answer');
    await user.click(screen.getByRole('button', { name: /Send/ }));

    await waitFor(() => {
      expect(
        screen.getByText('What is solid and what to revisit'),
      ).toBeInTheDocument();
    });

    expect(onSyncSession).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Known well (1)')).toBeInTheDocument();
    expect(screen.getByText('To review next (1)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Drill again →' })).toHaveAttribute(
      'href',
      '/lesson?concept=rate-limiting&topic=system-design',
    );
    expect(
      screen.getByRole('link', { name: 'Start an interview' }),
    ).toHaveAttribute('href', '/start-interview?topic=system-design');
    expect(
      screen.getByRole('link', { name: 'Return to dashboard' }),
    ).toHaveAttribute('href', '/');
    expectNothingForbidden();
  });

  it('handles manual end dialog failure inline and transitions to recap on confirm', async () => {
    const user = userEvent.setup();
    const recap: LessonRecap = {
      knownWell: [],
      toReview: [
        {
          conceptId: 'cache-invalidation',
          conceptTitle: 'Cache invalidation',
          note: 'Not yet completed in this session',
        },
      ],
    };

    const onEndLesson = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network fail'))
      .mockResolvedValueOnce(recap);

    render(<LessonRoom view={makeView()} onEndLesson={onEndLesson} />);

    await user.click(screen.getByRole('button', { name: 'End lesson' }));
    expect(
      screen.getByRole('dialog', { name: 'End this lesson?' }),
    ).toBeInTheDocument();

    const dialogEndBtn = screen
      .getAllByRole('button', { name: 'End lesson' })
      .find((b) => b.closest('[role="dialog"]'));
    expect(dialogEndBtn).toBeDefined();

    await user.click(dialogEndBtn!);

    await waitFor(() => {
      expect(
        screen.getByText(/This lesson could not be ended/i),
      ).toBeInTheDocument();
    });

    await user.click(dialogEndBtn!);

    await waitFor(() => {
      expect(screen.getByText('Ended early')).toBeInTheDocument();
    });
    expect(
      screen.getByText('No concepts were marked solid in this session.'),
    ).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('renders terminal banner for FAILED and ABANDONED sessions while keeping transcript visible', () => {
    const { unmount } = render(
      <LessonRoom
        view={makeView({
          status: 'FAILED',
          isCompleted: false,
          currentPrompt: null,
        })}
      />,
    );

    expect(
      screen.getByText('This lesson ended unexpectedly.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Take a run at cache invalidation as you would explain it to a senior interviewer.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Start fresh drill' }),
    ).toHaveAttribute(
      'href',
      '/lesson?concept=cache-invalidation&topic=system-design',
    );
    expectNothingForbidden();

    unmount();

    render(
      <LessonRoom
        view={makeView({
          status: 'ABANDONED',
          isCompleted: false,
          currentPrompt: null,
        })}
      />,
    );

    expect(
      screen.getByText('This lesson was closed after inactivity.'),
    ).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('renders inline bold and code spans safely in TutorBubble without executing raw HTML', () => {
    render(
      <LessonRoom
        view={makeView({
          messages: [
            {
              id: 'm1',
              role: 'TUTOR',
              content:
                'Compare **cache-aside** with `TTL` fallback, keep **open literal, and ignore <script>alert(1)</script>.',
              conceptId: 'cache-invalidation',
              createdAt: '2026-12-15T09:00:00Z',
            },
          ],
        })}
      />,
    );

    const boldEl = screen.getByText('cache-aside');
    expect(boldEl.tagName).toBe('STRONG');
    const codeEl = screen.getByText('TTL');
    expect(codeEl.tagName).toBe('CODE');
    expect(screen.getByText(/\*\*open literal/)).toBeInTheDocument();
    expect(
      screen.getByText(/<script>alert\(1\)<\/script>/),
    ).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expectNothingForbidden();
  });
});
