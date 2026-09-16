import { GeminiLiveVoiceSession } from './providers/gemini';
import type { VoiceSession } from './types';

export * from './types';
export * from './persona';

export type VoiceProvider = 'gemini';

export interface CreateVoiceSessionOptions {
  provider?: VoiceProvider;
}

export function createVoiceSession(
  options: CreateVoiceSessionOptions = {},
): VoiceSession {
  const provider = options.provider ?? 'gemini';

  switch (provider) {
    case 'gemini':
      return new GeminiLiveVoiceSession();
    default:
      throw new Error(`Unsupported voice provider: "${String(provider)}"`);
  }
}
