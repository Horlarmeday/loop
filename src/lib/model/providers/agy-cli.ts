import {
  ModelResponseError,
  ModelUnavailableError,
  type GenerateOptions,
  type LanguageModel,
  type TokenUsage,
} from '../types';
import { formatMessagesForCli, spawnCli, stripEnvKeys } from './cli-utils';

const PROVIDER = 'agy-cli';

interface AgyCliUsage {
  input_tokens?: number;
  output_tokens?: number;
  thinking_tokens?: number;
  cache_read_tokens?: number;
  total_tokens?: number;
}

interface AgyCliJsonEnvelope {
  conversation_id?: string;
  status?: string;
  response?: unknown;
  structured_output?: unknown;
  error?: unknown;
  finished_reason?: string | null;
  usage?: AgyCliUsage | null;
}

function toUsage(usage: AgyCliUsage | null | undefined): TokenUsage | null {
  if (!usage) return null;
  return {
    tokensIn: usage.input_tokens ?? 0,
    tokensOut: (usage.output_tokens ?? 0) + (usage.thinking_tokens ?? 0),
  };
}

function parseEnvelope(stdout: string): AgyCliJsonEnvelope | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed) as AgyCliJsonEnvelope;
  } catch {
    // On errors, agy may print a human-readable `error: ...` line before the JSON envelope.
    const lines = trimmed.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const candidate = lines[i].trim();
      if (candidate.startsWith('{')) {
        try {
          return JSON.parse(candidate) as AgyCliJsonEnvelope;
        } catch {
          return null;
        }
      }
    }
    return null;
  }
}

function buildUnavailableError(
  detail: string,
  model: string,
): ModelUnavailableError {
  const lower = detail.toLowerCase();
  const quotaExhausted =
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('overloaded');

  const isAuthError =
    lower.includes('login') ||
    lower.includes('not authenticated') ||
    lower.includes('not logged in') ||
    lower.includes('unauthenticated') ||
    lower.includes('credentials');

  const message = isAuthError
    ? `${PROVIDER}/${model} is not authenticated (${detail}). Run 'agy login' once in your terminal.`
    : quotaExhausted
      ? `${PROVIDER}/${model} quota exhausted (${detail})`
      : `${PROVIDER}/${model} CLI failed (${detail})`;

  return new ModelUnavailableError(message, {
    provider: PROVIDER,
    model,
    status: quotaExhausted ? 429 : undefined,
    quotaExhausted,
  });
}

export function createAgyCliModel(model: string): LanguageModel {
  const command = process.env.AGY_CLI_PATH || 'agy';

  return {
    provider: PROVIDER,
    model,

    async generate(opts: GenerateOptions) {
      const prompt = formatMessagesForCli(opts.messages, {
        system: opts.system,
        includeSystem: true,
      });

      const args = ['--output-format', 'json', '--disable-slash-commands'];

      if (model && model !== 'default') {
        args.push('--model', model);
      }

      if (opts.schema) {
        args.push('--json-schema', JSON.stringify(opts.schema));
      }

      // ! Pass prompt via `--print=<prompt>` so multiline text or prompts
      // ! beginning with `-` are never misinterpreted as extra CLI flags.
      args.push(`--print=${prompt}`);

      // ! Strip provider API keys and run in tmpdir so agy uses the user's
      // ! local subscription login rather than loading repo `.env` keys.
      const env = stripEnvKeys(process.env, [
        'GEMINI_API_KEY',
        'GOOGLE_API_KEY',
        'ANTHROPIC_API_KEY',
      ]);

      const { stdout, stderr, exitCode } = await spawnCli({
        command,
        args,
        stdin: '',
        env,
        signal: opts.signal,
        provider: PROVIDER,
        model,
      });

      const envelope = parseEnvelope(stdout);
      const usage = toUsage(envelope?.usage);

      if (exitCode !== 0 || envelope?.status === 'ERROR') {
        const envelopeError =
          typeof envelope?.error === 'string' ? envelope.error.trim() : '';
        const detail =
          envelopeError ||
          stderr.trim() ||
          stdout.trim() ||
          `exit code ${exitCode ?? 'unknown'}`;
        throw buildUnavailableError(detail, model);
      }

      let text = '';
      if (opts.schema && envelope?.structured_output !== undefined) {
        text = JSON.stringify(envelope.structured_output);
      } else if (
        typeof envelope?.response === 'string' &&
        envelope.response.trim().length > 0
      ) {
        text = envelope.response.trim();
      } else if (envelope?.structured_output !== undefined) {
        text = JSON.stringify(envelope.structured_output);
      }

      if (!text) {
        const finishReason = envelope?.finished_reason ?? undefined;
        throw new ModelResponseError(
          `${PROVIDER}/${model} returned no text (finishReason: ${finishReason ?? 'unknown'})`,
          {
            provider: PROVIDER,
            model,
            finishReason,
            usage,
          },
        );
      }

      return { text, usage };
    },

    async *stream(opts: GenerateOptions) {
      const result = await this.generate(opts);
      yield result.text;
      return result.usage;
    },
  };
}
