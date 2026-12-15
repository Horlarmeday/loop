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
    },
  },
}));

const { POST } = await import('./route');

const validSession = {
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
  messages: [],
};

function makeRequest(body: unknown) {
  return new Request('http://localhost/api/sessions/sess-1/voice/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/sessions/[id]/voice/tts (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('returns 400 on invalid JSON or empty text', async () => {
    const badJsonRes = await POST(makeRequest('{bad-json'), {
      params: Promise.resolve({ id: 'sess-1' }),
    });
    expect(badJsonRes.status).toBe(400);

    const emptyTextRes = await POST(makeRequest({ text: '   ' }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });
    expect(emptyTextRes.status).toBe(400);
  });

  it('returns 404 when session is missing and 403 when owned by another user', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(null);
    const missingRes = await POST(makeRequest({ text: 'Hello' }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });
    expect(missingRes.status).toBe(404);

    sessionFindUniqueMock.mockResolvedValueOnce({
      ...validSession,
      userId: 'other-user',
    });
    const forbiddenRes = await POST(makeRequest({ text: 'Hello' }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });
    expect(forbiddenRes.status).toBe(403);
  });

  it('returns 503 with fallbackToBrowserTts when ELEVENLABS_API_KEY is missing', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(validSession);
    delete process.env.ELEVENLABS_API_KEY;

    const res = await POST(makeRequest({ text: 'Explain caching.' }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.fallbackToBrowserTts).toBe(true);
  });

  it('returns 429 with fallbackToBrowserTts when ElevenLabs quota is exhausted', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(validSession);
    vi.stubEnv('ELEVENLABS_API_KEY', 'el-secret-key');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response('Quota exceeded', { status: 429 })),
    );

    const res = await POST(makeRequest({ text: 'Explain caching.' }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.fallbackToBrowserTts).toBe(true);
  });

  it('proxies audio/mpeg bytes from ElevenLabs using xi-api-key and eleven_flash_v2_5', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(validSession);
    vi.stubEnv('ELEVENLABS_API_KEY', 'el-secret-key');

    const audioPayload = new Uint8Array([0x49, 0x44, 0x33, 0x04]);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(audioPayload, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(
      makeRequest({ text: 'Tell me about write-through caching.' }),
      {
        params: Promise.resolve({ id: 'sess-1' }),
      },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('audio/mpeg');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(bytes)).toEqual([0x49, 0x44, 0x33, 0x04]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain(
      'https://api.elevenlabs.io/v1/text-to-speech/',
    );
    expect(init.headers['xi-api-key']).toBe('el-secret-key');
    expect(JSON.parse(init.body)).toEqual({
      text: 'Tell me about write-through caching.',
      model_id: 'eleven_flash_v2_5',
    });
  });
});
