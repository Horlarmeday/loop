import Anthropic, { APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import type { Message } from '@anthropic-ai/sdk/resources/messages';
import {
  ModelResponseError,
  ModelUnavailableError,
  type GenerateOptions,
  type LanguageModel,
  type TokenUsage,
} from '../types';

const PROVIDER = 'anthropic';
const DEFAULT_MAX_TOKENS = 4096;

function toUnavailable(error: unknown, model: string): never {
  if (
    error instanceof APIUserAbortError ||
    (error instanceof Error && error.name === 'AbortError')
  ) {
    throw error;
  }

  if (error instanceof APIError) {
    const quotaExhausted = error.status === 429;
    const retryHeader = error.headers?.get?.('retry-after');
    const parsedRetry = retryHeader ? parseInt(retryHeader, 10) : undefined;
    const retryAfterSeconds =
      parsedRetry !== undefined && Number.isFinite(parsedRetry)
        ? parsedRetry
        : undefined;

    throw new ModelUnavailableError(
      quotaExhausted
        ? `${PROVIDER}/${model} quota exhausted`
        : `${PROVIDER}/${model} is unavailable (HTTP ${error.status ?? 'unknown'})`,
      {
        provider: PROVIDER,
        model,
        status: error.status,
        quotaExhausted,
        retryAfterSeconds,
      },
    );
  }

  throw error;
}

function apiKey(): string {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new Error('ANTHROPIC_API_KEY is not set');
  }
  return key;
}

function toUsage(usage: Message['usage'] | undefined | null): TokenUsage {
  if (!usage) {
    return { tokensIn: 0, tokensOut: 0 };
  }
  return {
    tokensIn: usage.input_tokens ?? 0,
    tokensOut: usage.output_tokens ?? 0,
  };
}

function assertUsableText(
  text: string,
  stopReason: string | null | undefined,
  model: string,
  usage: TokenUsage | null,
): string {
  if (text && text.trim().length > 0) {
    return text;
  }

  throw new ModelResponseError(
    `${PROVIDER}/${model} returned no text (stopReason: ${stopReason ?? 'unknown'})`,
    {
      provider: PROVIDER,
      model,
      finishReason: stopReason ?? undefined,
      usage,
    },
  );
}

export function createAnthropicModel(model: string): LanguageModel {
  const client = () => new Anthropic({ apiKey: apiKey() });

  return {
    provider: PROVIDER,
    model,

    async generate(opts: GenerateOptions) {
      const messages = opts.messages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

      const response = await client()
        .messages.create(
          {
            model,
            max_tokens: DEFAULT_MAX_TOKENS,
            system: opts.system,
            messages,
            temperature: opts.temperature ?? 0,
          },
          { signal: opts.signal },
        )
        .catch((error: unknown) => toUnavailable(error, model));

      const usage = toUsage(response.usage);
      const text = response.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('');

      return {
        text: assertUsableText(text, response.stop_reason, model, usage),
        usage,
      };
    },

    async *stream(opts: GenerateOptions) {
      const messages = opts.messages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

      const stream = client().messages.stream(
        {
          model,
          max_tokens: DEFAULT_MAX_TOKENS,
          system: opts.system,
          messages,
          temperature: opts.temperature ?? 0,
        },
        { signal: opts.signal },
      );

      let sawText = false;
      let usage: TokenUsage | null = null;

      try {
        for await (const event of stream) {
          if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta'
          ) {
            const chunk = event.delta.text;
            if (chunk) {
              sawText = true;
              yield chunk;
            }
          }
        }
      } catch (error) {
        toUnavailable(error, model);
      }

      const finalMessage = await stream.finalMessage().catch(() => undefined);
      if (finalMessage) {
        usage = toUsage(finalMessage.usage);
      }

      if (!sawText) {
        assertUsableText('', finalMessage?.stop_reason, model, usage);
      }

      return usage;
    },
  };
}
