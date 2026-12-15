import {
  ModelResponseError,
  ModelUnavailableError,
  type GenerateOptions,
  type LanguageModel,
} from '../types';
import { formatMessagesForCli, spawnCli, stripEnvKeys } from './cli-utils';

const PROVIDER = 'gemini-cli';
const RETRY_DELAY_PATTERN = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/;

function buildUnavailableError(
  combinedOutput: string,
  exitCode: number | null,
  model: string,
): ModelUnavailableError {
  const detail = combinedOutput.trim() || `exit code ${exitCode ?? 'unknown'}`;
  const lower = detail.toLowerCase();

  if (lower.includes('google_cloud_project')) {
    return new ModelUnavailableError(
      `${PROVIDER}/${model} requires GOOGLE_CLOUD_PROJECT to be set in your environment.`,
      {
        provider: PROVIDER,
        model,
      },
    );
  }

  const isAuthError =
    lower.includes('please set an auth method') ||
    lower.includes('not authenticated') ||
    lower.includes('login') ||
    lower.includes('auth');

  if (isAuthError) {
    return new ModelUnavailableError(
      `${PROVIDER}/${model} is not authenticated. Run 'gemini' once in your terminal and sign in with your Google account.`,
      {
        provider: PROVIDER,
        model,
      },
    );
  }

  const quotaExhausted =
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota');
  const retryMatch = RETRY_DELAY_PATTERN.exec(detail);
  const retryAfterSeconds = retryMatch
    ? Math.ceil(Number(retryMatch[1]))
    : undefined;

  return new ModelUnavailableError(
    quotaExhausted
      ? `${PROVIDER}/${model} quota exhausted`
      : `${PROVIDER}/${model} CLI failed (exit code ${exitCode ?? 'unknown'}): ${detail.slice(0, 300)}`,
    {
      provider: PROVIDER,
      model,
      status: quotaExhausted ? 429 : undefined,
      quotaExhausted,
      retryAfterSeconds,
    },
  );
}

export function createGeminiCliModel(model: string): LanguageModel {
  const command = process.env.GEMINI_CLI_PATH || 'gemini';

  return {
    provider: PROVIDER,
    model,

    async generate(opts: GenerateOptions) {
      const args = ['-p', ''];
      if (model && model !== 'default') {
        args.push('-m', model);
      }

      const stdin = formatMessagesForCli(opts.messages, {
        system: opts.system,
        includeSystem: true,
        schema: opts.schema,
      });

      // ! Run in tmpdir and strip GEMINI_API_KEY / GOOGLE_API_KEY so the CLI
      // ! does not auto-load the repo `.env` free-tier API key (20 req/day) and
      // ! instead authenticates via the user's Google Account (GCA) OAuth login.
      const env = stripEnvKeys(process.env, [
        'GEMINI_API_KEY',
        'GOOGLE_API_KEY',
      ]);
      if (!env.GOOGLE_GENAI_USE_VERTEXAI) {
        env.GOOGLE_GENAI_USE_GCA = env.GOOGLE_GENAI_USE_GCA ?? 'true';
      }

      const { stdout, stderr, exitCode } = await spawnCli({
        command,
        args,
        stdin,
        env,
        signal: opts.signal,
        provider: PROVIDER,
        model,
      });

      if (exitCode !== 0) {
        const combined = [stderr, stdout].filter(Boolean).join('\n');
        throw buildUnavailableError(combined, exitCode, model);
      }

      const text = stdout.trim();
      if (!text) {
        throw new ModelResponseError(`${PROVIDER}/${model} returned no text`, {
          provider: PROVIDER,
          model,
          usage: null,
        });
      }

      return { text, usage: null };
    },

    async *stream(opts: GenerateOptions) {
      const result = await this.generate(opts);
      yield result.text;
      return null;
    },
  };
}
