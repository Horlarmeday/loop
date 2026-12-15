import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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
    expect(body.provider).toBe('gemini');
    expect(body.systemPrompt).toContain(
      'You are a senior fullstack engineering interviewer',
    );
  });

  it('returns elevenlabs hybrid config without leaking ELEVENLABS_API_KEY when VOICE_PROVIDER=elevenlabs', async () => {
    vi.stubEnv('VOICE_PROVIDER', 'elevenlabs');
    vi.stubEnv('ELEVENLABS_API_KEY', 'el-secret-do-not-leak');
    vi.stubEnv('ELEVENLABS_VOICE_ID', 'custom-voice-id');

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

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.provider).toBe('elevenlabs');
    expect(body.voice).toBe('custom-voice-id');
    expect(body.turnUrl).toBe('/api/sessions/sess-1/messages');
    expect(body.ttsUrl).toBe('/api/sessions/sess-1/voice/tts');
    expect(body.ttsAvailable).toBe(true);
    expect(body.initialPrompt).toBeTruthy();
    expect(body.apiKey).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('el-secret-do-not-leak');
  });

  it('auto-selects elevenlabs when GEMINI_API_KEY is unset and ELEVENLABS_API_KEY is set', async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.VOICE_PROVIDER;
    vi.stubEnv('ELEVENLABS_API_KEY', 'el-secret');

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

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.provider).toBe('elevenlabs');
  });
});
