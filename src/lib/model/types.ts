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

export interface LanguageModel {
  readonly provider: string;
  readonly model: string;
  generate(opts: GenerateOptions): Promise<string>;
  stream(opts: GenerateOptions): AsyncIterable<string>;
  lastUsage(): TokenUsage | null;
}

export interface ModelRoute {
  provider: string;
  model: string;
}

export type RoutingTable = Record<ModelRole, ModelRoute>;

export type ModelFactory = (model: string) => LanguageModel;

export class ModelResponseError extends Error {
  readonly provider: string;
  readonly model: string;
  readonly finishReason?: string;
  readonly blockReason?: string;

  constructor(
    message: string,
    details: {
      provider: string;
      model: string;
      finishReason?: string;
      blockReason?: string;
    },
  ) {
    super(message);
    this.name = 'ModelResponseError';
    this.provider = details.provider;
    this.model = details.model;
    this.finishReason = details.finishReason;
    this.blockReason = details.blockReason;
  }
}
