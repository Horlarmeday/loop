import { beforeEach, describe, expect, it, vi } from 'vitest';

const advanceLessonSessionMock = vi.fn();
const getLessonSessionMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'owner@loop.local' }),
}));

const { toLessonTurnView } =
  await vi.importActual<typeof import('@/lib/tutor/view')>('@/lib/tutor/view');
const { TutorStateError } =
  await vi.importActual<typeof import('@/lib/tutor/types')>(
    '@/lib/tutor/types',
  );

class TutorGraderError extends Error {
  readonly provider = 'gemini';
  readonly model = 'gemini-3.8-flash';
}

vi.mock('@/lib/tutor', () => ({
  advanceLessonSession: advanceLessonSessionMock,
  getLessonSession: getLessonSessionMock,
  toLessonTurnView,
  TutorStateError,
  TutorGraderError,
}));

const { POST } = await import('./route');
const { SessionError } = await import('@/lib/session/errors');
const { ModelUnavailableError } = await import('@/lib/model/types');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/lessons/[id]/messages', () => {
  function ctx(id = 'lesson-1') {
    return { params: Promise.resolve({ id }) };
  }

  const sampleTurnResult = {
    session: { id: 'lesson-1', status: 'ACTIVE' },
    state: {
      phase: 'REFINING' as const,
      mode: 'ARTICULATE' as const,
      config: { topicId: 'system-design', maxConcepts: 2, turnCap: 12 },
      path: [
        {
          conceptId: 'cache-invalidation',
          title: 'Cache Invalidation',
          summary: 'Summary',
          startingMode: 'ARTICULATE' as const,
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
      attemptsOnConcept: 1,
      fellBackToExplain: false,
      turnCount: 3,
      askedQuestionIds: ['q1'],
      results: [],
      isCompleted: false,
    },
    isCompleted: false,
    grade: {
      kind: 'articulation' as const,
      result: {
        verdict: 'SHAKY' as const,
        missed: ['TTL safety net'],
        seniorWouldName: ['Write-through vs cache-aside'],
        whatToCut: [],
        gapReason: null,
        summary: 'Needs concrete tradeoffs.',
      },
    },
    tutorMessage: {
      id: 'm2',
      content: 'Good start — try tightening the write-through tradeoff.',
      conceptId: 'cache-invalidation',
      createdAt: new Date('2026-12-15T08:01:00Z'),
    },
  };

  it('processes a JSON turn and returns 201 with LessonTurnView', async () => {
    advanceLessonSessionMock.mockResolvedValueOnce(sampleTurnResult);

    const req = new Request('http://localhost/api/lessons/lesson-1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'We use cache-aside.' }),
    });

    const res = await POST(req, ctx());
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.phase).toBe('REFINING');
    expect(body.grade.result.verdict).toBe('SHAKY');
    expect(body.tutorMessage.role).toBe('TUTOR');
  });

  it('streams grade, delta, and done SSE events when Accept: text/event-stream is set', async () => {
    getLessonSessionMock.mockResolvedValueOnce({
      session: { id: 'lesson-1', status: 'ACTIVE' },
      state: { isCompleted: false, phase: 'ARTICULATING' },
    });

    advanceLessonSessionMock.mockImplementationOnce(async (opts) => {
      await opts.onGrade?.(sampleTurnResult.grade);
      await opts.onDelta?.('Good start — ');
      await opts.onDelta?.('try tightening the write-through tradeoff.');
      return sampleTurnResult;
    });

    const req = new Request('http://localhost/api/lessons/lesson-1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ content: 'We use cache-aside.' }),
    });

    const res = await POST(req, ctx());
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');

    const text = await res.text();
    expect(text).toContain('event: grade');
    expect(text).toContain('event: delta');
    expect(text).toContain('Good start — ');
    expect(text).toContain('event: done');
  });

  it('returns 409 before opening SSE stream when lesson is already completed', async () => {
    getLessonSessionMock.mockResolvedValueOnce({
      session: { id: 'lesson-1', status: 'COMPLETED' },
      state: { isCompleted: true, phase: 'RECAP' },
    });

    const req = new Request('http://localhost/api/lessons/lesson-1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ content: 'Late answer' }),
    });

    const res = await POST(req, ctx());
    expect(res.status).toBe(409);
  });

  it('maps SessionError, ModelUnavailableError, and TutorGraderError to HTTP status codes', async () => {
    advanceLessonSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_ACTIVE', 'Completed'),
    );
    const res409 = await POST(
      new Request('http://localhost/api/lessons/lesson-1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Answer' }),
      }),
      ctx(),
    );
    expect(res409.status).toBe(409);

    advanceLessonSessionMock.mockRejectedValueOnce(
      new ModelUnavailableError('Down', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        status: 503,
      }),
    );
    const res503 = await POST(
      new Request('http://localhost/api/lessons/lesson-1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Answer' }),
      }),
      ctx(),
    );
    expect(res503.status).toBe(503);

    advanceLessonSessionMock.mockRejectedValueOnce(
      new TutorGraderError('Bad json'),
    );
    const res502 = await POST(
      new Request('http://localhost/api/lessons/lesson-1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Answer' }),
      }),
      ctx(),
    );
    expect(res502.status).toBe(502);

    advanceLessonSessionMock.mockRejectedValueOnce(
      Object.assign(new Error('Timed out'), { name: 'TimeoutError' }),
    );
    const res504 = await POST(
      new Request('http://localhost/api/lessons/lesson-1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Answer' }),
      }),
      ctx(),
    );
    expect(res504.status).toBe(504);
  });

  it('emits 504 SSE error frame when tutor times out mid-stream', async () => {
    getLessonSessionMock.mockResolvedValueOnce({
      session: { id: 'lesson-1', status: 'ACTIVE' },
      state: { isCompleted: false, phase: 'ARTICULATING' },
    });

    advanceLessonSessionMock.mockRejectedValueOnce(
      Object.assign(new Error('Timed out'), { name: 'TimeoutError' }),
    );

    const res = await POST(
      new Request('http://localhost/api/lessons/lesson-1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({ content: 'Answer' }),
      }),
      ctx(),
    );

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('event: error');
    expect(text).toContain('"status":504');
  });
});
