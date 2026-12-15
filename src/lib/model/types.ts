export type ModelRole =
  'tutor' | 'interviewer' | 'evaluator' | 'planner' | 'grader';

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface GenerateOptions {
  system: string;
  messages: ChatMessage[];
  schema?: object;
  signal?: AbortSignal;
  temperature?: number;
}

export interface TokenUsage {
  tokensIn: number;
  tokensOut: number;
}

export interface GenerateResult {
  text: string;
  usage: TokenUsage | null;
}

export interface LanguageModel {
  readonly provider: string;
  readonly model: string;
  generate(opts: GenerateOptions): Promise<GenerateResult>;
  stream(opts: GenerateOptions): AsyncGenerator<string, TokenUsage | null>;
}

export interface ModelRoute {
  provider: string;
  model: string;
}

export type RoutingTable = Record<ModelRole, ModelRoute>;

export type ModelFactory = (model: string) => LanguageModel;

/**
 * The provider never produced a response: quota exhausted, upstream overloaded,
 * transport failure. Distinct from ModelResponseError, which means the model
 * answered but the answer was unusable — that one is final, this one is worth
 * retrying after `retryAfterSeconds`.
 */
export class ModelUnavailableError extends Error {
  readonly provider: string;
  readonly model: string;
  readonly status?: number;
  readonly quotaExhausted: boolean;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    details: {
      provider: string;
      model: string;
      status?: number;
      quotaExhausted?: boolean;
      retryAfterSeconds?: number;
    },
  ) {
    super(message);
    this.name = 'ModelUnavailableError';
    this.provider = details.provider;
    this.model = details.model;
    this.status = details.status;
    this.quotaExhausted = details.quotaExhausted ?? false;
    this.retryAfterSeconds = details.retryAfterSeconds;
  }
}

export const DEFAULT_API_TIMEOUT_MS = 30_000;
export const DEFAULT_CLI_TIMEOUT_MS = 90_000;

export function getModelTimeoutMs(provider: string): number {
  const overrideRaw = process.env.MODEL_TIMEOUT_MS;
  if (overrideRaw) {
    const parsed = Number(overrideRaw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return provider.endsWith('-cli')
    ? DEFAULT_CLI_TIMEOUT_MS
    : DEFAULT_API_TIMEOUT_MS;
}

export function createModelTimeoutSignal(
  provider: string,
  external?: AbortSignal,
): AbortSignal {
  const timeout = AbortSignal.timeout(getModelTimeoutMs(provider));
  return external ? AbortSignal.any([external, timeout]) : timeout;
}

export function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === 'TimeoutError';
}

export class ModelResponseError extends Error {
  readonly provider: string;
  readonly model: string;
  readonly finishReason?: string;
  readonly blockReason?: string;
  readonly usage: TokenUsage | null;

  constructor(
    message: string,
    details: {
      provider: string;
      model: string;
      finishReason?: string;
      blockReason?: string;
      usage?: TokenUsage | null;
    },
  ) {
    super(message);
    this.name = 'ModelResponseError';
    this.provider = details.provider;
    this.model = details.model;
    this.finishReason = details.finishReason;
    this.blockReason = details.blockReason;
    this.usage = details.usage ?? null;
  }
}
