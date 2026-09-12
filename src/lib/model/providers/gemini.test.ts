import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateContent = vi.fn();
const generateContentStream = vi.fn();

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent, generateContentStream };
  },
}));

const { createGeminiModel } = await import('./gemini');
const { ModelResponseError } = await import('../types');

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
    await model.generate(OPTS);
    expect(model.lastUsage()).toEqual({ tokensIn: 44, tokensOut: 126 });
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
    await expect(model.generate(OPTS)).rejects.toThrow(/MAX_TOKENS/);
    expect(model.lastUsage()).toEqual({ tokensIn: 10, tokensOut: 500 });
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
    for await (const t of model.stream(OPTS)) out.push(t);
    expect(out.join('')).toBe('ab');
    expect(model.lastUsage()).toEqual({ tokensIn: 5, tokensOut: 10 });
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
    await iterator.return?.();
    expect(model.lastUsage()).toEqual({ tokensIn: 5, tokensOut: 1 });
  });

  it('throws when the stream yields no text at all', async () => {
    chunks([{ candidates: [{ finishReason: 'SAFETY' }] }]);
    const model = createGeminiModel('gemini-3.8-flash');
    await expect(async () => {
      for await (const t of model.stream(OPTS)) expect(t).toBeDefined();
    }).rejects.toThrow(/SAFETY/);
  });
});
