import {
  ModelResponseError,
  ModelUnavailableError,
  type GenerateOptions,
  type LanguageModel,
  type TokenUsage,
} from '../types';
import { formatMessagesForCli, spawnCli, stripEnvKeys } from './cli-utils';

const PROVIDER = 'claude-cli';

interface ClaudeCliUsage {
  input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  output_tokens?: number;
}

interface ClaudeCliJsonEnvelope {
  result?: unknown;
  structured_output?: unknown;
  is_error?: boolean;
  stop_reason?: string | null;
  subtype?: string | null;
  usage?: ClaudeCliUsage | null;
  api_error_status?: number | null;
}

function toUsage(usage: ClaudeCliUsage | null | undefined): TokenUsage | null {
  if (!usage) return null;
  const tokensIn =
    (usage.input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0);
  const tokensOut = usage.output_tokens ?? 0;
  return { tokensIn, tokensOut };
}

function buildUnavailableError(
  detail: string,
  model: string,
  status?: number | null,
): ModelUnavailableError {
  const lower = detail.toLowerCase();
  const quotaExhausted =
    status === 429 ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('quota') ||
    lower.includes('usage limit') ||
    lower.includes('overloaded');

  const isAuthError =
    lower.includes('login') ||
    lower.includes('auth') ||
    lower.includes('credential') ||
    lower.includes('not logged in');

  const message = isAuthError
    ? `${PROVIDER}/${model} is not authenticated (${detail}). Run 'claude' once in your terminal to sign in.`
    : quotaExhausted
      ? `${PROVIDER}/${model} quota exhausted (${detail})`
      : `${PROVIDER}/${model} CLI failed (${detail})`;

  return new ModelUnavailableError(message, {
    provider: PROVIDER,
    model,
    status: status ?? undefined,
    quotaExhausted,
  });
}

function parseEnvelope(stdout: string): ClaudeCliJsonEnvelope | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as ClaudeCliJsonEnvelope;
  } catch {
    return null;
  }
}

export function createClaudeCliModel(model: string): LanguageModel {
  const command = process.env.CLAUDE_CLI_PATH || 'claude';

  return {
    provider: PROVIDER,
    model,

    async generate(opts: GenerateOptions) {
      const args = [
        '-p',
        '--output-format',
        'json',
        '--no-session-persistence',
        '--tools',
        '',
        '--disable-slash-commands',
        '--strict-mcp-config',
        '--system-prompt',
        opts.system,
      ];

      if (model && model !== 'default') {
        args.push('--model', model);
      }

      if (opts.schema) {
        args.push('--json-schema', JSON.stringify(opts.schema));
      }

      const stdin = formatMessagesForCli(opts.messages);

      // ! Strip ANTHROPIC_API_KEY so the CLI uses the user's logged-in Claude
      // ! subscription rather than failing on an unfunded or invalid API key,
      // ! and run in tmpdir so repo CLAUDE.md/hooks are never loaded.
      const env = stripEnvKeys(process.env, ['ANTHROPIC_API_KEY']);

      const { stdout, stderr, exitCode } = await spawnCli({
        command,
        args,
        stdin,
        env,
        signal: opts.signal,
        provider: PROVIDER,
        model,
      });

      const envelope = parseEnvelope(stdout);
      const usage = toUsage(envelope?.usage);

      if (exitCode !== 0 || envelope?.is_error === true) {
        const envelopeResult =
          typeof envelope?.result === 'string' ? envelope.result.trim() : '';
        const detail =
          envelopeResult ||
          stderr.trim() ||
          stdout.trim() ||
          `exit code ${exitCode ?? 'unknown'}`;
        throw buildUnavailableError(detail, model, envelope?.api_error_status);
      }

      let text = '';
      if (
        typeof envelope?.result === 'string' &&
        envelope.result.trim().length > 0
      ) {
        text = envelope.result;
      } else if (envelope?.structured_output !== undefined) {
        text = JSON.stringify(envelope.structured_output);
      }

      if (!text || text.trim().length === 0) {
        const finishReason =
          envelope?.stop_reason ?? envelope?.subtype ?? undefined;
        throw new ModelResponseError(
          `${PROVIDER}/${model} returned no text (stopReason: ${finishReason ?? 'unknown'})`,
          {
            provider: PROVIDER,
            model,
            finishReason: finishReason ?? undefined,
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
