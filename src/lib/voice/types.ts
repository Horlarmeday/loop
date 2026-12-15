export type VoiceProvider = 'gemini' | 'elevenlabs';
export type VoiceSessionProviderOption = VoiceProvider | 'auto';

export type VoiceEvent =
  | { type: 'user_transcript'; text: string; final: boolean }
  | { type: 'assistant_transcript'; text: string }
  | { type: 'audio'; chunk: Uint8Array }
  | { type: 'interrupted' }
  | { type: 'turn_complete'; persisted?: boolean; isCompleted?: boolean }
  | { type: 'error'; message: string };

export interface VoiceSessionConfig {
  systemPrompt: string;
  voice?: string;
  onEvent: (event: VoiceEvent) => void;
  sessionId?: string;
  apiKey?: string;
  token?: string;
  provider?: VoiceProvider;
  turnUrl?: string;
  ttsUrl?: string;
  ttsAvailable?: boolean;
  initialPrompt?: string;
}

export interface VoiceSessionMetrics {
  turnLatenciesMs: number[];
  p50LatencyMs: number | null;
  turnCount: number;
  degradedToText: boolean;
}

export interface VoiceSession {
  connect(config: VoiceSessionConfig): Promise<void>;
  sendAudio(chunk: Uint8Array): void;
  sendText(text: string): void; // text-mode fallback over the same transport
  endTurn?(): void;
  interrupt(): void;
  close(): Promise<void>;
  getMetrics(): VoiceSessionMetrics;
}

export type VoiceSessionErrorCode =
  'NOT_CONNECTED' | 'ALREADY_CONNECTED' | 'PROVIDER_ERROR' | 'CLOSED';

export class VoiceSessionError extends Error {
  readonly code: VoiceSessionErrorCode;

  constructor(code: VoiceSessionErrorCode, message: string) {
    super(message);
    this.name = 'VoiceSessionError';
    this.code = code;
  }
}
