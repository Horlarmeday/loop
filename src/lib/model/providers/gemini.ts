import { ApiError, GoogleGenAI } from '@google/genai';
import type { GenerateContentResponse } from '@google/genai';
import {
  ModelResponseError,
  ModelUnavailableError,
  type GenerateOptions,
  type LanguageModel,
  type TokenUsage,
} from '../types';

const PROVIDER = 'gemini';

const RETRY_DELAY_PATTERN = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/;

/**
 * ! The SDK reports quota and overload as a bare ApiError carrying only a
 * ! status and a JSON message blob. Translating it here keeps callers on the
 * ! right side of the vendor-SDK boundary and preserves the provider's own
 * ! retry hint, which would otherwise be masked as a generic failure.
 */
function toUnavailable(error: unknown, model: string): never {
  if (!(error instanceof ApiError)) {
    throw error;
  }

  const retryMatch = RETRY_DELAY_PATTERN.exec(error.message);
  const quotaExhausted = error.status === 429;

  throw new ModelUnavailableError(
    quotaExhausted
      ? `${PROVIDER}/${model} quota exhausted`
      : `${PROVIDER}/${model} is unavailable (HTTP ${error.status})`,
    {
      provider: PROVIDER,
      model,
      status: error.status,
      quotaExhausted,
      retryAfterSeconds: retryMatch
        ? Math.ceil(Number(retryMatch[1]))
        : undefined,
    },
  );
}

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
  usage: TokenUsage | null,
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
    { provider: PROVIDER, model, finishReason, blockReason, usage },
  );
}

export function createGeminiModel(model: string): LanguageModel {
  const client = () => new GoogleGenAI({ apiKey: apiKey() });

  return {
    provider: PROVIDER,
    model,

    async generate(opts) {
      const response = await client()
        .models.generateContent({
          model,
          contents: toContents(opts.messages),
          config: toConfig(opts),
        })
        .catch((error: unknown) => toUnavailable(error, model));
      const usage = toUsage(response.usageMetadata);
      return {
        text: assertUsableText(response.text, response, model, usage),
        usage,
      };
    },

    async *stream(opts) {
      const response = await client()
        .models.generateContentStream({
          model,
          contents: toContents(opts.messages),
          config: toConfig(opts),
        })
        .catch((error: unknown) => toUnavailable(error, model));
      let usage: TokenUsage | null = null;
      let last: GenerateContentResponse | undefined;
      let sawText = false;
      let done = false;
      let failed = false;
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
        done = true;
      } catch (error) {
        failed = true;
        throw error;
      } finally {
        if (!usage && last?.usageMetadata) {
          usage = toUsage(last.usageMetadata);
        }
        if (!done && !failed) {
          // ! Returning from finally is what carries usage out of a consumer
          // ! break: iterator.return() otherwise forces the completion value.
          // ! Guarded by `failed` so a thrown error is never swallowed.
          return usage;
        }
      }
      if (!sawText && last) {
        assertUsableText(undefined, last, model, usage);
      }
      return usage;
    },
  };
}
