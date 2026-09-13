import type { ModelFactory } from '../types';
import { createAnthropicModel } from './anthropic';
import { createGeminiModel } from './gemini';

export const providers: Record<string, ModelFactory> = {
  gemini: createGeminiModel,
  anthropic: createAnthropicModel,
};
