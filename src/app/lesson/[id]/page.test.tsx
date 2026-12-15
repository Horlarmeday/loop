import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionError } from '@/lib/session/errors';

const notFoundMock = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});

vi.mock('next/navigation', () => ({
  notFound: () => notFoundMock(),
}));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
}));

const getLessonSessionMock = vi.fn();
const { toLessonView } =
  await vi.importActual<typeof import('@/lib/tutor/view')>('@/lib/tutor/view');

vi.mock('@/lib/tutor', () => ({
  getLessonSession: (...args: unknown[]) => getLessonSessionMock(...args),
  toLessonView,
}));

const { default: LessonPage } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('LessonPage (/lesson/[id])', () => {
  it('loads lesson session and renders LiveLesson without leaking modelAnswer', async () => {
    getLessonSessionMock.mockResolvedValueOnce({
      session: {
        id: 'lesson-1',
        status: 'ACTIVE',
        messages: [
          {
            id: 'm1',
            role: 'ASSISTANT',
            content: 'Explain cache invalidation concisely.',
            conceptId: 'cache-invalidation',
            createdAt: new Date('2026-12-15T09:00:00Z'),
          },
        ],
      },
      state: {
        phase: 'ARTICULATING',
        mode: 'ARTICULATE',
        config: { topicId: 'system-design', maxConcepts: 1, turnCap: 12 },
        path: [
          {
            conceptId: 'cache-invalidation',
            title: 'Cache invalidation',
            summary: 'Summary',
            startingMode: 'ARTICULATE',
            initialAssessed: true,
            initialScore: 60,
          },
        ],
        conceptIndex: 0,
        currentQuestion: {
          id: 'q1',
          conceptId: 'cache-invalidation',
          prompt: 'Quiz prompt',
          modelAnswer: 'SECRET_MODEL_ANSWER',
          approved: true,
        },
        attemptsOnConcept: 0,
        fellBackToExplain: false,
        turnCount: 1,
        askedQuestionIds: ['q1'],
        results: [],
        isCompleted: false,
      },
    });

    const jsx = await LessonPage({
      params: Promise.resolve({ id: 'lesson-1' }),
    });
    render(jsx);

    expect(screen.getByText('Lesson · System design')).toBeInTheDocument();
    expect(
      screen.getByText('Explain cache invalidation concisely.'),
    ).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain('SECRET_MODEL_ANSWER');
  });

  it('calls notFound on NOT_FOUND and FORBIDDEN errors', async () => {
    getLessonSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_FOUND', 'Missing'),
    );

    await expect(
      LessonPage({ params: Promise.resolve({ id: 'missing' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalledTimes(1);

    getLessonSessionMock.mockRejectedValueOnce(
      new SessionError('FORBIDDEN', 'Denied'),
    );

    await expect(
      LessonPage({ params: Promise.resolve({ id: 'other' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalledTimes(2);
  });
});
