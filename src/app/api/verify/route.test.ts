import { beforeEach, describe, expect, it, vi } from 'vitest';

const generate = vi.fn();
const sessionUpdate = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      create: vi.fn().mockResolvedValue({ id: 'session-1' }),
      update: sessionUpdate,
    },
    message: {
      create: vi
        .fn()
        .mockImplementation(async ({ data }) => ({ id: 'message-1', ...data })),
    },
  },
}));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
}));

vi.mock('@/lib/model', () => ({
  getModel: () => ({
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    generate,
  }),
}));

const { POST } = await import('./route');
const { ModelResponseError } = await import('@/lib/model/types');

function post(init?: RequestInit) {
  return POST(
    new Request('http://localhost/api/verify', {
      method: 'POST',
      ...init,
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionUpdate.mockResolvedValue({});
  generate.mockResolvedValue({
    text: 'an opening question',
    usage: { tokensIn: 1, tokensOut: 2 },
  });
});

describe('cancellation', () => {
  it('hands the provider a signal that a client disconnect aborts', async () => {
    const controller = new AbortController();
    let seen: AbortSignal | undefined;
    generate.mockImplementation(async (opts) => {
      seen = opts.signal;
      return { text: 'ok', usage: null };
    });

    await post({ signal: controller.signal });
    expect(seen).toBeInstanceOf(AbortSignal);
    expect(seen?.aborted).toBe(false);

    controller.abort();
    expect(seen?.aborted).toBe(true);
  });

  it('marks the session FAILED when the call is aborted', async () => {
    generate.mockRejectedValue(
      Object.assign(new Error('aborted'), { name: 'TimeoutError' }),
    );

    const response = await post();
    expect(response.status).toBe(502);
    expect(sessionUpdate.mock.calls[0][0].data.status).toBe('FAILED');
  });
});

describe('token accounting', () => {
  it('persists the usage returned by the call that produced the text', async () => {
    generate.mockResolvedValue({
      text: 'an opening question',
      usage: { tokensIn: 44, tokensOut: 126 },
    });

    const body = await (await post()).json();
    expect(body.tokensIn).toBe(44);
    expect(body.tokensOut).toBe(126);
  });

  it('records null tokens when the provider reports no usage', async () => {
    generate.mockResolvedValue({ text: 'an opening question', usage: null });

    const body = await (await post()).json();
    expect(body.tokensIn).toBeNull();
    expect(body.tokensOut).toBeNull();
  });
});

describe('error responses', () => {
  it('does not echo infrastructure error text to the client', async () => {
    generate.mockRejectedValue(
      new Error('connect ECONNREFUSED 127.0.0.1:5432 password=s3cr3t'),
    );

    const body = await (await post()).json();
    expect(body.error).toBe('model request failed');
    expect(JSON.stringify(body)).not.toContain('s3cr3t');
    expect(JSON.stringify(body)).not.toContain('5432');
  });

  it('surfaces the structured fields of a ModelResponseError', async () => {
    generate.mockRejectedValue(
      new ModelResponseError(
        'gemini/gemini-3.8-flash returned no text (SAFETY)',
        {
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          blockReason: 'SAFETY',
        },
      ),
    );

    const body = await (await post()).json();
    expect(body.error).toMatch(/SAFETY/);
    expect(body.blockReason).toBe('SAFETY');
    expect(body.provider).toBe('gemini');
  });
});
