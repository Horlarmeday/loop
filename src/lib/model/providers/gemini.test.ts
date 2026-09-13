import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateContent = vi.fn();
const generateContentStream = vi.fn();

class FakeApiError extends Error {
  status: number;

  constructor(options: { message: string; status: number }) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
  }
}

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent, generateContentStream };
  },
  ApiError: FakeApiError,
}));

const { createGeminiModel } = await import('./gemini');
const { ModelResponseError, ModelUnavailableError } = await import('../types');

const OPTS = {
  system: 's',
  messages: [{ role: 'user' as const, content: 'q' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.GEMINI_API_KEY = 'test-key';
});

describe('generate', () => {
  it('adds thinking tokens to tokensOut', async () => {
    generateContent.mockResolvedValue({
      text: 'hi',
      usageMetadata: {
        promptTokenCount: 44,
        candidatesTokenCount: 26,
        thoughtsTokenCount: 100,
      },
    });
    const model = createGeminiModel('gemini-3.8-flash');
    const { text, usage } = await model.generate(OPTS);
    expect(text).toBe('hi');
    expect(usage).toEqual({ tokensIn: 44, tokensOut: 126 });
  });

  it('throws instead of returning empty text when the prompt is blocked', async () => {
    generateContent.mockResolvedValue({
      text: undefined,
      promptFeedback: { blockReason: 'SAFETY' },
      usageMetadata: { promptTokenCount: 10 },
    });
    const model = createGeminiModel('gemini-3.8-flash');
    await expect(model.generate(OPTS)).rejects.toThrow(ModelResponseError);
    await expect(model.generate(OPTS)).rejects.toThrow(/SAFETY/);
  });

  it('throws naming MAX_TOKENS when thinking consumed the budget', async () => {
    generateContent.mockResolvedValue({
      text: undefined,
      candidates: [{ finishReason: 'MAX_TOKENS' }],
      usageMetadata: { promptTokenCount: 10, thoughtsTokenCount: 500 },
    });
    const model = createGeminiModel('gemini-3.8-flash');
    const error = await model.generate(OPTS).catch((e) => e);
    expect(error).toBeInstanceOf(ModelResponseError);
    expect(error.message).toMatch(/MAX_TOKENS/);
    expect(error.usage).toEqual({ tokensIn: 10, tokensOut: 500 });
  });
});

describe('stream', () => {
  function chunks(list: unknown[]) {
    generateContentStream.mockResolvedValue({
      async *[Symbol.asyncIterator]() {
        for (const c of list) yield c;
      },
    });
  }

  it('records usage from the final chunk', async () => {
    chunks([
      { text: 'a' },
      {
        text: 'b',
        usageMetadata: {
          promptTokenCount: 5,
          candidatesTokenCount: 3,
          thoughtsTokenCount: 7,
        },
      },
    ]);
    const model = createGeminiModel('gemini-3.8-flash');
    const out: string[] = [];
    const iterator = model.stream(OPTS);
    let next = await iterator.next();
    while (!next.done) {
      out.push(next.value);
      next = await iterator.next();
    }
    expect(out.join('')).toBe('ab');
    expect(next.value).toEqual({ tokensIn: 5, tokensOut: 10 });
  });

  it('retains usage seen before an early consumer break', async () => {
    chunks([
      {
        text: 'a',
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1 },
      },
      { text: 'b' },
    ]);
    const model = createGeminiModel('gemini-3.8-flash');
    const iterator = model.stream(OPTS)[Symbol.asyncIterator]();
    await iterator.next();
    const ended = await iterator.return?.(null);
    expect(ended?.value).toEqual({ tokensIn: 5, tokensOut: 1 });
  });

  it('throws when the stream yields no text at all', async () => {
    chunks([{ candidates: [{ finishReason: 'SAFETY' }] }]);
    const model = createGeminiModel('gemini-3.8-flash');
    await expect(async () => {
      for await (const t of model.stream(OPTS)) expect(t).toBeDefined();
    }).rejects.toThrow(/SAFETY/);
  });

  it('propagates an upstream error instead of ending the stream quietly', async () => {
    generateContentStream.mockResolvedValue({
      async *[Symbol.asyncIterator]() {
        yield { text: 'a' };
        throw new Error('upstream exploded');
      },
    });
    const model = createGeminiModel('gemini-3.8-flash');
    await expect(async () => {
      for await (const chunk of model.stream(OPTS)) expect(chunk).toBeDefined();
    }).rejects.toThrow(/upstream exploded/);
  });
});

describe('provider availability', () => {
  // Payload shape taken from a real free-tier 429 observed end to end.
  const QUOTA_MESSAGE = JSON.stringify({
    error: {
      code: 429,
      message: 'You exceeded your current quota',
      status: 'RESOURCE_EXHAUSTED',
      details: [
        {
          '@type': 'type.googleapis.com/google.rpc.RetryInfo',
          retryDelay: '42.436976476s',
        },
      ],
    },
  });

  it('translates a quota error into a retryable ModelUnavailableError', async () => {
    generateContent.mockRejectedValue(
      new FakeApiError({ message: QUOTA_MESSAGE, status: 429 }),
    );
    const model = createGeminiModel('gemini-3.8-flash');

    await expect(model.generate(OPTS)).rejects.toThrowError(
      ModelUnavailableError,
    );

    await model.generate(OPTS).catch((error: unknown) => {
      const unavailable = error as InstanceType<typeof ModelUnavailableError>;
      expect(unavailable.quotaExhausted).toBe(true);
      expect(unavailable.status).toBe(429);
      expect(unavailable.retryAfterSeconds).toBe(43);
      expect(unavailable.provider).toBe('gemini');
    });
  });

  it('marks an overloaded provider unavailable without claiming quota', async () => {
    generateContent.mockRejectedValue(
      new FakeApiError({
        message: '{"error":{"code":503,"status":"UNAVAILABLE"}}',
        status: 503,
      }),
    );
    const model = createGeminiModel('gemini-3.8-flash');

    await model.generate(OPTS).catch((error: unknown) => {
      const unavailable = error as InstanceType<typeof ModelUnavailableError>;
      expect(unavailable).toBeInstanceOf(ModelUnavailableError);
      expect(unavailable.quotaExhausted).toBe(false);
      expect(unavailable.retryAfterSeconds).toBeUndefined();
    });
  });

  it('rethrows a non-ApiError untouched rather than mislabelling it', async () => {
    generateContent.mockRejectedValue(new TypeError('fetch failed'));
    const model = createGeminiModel('gemini-3.8-flash');

    await expect(model.generate(OPTS)).rejects.toThrowError(TypeError);
  });

  it('translates a quota error raised while opening a stream', async () => {
    generateContentStream.mockRejectedValue(
      new FakeApiError({ message: QUOTA_MESSAGE, status: 429 }),
    );
    const model = createGeminiModel('gemini-3.8-flash');

    await expect(async () => {
      for await (const chunk of model.stream(OPTS)) expect(chunk).toBeDefined();
    }).rejects.toThrowError(ModelUnavailableError);
  });
});
