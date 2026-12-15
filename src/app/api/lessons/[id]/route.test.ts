import { beforeEach, describe, expect, it, vi } from 'vitest';

const getLessonSessionMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'owner@loop.local' }),
}));

const { toLessonView } =
  await vi.importActual<typeof import('@/lib/tutor/view')>('@/lib/tutor/view');
const { TutorStateError } =
  await vi.importActual<typeof import('@/lib/tutor/types')>(
    '@/lib/tutor/types',
  );

vi.mock('@/lib/tutor', () => ({
  getLessonSession: getLessonSessionMock,
  toLessonView,
  TutorStateError,
}));

const { GET } = await import('./route');
const { SessionError } = await import('@/lib/session/errors');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/lessons/[id]', () => {
  function ctx(id = 'lesson-1') {
    return { params: Promise.resolve({ id }) };
  }

  it('returns LessonView for an existing lesson session', async () => {
    getLessonSessionMock.mockResolvedValueOnce({
      session: {
        id: 'lesson-1',
        status: 'ACTIVE',
        messages: [
          {
            id: 'm1',
            role: 'ASSISTANT',
            content: 'Explain cache invalidation.',
            conceptId: 'cache-invalidation',
            createdAt: new Date('2026-12-15T08:00:00Z'),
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
            title: 'Cache Invalidation',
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
          prompt: 'Prompt',
          modelAnswer: 'Answer',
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

    const res = await GET(
      new Request('http://localhost/api/lessons/lesson-1'),
      ctx(),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sessionId).toBe('lesson-1');
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe('TUTOR');
  });

  it('maps NOT_FOUND to 404 and FORBIDDEN to 403', async () => {
    getLessonSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_FOUND', 'Missing'),
    );
    const res404 = await GET(
      new Request('http://localhost/api/lessons/missing'),
      ctx('missing'),
    );
    expect(res404.status).toBe(404);

    getLessonSessionMock.mockRejectedValueOnce(
      new SessionError('FORBIDDEN', 'Denied'),
    );
    const res403 = await GET(
      new Request('http://localhost/api/lessons/other'),
      ctx('other'),
    );
    expect(res403.status).toBe(403);
  });
});
