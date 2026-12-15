import type { ModelFactory } from '../types';
import { createAnthropicModel } from './anthropic';
import { createClaudeCliModel } from './claude-cli';
import { createGeminiModel } from './gemini';
import { createGeminiCliModel } from './gemini-cli';

export const providers: Record<string, ModelFactory> = {
  gemini: createGeminiModel,
  anthropic: createAnthropicModel,
  'claude-cli': createClaudeCliModel,
  'gemini-cli': createGeminiCliModel,
};
