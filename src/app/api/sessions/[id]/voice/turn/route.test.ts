import { beforeEach, describe, expect, it, vi } from 'vitest';

const sessionFindUniqueMock = vi.fn();
const sessionUpdateMock = vi.fn();
const messageCreateMock = vi.fn();
const transactionMock = vi.fn();
const enqueueReportJobMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'test@example.com' }),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      findUnique: sessionFindUniqueMock,
      update: sessionUpdateMock,
    },
    message: {
      create: messageCreateMock,
    },
    $transaction: transactionMock,
  },
}));

vi.mock('@/lib/evaluator', () => ({
  enqueueReportJob: enqueueReportJobMock,
  processReportJob: vi.fn().mockResolvedValue(undefined),
}));

const { POST } = await import('./route');

describe('POST /api/sessions/[id]/voice/turn (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects invalid JSON body with 400', async () => {
    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice/turn', {
        method: 'POST',
        body: 'invalid-json',
      }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid JSON request body');
  });

  it('returns 404 when session does not exist', async () => {
    sessionFindUniqueMock.mockResolvedValue(null);

    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userContent: 'My answer' }),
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
      new Request('http://localhost/api/sessions/sess-1/voice/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userContent: 'My answer' }),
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
    });

    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userContent: 'My answer' }),
      }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('Session is not active');
  });

  it('persists user and assistant messages without invoking LLM', async () => {
    const mockSession = {
      id: 'sess-1',
      userId: 'user-1',
      status: 'ACTIVE',
      config: {
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        difficulty: 3,
        practice: false,
        turnCap: 16,
      },
      state: {
        phase: 'ANSWERING',
        turnCount: 0,
        questionIndex: 0,
        currentQuestion: {
          id: 'q1',
          conceptId: 'cache-invalidation',
          prompt: 'Question?',
        },
        askedQuestionIds: ['q1'],
        config: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
          difficulty: 3,
          practice: false,
          turnCap: 16,
        },
      },
      messages: [],
    };

    sessionFindUniqueMock.mockResolvedValue(mockSession);
    transactionMock.mockResolvedValue([
      { id: 'msg-user', role: 'USER' },
      { id: 'msg-asst', role: 'ASSISTANT' },
      { ...mockSession, status: 'ACTIVE' },
    ]);

    const res = await POST(
      new Request('http://localhost/api/sessions/sess-1/voice/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userContent: 'Cache invalidation via pubsub',
          interviewerContent: 'What happens if a broker fails?',
        }),
      }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.isCompleted).toBe(false);
    expect(body.userMessageId).toBe('msg-user');
    expect(body.interviewerMessageId).toBe('msg-asst');
    expect(transactionMock).toHaveBeenCalledTimes(1);
    expect(enqueueReportJobMock).not.toHaveBeenCalled();
  });
});
