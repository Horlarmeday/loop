import { beforeEach, describe, expect, it, vi } from 'vitest';

const createLessonSessionMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'owner@loop.local' }),
}));

const { toLessonView, toLessonTurnView } =
  await vi.importActual<typeof import('@/lib/tutor/view')>('@/lib/tutor/view');
const { lessonConfigInputSchema, TutorStateError } =
  await vi.importActual<typeof import('@/lib/tutor/types')>(
    '@/lib/tutor/types',
  );

vi.mock('@/lib/tutor', () => ({
  createLessonSession: createLessonSessionMock,
  lessonConfigInputSchema,
  toLessonView,
  toLessonTurnView,
  TutorStateError,
}));

const { POST } = await import('./route');
const { SessionError } = await import('@/lib/session/errors');
const { ModelResponseError, ModelUnavailableError } =
  await import('@/lib/model/types');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/lessons', () => {
  it('creates a lesson session and returns 201 with LessonView', async () => {
    createLessonSessionMock.mockResolvedValueOnce({
      session: {
        id: 'lesson-1',
        userId: 'user-1',
        type: 'LESSON',
        status: 'ACTIVE',
        mode: 'TEXT',
        tokensIn: 200,
        tokensOut: 50,
        costUsd: 0.001,
        config: { topicId: 'system-design', maxConcepts: 3, turnCap: 12 },
        state: {
          phase: 'ARTICULATING',
          mode: 'ARTICULATE',
          config: { topicId: 'system-design', maxConcepts: 3, turnCap: 12 },
          path: [
            {
              conceptId: 'cache-invalidation',
              title: 'Cache Invalidation',
              summary: 'Summary',
              startingMode: 'ARTICULATE',
              initialAssessed: true,
              initialScore: 68,
            },
          ],
          conceptIndex: 0,
          currentQuestion: {
            id: 'q1',
            conceptId: 'cache-invalidation',
            prompt: 'Prompt',
            modelAnswer: 'Model answer',
            approved: true,
          },
          attemptsOnConcept: 0,
          fellBackToExplain: false,
          turnCount: 1,
          askedQuestionIds: ['q1'],
          results: [],
          isCompleted: false,
        },
      },
      tutorMessage: {
        id: 'msg-1',
        role: 'ASSISTANT',
        content: 'Explain cache invalidation as you would to an interviewer.',
        conceptId: 'cache-invalidation',
        createdAt: new Date('2026-12-15T08:00:00Z'),
      },
    });

    const req = new Request('http://localhost/api/lessons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conceptId: 'cache-invalidation' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.sessionId).toBe('lesson-1');
    expect(body.currentConcept).toEqual({
      conceptId: 'cache-invalidation',
      title: 'Cache Invalidation',
      mode: 'ARTICULATE',
    });
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe('TUTOR');
  });

  it('returns 400 when neither topicId nor conceptId is provided', async () => {
    const req = new Request('http://localhost/api/lessons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 when conceptId is unknown', async () => {
    createLessonSessionMock.mockRejectedValueOnce(
      new SessionError('UNKNOWN_CONCEPT', "Concept 'bad-id' not found"),
    );

    const req = new Request('http://localhost/api/lessons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conceptId: 'bad-id' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 429 with Retry-After on ModelUnavailableError quota exhaustion', async () => {
    createLessonSessionMock.mockRejectedValueOnce(
      new ModelUnavailableError('Quota', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        status: 429,
        quotaExhausted: true,
        retryAfterSeconds: 45,
      }),
    );

    const req = new Request('http://localhost/api/lessons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topicId: 'system-design' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('45');
  });

  it('returns 502 on ModelResponseError and masks unexpected errors as 500', async () => {
    createLessonSessionMock.mockRejectedValueOnce(
      new ModelResponseError('Blocked', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
      }),
    );

    const res502 = await POST(
      new Request('http://localhost/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId: 'system-design' }),
      }),
    );
    expect(res502.status).toBe(502);

    createLessonSessionMock.mockRejectedValueOnce(
      Object.assign(new Error('CLI timed out'), { name: 'TimeoutError' }),
    );
    const res504 = await POST(
      new Request('http://localhost/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId: 'system-design' }),
      }),
    );
    expect(res504.status).toBe(504);
    const body504 = await res504.json();
    expect(body504.error).toBe('Tutor model timed out, retry when ready');

    createLessonSessionMock.mockRejectedValueOnce(
      new Error('secret pg connection string'),
    );
    const res500 = await POST(
      new Request('http://localhost/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId: 'system-design' }),
      }),
    );
    expect(res500.status).toBe(500);
    const body = await res500.json();
    expect(body.error).toBe('Failed to create lesson session');
  });
});
