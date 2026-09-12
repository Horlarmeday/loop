import { GoogleGenAI } from '@google/genai';
import type { GenerateContentResponse } from '@google/genai';
import {
  ModelResponseError,
  type GenerateOptions,
  type LanguageModel,
  type TokenUsage,
} from '../types';

const PROVIDER = 'gemini';

function apiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error('GEMINI_API_KEY is not set');
  }
  return key;
}

function toContents(messages: GenerateOptions['messages']) {
  return messages.map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: message.content }],
  }));
}

function toConfig(opts: GenerateOptions) {
  return {
    systemInstruction: opts.system,
    temperature: opts.temperature,
    abortSignal: opts.signal,
    ...(opts.schema
      ? {
          responseMimeType: 'application/json',
          responseJsonSchema: opts.schema,
        }
      : {}),
  };
}

function toUsage(
  metadata: GenerateContentResponse['usageMetadata'],
): TokenUsage {
  return {
    tokensIn: metadata?.promptTokenCount ?? 0,
    tokensOut:
      (metadata?.candidatesTokenCount ?? 0) +
      (metadata?.thoughtsTokenCount ?? 0),
  };
}

function assertUsableText(
  text: string | undefined,
  response: GenerateContentResponse,
  model: string,
): string {
  if (text) {
    return text;
  }
  const finishReason = response.candidates?.[0]?.finishReason;
  const blockReason = response.promptFeedback?.blockReason;
  const detail =
    response.promptFeedback?.blockReasonMessage ??
    blockReason ??
    finishReason ??
    'no candidates were returned';
  throw new ModelResponseError(
    `${PROVIDER}/${model} returned no text (${detail})`,
    { provider: PROVIDER, model, finishReason, blockReason },
  );
}

export function createGeminiModel(model: string): LanguageModel {
  let usage: TokenUsage | null = null;

  const client = () => new GoogleGenAI({ apiKey: apiKey() });

  return {
    provider: PROVIDER,
    model,

    async generate(opts) {
      usage = null;
      const response = await client().models.generateContent({
        model,
        contents: toContents(opts.messages),
        config: toConfig(opts),
      });
      usage = toUsage(response.usageMetadata);
      return assertUsableText(response.text, response, model);
    },

    async *stream(opts) {
      usage = null;
      const response = await client().models.generateContentStream({
        model,
        contents: toContents(opts.messages),
        config: toConfig(opts),
      });
      let last: GenerateContentResponse | undefined;
      let sawText = false;
      try {
        for await (const chunk of response) {
          last = chunk;
          if (chunk.usageMetadata) {
            usage = toUsage(chunk.usageMetadata);
          }
          const text = chunk.text;
          if (text) {
            sawText = true;
            yield text;
          }
        }
      } finally {
        if (!usage && last?.usageMetadata) {
          usage = toUsage(last.usageMetadata);
        }
      }
      if (!sawText && last) {
        assertUsableText(undefined, last, model);
      }
    },

    lastUsage() {
      return usage;
    },
  };
}
