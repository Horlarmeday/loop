import { ElevenLabsVoiceSession } from './providers/elevenlabs';
import { GeminiLiveVoiceSession } from './providers/gemini';
import type {
  VoiceProvider,
  VoiceSession,
  VoiceSessionConfig,
  VoiceSessionMetrics,
  VoiceSessionProviderOption,
} from './types';

export * from './types';
export * from './persona';
export { ElevenLabsVoiceSession } from './providers/elevenlabs';
export { GeminiLiveVoiceSession } from './providers/gemini';

export interface CreateVoiceSessionOptions {
  provider?: VoiceSessionProviderOption;
}

class AutoVoiceSession implements VoiceSession {
  private delegate: VoiceSession | null = null;

  async connect(config: VoiceSessionConfig): Promise<void> {
    const resolved: VoiceProvider =
      config.provider === 'elevenlabs' ? 'elevenlabs' : 'gemini';
    this.delegate = createConcreteVoiceSession(resolved);
    await this.delegate.connect(config);
  }

  sendAudio(chunk: Uint8Array): void {
    this.delegate?.sendAudio(chunk);
  }

  sendText(text: string): void {
    this.delegate?.sendText(text);
  }

  endTurn(): void {
    this.delegate?.endTurn?.();
  }

  interrupt(): void {
    this.delegate?.interrupt();
  }

  async close(): Promise<void> {
    await this.delegate?.close();
  }

  getMetrics(): VoiceSessionMetrics {
    return (
      this.delegate?.getMetrics() ?? {
        turnLatenciesMs: [],
        p50LatencyMs: null,
        turnCount: 0,
        degradedToText: false,
      }
    );
  }
}

function createConcreteVoiceSession(provider: VoiceProvider): VoiceSession {
  switch (provider) {
    case 'gemini':
      return new GeminiLiveVoiceSession();
    case 'elevenlabs':
      return new ElevenLabsVoiceSession();
    default:
      throw new Error(`Unsupported voice provider: "${String(provider)}"`);
  }
}

export function createVoiceSession(
  options: CreateVoiceSessionOptions = {},
): VoiceSession {
  const provider = options.provider ?? 'gemini';

  if (provider === 'auto') {
    return new AutoVoiceSession();
  }

  return createConcreteVoiceSession(provider);
}
