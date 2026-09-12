import type { ModelFactory } from '../types';
import { createGeminiModel } from './gemini';

export const providers: Record<string, ModelFactory> = {
  gemini: createGeminiModel,
};
