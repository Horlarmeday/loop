import { beforeEach, describe, expect, it, vi } from 'vitest';

const messagesCreate = vi.fn();
const messagesStream = vi.fn();

class FakeAPIError extends Error {
  status?: number;
  headers: Headers;

  constructor(
    status: number | undefined,
    message: string,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'APIError';
    this.status = status;
    this.headers = new Headers(headers ?? {});
  }
}

class FakeAPIUserAbortError extends FakeAPIError {
  constructor(message = 'Request was aborted.') {
    super(undefined, message);
    this.name = 'APIUserAbortError';
  }
}

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: messagesCreate,
      stream: messagesStream,
    };
  },
  APIError: FakeAPIError,
  APIUserAbortError: FakeAPIUserAbortError,
}));

const { createAnthropicModel } = await import('./anthropic');
const { ModelResponseError, ModelUnavailableError } = await import('../types');

const OPTS = {
  system: 'system instruction',
  messages: [{ role: 'user' as const, content: 'eval prompt' }],
  temperature: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ANTHROPIC_API_KEY = 'test-anthropic-key';
});

describe('Anthropic Provider (Tier-1)', () => {
  describe('generate', () => {
    it('returns text and mapped token usage on success', async () => {
      messagesCreate.mockResolvedValue({
        content: [{ type: 'text', text: '{"overall": 8}' }],
        usage: {
          input_tokens: 120,
          output_tokens: 45,
        },
        stop_reason: 'end_turn',
      });

      const model = createAnthropicModel('claude-opus-5');
      const { text, usage } = await model.generate(OPTS);

      expect(text).toBe('{"overall": 8}');
      expect(usage).toEqual({ tokensIn: 120, tokensOut: 45 });
      expect(messagesCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'claude-opus-5',
          system: 'system instruction',
          temperature: 0,
          messages: [{ role: 'user', content: 'eval prompt' }],
        }),
        expect.any(Object),
      );
    });

    it('throws ModelResponseError when response contains no text', async () => {
      messagesCreate.mockResolvedValue({
        content: [],
        usage: { input_tokens: 10, output_tokens: 0 },
        stop_reason: 'refusal',
      });

      const model = createAnthropicModel('claude-opus-5');
      await expect(model.generate(OPTS)).rejects.toThrow(ModelResponseError);
    });

    it('translates 429 APIError to ModelUnavailableError with quotaExhausted=true', async () => {
      messagesCreate.mockRejectedValue(
        new FakeAPIError(429, 'rate limit exceeded', { 'retry-after': '30' }),
      );

      const model = createAnthropicModel('claude-opus-5');
      const error = await model.generate(OPTS).catch((e) => e);

      expect(error).toBeInstanceOf(ModelUnavailableError);
      expect(error.quotaExhausted).toBe(true);
      expect(error.status).toBe(429);
      expect(error.retryAfterSeconds).toBe(30);
    });

    it('translates 529 overloaded APIError to ModelUnavailableError', async () => {
      messagesCreate.mockRejectedValue(
        new FakeAPIError(529, 'overloaded_error'),
      );

      const model = createAnthropicModel('claude-opus-5');
      const error = await model.generate(OPTS).catch((e) => e);

      expect(error).toBeInstanceOf(ModelUnavailableError);
      expect(error.quotaExhausted).toBe(false);
      expect(error.status).toBe(529);
    });

    it('rethrows APIUserAbortError as-is without converting to ModelUnavailableError', async () => {
      messagesCreate.mockRejectedValue(new FakeAPIUserAbortError());

      const model = createAnthropicModel('claude-opus-5');
      await expect(model.generate(OPTS)).rejects.toThrow(
        'Request was aborted.',
      );
    });

    it('throws error if ANTHROPIC_API_KEY is not set', async () => {
      delete process.env.ANTHROPIC_API_KEY;
      const model = createAnthropicModel('claude-opus-5');

      await expect(model.generate(OPTS)).rejects.toThrow(
        /ANTHROPIC_API_KEY is not set/,
      );
    });
  });

  describe('stream', () => {
    it('yields delta chunks and returns final token usage', async () => {
      const mockStream = {
        async *[Symbol.asyncIterator]() {
          yield {
            type: 'content_block_delta',
            delta: { type: 'text_delta', text: 'chunk1' },
          };
          yield {
            type: 'content_block_delta',
            delta: { type: 'text_delta', text: 'chunk2' },
          };
        },
        finalMessage: vi.fn().mockResolvedValue({
          usage: { input_tokens: 50, output_tokens: 25 },
          stop_reason: 'end_turn',
        }),
      };
      messagesStream.mockReturnValue(mockStream);

      const model = createAnthropicModel('claude-opus-5');
      const chunks: string[] = [];
      const iterator = model.stream(OPTS);

      let step = await iterator.next();
      while (!step.done) {
        chunks.push(step.value);
        step = await iterator.next();
      }

      expect(chunks).toEqual(['chunk1', 'chunk2']);
      expect(step.value).toEqual({ tokensIn: 50, tokensOut: 25 });
    });
  });
});
