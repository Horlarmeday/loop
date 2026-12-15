import type { ModelFactory } from '../types';
import { createAgyCliModel } from './agy-cli';
import { createAnthropicModel } from './anthropic';
import { createClaudeCliModel } from './claude-cli';
import { createGeminiModel } from './gemini';
import { createGeminiCliModel } from './gemini-cli';

export const providers: Record<string, ModelFactory> = {
  gemini: createGeminiModel,
  anthropic: createAnthropicModel,
  'agy-cli': createAgyCliModel,
  'claude-cli': createClaudeCliModel,
  'gemini-cli': createGeminiCliModel,
};
