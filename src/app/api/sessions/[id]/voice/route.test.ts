import { beforeEach, describe, expect, it, vi } from 'vitest';

const sessionFindUniqueMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'test@example.com' }),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      findUnique: sessionFindUniqueMock,
      update: vi.fn().mockResolvedValue({}),
    },
  },
}));

const { POST } = await import('./route');

describe('POST /api/sessions/[id]/voice (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 404 when session does not exist', async () => {
    sessionFindUniqueMock.mockResolvedValue(null);

    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice', {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('Session not found');
  });

  it('returns 403 when session belongs to a different user', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      id: 'sess-1',
      userId: 'other-user',
      status: 'ACTIVE',
    });

    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice', {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Forbidden');
  });

  it('returns 409 when session is not ACTIVE', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      id: 'sess-1',
      userId: 'user-1',
      status: 'COMPLETED',
      config: {
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        difficulty: 3,
        practice: false,
      },
      messages: [],
    });

    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice', {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('Session is not active');
  });

  it('returns 200 with system prompt and voice for active session', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      id: 'sess-1',
      userId: 'user-1',
      status: 'ACTIVE',
      config: {
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        difficulty: 3,
        practice: false,
      },
      state: null,
      messages: [
        {
          id: 'm1',
          role: 'ASSISTANT',
          content: 'Design a scalable notification system.',
          createdAt: new Date(),
        },
      ],
    });

    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice', {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sessionId).toBe('sess-1');
    expect(body.voice).toBe('Puck');
    expect(body.systemPrompt).toContain(
      'You are a senior fullstack engineering interviewer',
    );
  });
});
