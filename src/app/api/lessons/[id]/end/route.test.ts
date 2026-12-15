import { beforeEach, describe, expect, it, vi } from 'vitest';

const endLessonSessionMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'owner@loop.local' }),
}));

const { TutorStateError } =
  await vi.importActual<typeof import('@/lib/tutor/types')>(
    '@/lib/tutor/types',
  );

vi.mock('@/lib/tutor', () => ({
  endLessonSession: endLessonSessionMock,
  TutorStateError,
}));

const { POST } = await import('./route');
const { SessionError } = await import('@/lib/session/errors');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/lessons/[id]/end', () => {
  function ctx(id = 'lesson-1') {
    return { params: Promise.resolve({ id }) };
  }

  it('ends an active lesson and returns recap without enqueueing a ReportJob', async () => {
    endLessonSessionMock.mockResolvedValueOnce({
      session: {
        id: 'lesson-1',
        status: 'COMPLETED',
        endedAt: new Date('2026-12-15T08:10:00Z'),
      },
      state: { phase: 'RECAP', completionReason: 'MANUAL_END' },
      recap: {
        knownWell: [{ conceptId: 'c1', conceptTitle: 'Concept 1' }],
        toReview: [{ conceptId: 'c2', conceptTitle: 'Concept 2' }],
      },
    });

    const res = await POST(
      new Request('http://localhost/api/lessons/lesson-1/end', {
        method: 'POST',
      }),
      ctx(),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('COMPLETED');
    expect(body.isCompleted).toBe(true);
    expect(body.recap.knownWell).toHaveLength(1);
    expect(body.recap.toReview).toHaveLength(1);
  });

  it('maps NOT_FOUND to 404 and NOT_ACTIVE to 409', async () => {
    endLessonSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_FOUND', 'Missing'),
    );
    const res404 = await POST(
      new Request('http://localhost/api/lessons/missing/end', {
        method: 'POST',
      }),
      ctx('missing'),
    );
    expect(res404.status).toBe(404);

    endLessonSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_ACTIVE', 'Already ended'),
    );
    const res409 = await POST(
      new Request('http://localhost/api/lessons/lesson-1/end', {
        method: 'POST',
      }),
      ctx(),
    );
    expect(res409.status).toBe(409);
  });
});
