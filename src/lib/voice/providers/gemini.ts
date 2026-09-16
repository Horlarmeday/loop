import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage, Session } from '@google/genai';
import { getModel } from '@/lib/model';
import type { ChatMessage } from '@/lib/model/types';
import {
  VoiceSessionError,
  type VoiceSession,
  type VoiceSessionConfig,
  type VoiceSessionMetrics,
} from '../types';

const DEFAULT_LIVE_MODEL = 'gemini-3.8-live';
const DEFAULT_VOICE_NAME = 'Puck';
const TARGET_LATENCY_P50_MS = 1200;

function sanitizeErrorMessage(message: string): string {
  return message.replace(
    /([?&](?:key|access_token)=)[^&\s]+/gi,
    '$1[REDACTED]',
  );
}

function resolveApiKey(config?: VoiceSessionConfig): string {
  const key = config?.apiKey || config?.token || process.env.GEMINI_API_KEY;
  if (!key) {
    throw new VoiceSessionError('PROVIDER_ERROR', 'GEMINI_API_KEY is not set');
  }
  return key;
}

export class GeminiLiveVoiceSession implements VoiceSession {
  private config: VoiceSessionConfig | null = null;
  private liveSession: Session | null = null;
  private conversationHistory: ChatMessage[] = [];
  private turnLatencies: number[] = [];
  private lastUserDispatchTime: number | null = null;
  private waitingForFirstAudioChunk = false;
  private turnCount = 0;
  private degraded = false;
  private closed = false;
  private currentTurnUserTranscript = '';
  private currentTurnAssistantTranscript = '';
  private interruptedCurrentTurn = false;
  private textFallbackAbortController: AbortController | null = null;

  async connect(config: VoiceSessionConfig): Promise<void> {
    if (this.liveSession) {
      throw new VoiceSessionError(
        'ALREADY_CONNECTED',
        'Voice session is already connected',
      );
    }

    this.config = config;
    this.degraded = false;
    this.closed = false;
    this.conversationHistory = [];
    this.turnLatencies = [];
    this.lastUserDispatchTime = null;
    this.waitingForFirstAudioChunk = false;
    this.turnCount = 0;
    this.currentTurnUserTranscript = '';
    this.currentTurnAssistantTranscript = '';
    this.interruptedCurrentTurn = false;
    this.textFallbackAbortController = null;

    const model = process.env.GEMINI_LIVE_MODEL || DEFAULT_LIVE_MODEL;
    const voiceName = config.voice || DEFAULT_VOICE_NAME;

    try {
      const ai = new GoogleGenAI({ apiKey: resolveApiKey(config) });
      this.liveSession = await ai.live.connect({
        model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: {
            parts: [{ text: config.systemPrompt }],
          },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
        },
        callbacks: {
          onopen: () => {
            // Connection established
          },
          onmessage: (e: LiveServerMessage) => {
            this.handleServerMessage(e);
          },
          onerror: (err: unknown) => {
            const rawMessage =
              err instanceof Error
                ? err.message
                : typeof err === 'object' && err !== null && 'message' in err
                  ? String((err as { message: unknown }).message)
                  : 'Gemini Live WebSocket error';
            this.handleProviderError(sanitizeErrorMessage(rawMessage));
          },
          onclose: () => {
            if (!this.closed && !this.degraded) {
              this.handleProviderError(
                'Gemini Live connection closed unexpectedly',
              );
            }
          },
        },
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      const message = sanitizeErrorMessage(rawMessage);
      throw new VoiceSessionError(
        'PROVIDER_ERROR',
        `Failed to connect to Gemini Live: ${message}`,
      );
    }
  }

  private handleServerMessage(message: LiveServerMessage): void {
    if (!this.config || this.closed) return;

    const serverContent = message.serverContent;
    if (!serverContent) return;

    // 1. Audio parts and assistant text parts
    if (serverContent.modelTurn?.parts) {
      for (const part of serverContent.modelTurn.parts) {
        if (part.inlineData?.data) {
          this.recordFirstAudioChunkLatency();
          const buf = Buffer.from(part.inlineData.data, 'base64');
          const chunk = new Uint8Array(
            buf.buffer,
            buf.byteOffset,
            buf.byteLength,
          );
          this.config.onEvent({ type: 'audio', chunk });
        }
        if (part.text) {
          this.currentTurnAssistantTranscript += part.text;
          this.config.onEvent({
            type: 'assistant_transcript',
            text: part.text,
          });
        }
      }
    }

    // 2. Output transcription (accumulate if modelTurn did not already provide text)
    if (serverContent.outputTranscription?.text) {
      const text = serverContent.outputTranscription.text;
      if (!serverContent.modelTurn?.parts?.some((p) => Boolean(p.text))) {
        this.currentTurnAssistantTranscript += text;
      }
      this.config.onEvent({ type: 'assistant_transcript', text });
    }

    // 3. User input transcription
    if (serverContent.inputTranscription?.text) {
      const text = serverContent.inputTranscription.text;
      const final = serverContent.inputTranscription.finished ?? true;
      this.currentTurnUserTranscript += text;
      this.config.onEvent({ type: 'user_transcript', text, final });
    }

    // 4. Interruption
    if (serverContent.interrupted) {
      if (!this.interruptedCurrentTurn) {
        this.interruptedCurrentTurn = true;
        this.config.onEvent({ type: 'interrupted' });
      }
    }

    // 5. Turn completion
    if (serverContent.turnComplete) {
      this.waitingForFirstAudioChunk = false;
      this.lastUserDispatchTime = null;
      this.interruptedCurrentTurn = false;

      // Commit accumulated turns into dialogue history ensuring alternating user/model roles
      if (this.currentTurnUserTranscript.trim()) {
        this.conversationHistory.push({
          role: 'user',
          content: this.currentTurnUserTranscript.trim(),
        });
        this.currentTurnUserTranscript = '';
      }

      if (this.currentTurnAssistantTranscript.trim()) {
        this.conversationHistory.push({
          role: 'assistant',
          content: this.currentTurnAssistantTranscript.trim(),
        });
        this.currentTurnAssistantTranscript = '';
      }

      this.config.onEvent({ type: 'turn_complete' });
    }
  }

  private recordFirstAudioChunkLatency(): void {
    if (this.waitingForFirstAudioChunk && this.lastUserDispatchTime !== null) {
      const latencyMs = performance.now() - this.lastUserDispatchTime;
      this.turnLatencies.push(latencyMs);
      this.waitingForFirstAudioChunk = false;
      this.lastUserDispatchTime = null;
      this.turnCount++;

      const p50 = this.computeP50() ?? latencyMs;
      const tag = this.config?.sessionId ? ` [${this.config.sessionId}]` : '';
      console.info(
        `[VoiceSession${tag}] Mic-to-first-audio latency: ${latencyMs.toFixed(0)}ms (p50: ${p50.toFixed(0)}ms, turn: ${this.turnCount}, target: <${TARGET_LATENCY_P50_MS}ms)`,
      );
    }
  }

  private handleProviderError(message: string): void {
    this.degraded = true;
    if (this.liveSession) {
      try {
        this.liveSession.close();
      } catch {
        // Safe tear down
      }
      this.liveSession = null;
    }
    this.config?.onEvent({
      type: 'error',
      message: sanitizeErrorMessage(message),
    });
  }

  /**
   * Deliberate kill switch method to verify graceful degradation mid-session ([[adr-0005]]).
   */
  simulateProviderError(message = 'Simulated provider error'): void {
    this.handleProviderError(message);
  }

  sendAudio(chunk: Uint8Array): void {
    if (this.closed) {
      throw new VoiceSessionError('CLOSED', 'Voice session is closed');
    }

    if (!this.config) {
      throw new VoiceSessionError(
        'NOT_CONNECTED',
        'Voice session is not connected',
      );
    }

    if (this.degraded || !this.liveSession) {
      this.config.onEvent({
        type: 'error',
        message:
          'Voice connection degraded to text mode. Please continue by sending text.',
      });
      return;
    }

    this.lastUserDispatchTime = performance.now();
    this.waitingForFirstAudioChunk = true;

    try {
      this.liveSession.sendRealtimeInput({
        media: {
          data: Buffer.from(chunk).toString('base64'),
          mimeType: 'audio/pcm;rate=16000',
        },
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      this.handleProviderError(
        `sendAudio failed: ${sanitizeErrorMessage(rawMessage)}`,
      );
    }
  }

  sendText(text: string): void {
    if (this.closed) {
      throw new VoiceSessionError('CLOSED', 'Voice session is closed');
    }

    if (!this.config) {
      throw new VoiceSessionError(
        'NOT_CONNECTED',
        'Voice session is not connected',
      );
    }

    // In degraded state or if live transport failed, gracefully fall back to HTTP text model
    if (this.degraded || !this.liveSession) {
      void this.handleDegradedTextTurn(text);
      return;
    }

    this.lastUserDispatchTime = performance.now();
    this.waitingForFirstAudioChunk = true;

    try {
      this.liveSession.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [{ text }],
          },
        ],
        turnComplete: true,
      });
      this.conversationHistory.push({ role: 'user', content: text });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      this.handleProviderError(
        `sendText over live transport failed: ${sanitizeErrorMessage(rawMessage)}`,
      );
      void this.handleDegradedTextTurn(text);
    }
  }

  private async handleDegradedTextTurn(text: string): Promise<void> {
    if (this.closed || !this.config) return;

    this.textFallbackAbortController?.abort();
    const ac = new AbortController();
    this.textFallbackAbortController = ac;

    try {
      this.conversationHistory.push({ role: 'user', content: text });
      const model = getModel('interviewer');
      const messages = [...this.conversationHistory];
      const result = await model.generate({
        system: this.config.systemPrompt,
        messages,
        signal: ac.signal,
      });

      if (this.closed || ac.signal.aborted) return;

      this.conversationHistory.push({
        role: 'assistant',
        content: result.text,
      });
      this.config.onEvent({ type: 'assistant_transcript', text: result.text });
      this.config.onEvent({ type: 'turn_complete' });
    } catch (err: unknown) {
      if (this.closed || ac.signal.aborted) return;
      const rawMessage = err instanceof Error ? err.message : String(err);
      this.config.onEvent({
        type: 'error',
        message: sanitizeErrorMessage(
          `Fallback text generation failed: ${rawMessage}`,
        ),
      });
    } finally {
      if (this.textFallbackAbortController === ac) {
        this.textFallbackAbortController = null;
      }
    }
  }

  interrupt(): void {
    if (this.closed) return;

    if (this.textFallbackAbortController) {
      this.textFallbackAbortController.abort();
      this.textFallbackAbortController = null;
      this.config?.onEvent({ type: 'interrupted' });
      return;
    }

    if (!this.interruptedCurrentTurn) {
      this.interruptedCurrentTurn = true;
      this.config?.onEvent({ type: 'interrupted' });
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;

    this.textFallbackAbortController?.abort();
    this.textFallbackAbortController = null;

    if (this.liveSession) {
      try {
        this.liveSession.close();
      } catch {
        // Ignore close error
      }
      this.liveSession = null;
    }

    if (this.turnLatencies.length > 0) {
      const tag = this.config?.sessionId ? ` [${this.config.sessionId}]` : '';
      console.info(
        `[VoiceSession${tag}] Session closed. Total turns: ${this.turnCount}, p50 latency: ${this.computeP50()?.toFixed(0)}ms`,
      );
    }
  }

  private computeP50(): number | null {
    if (this.turnLatencies.length === 0) return null;
    const sorted = [...this.turnLatencies].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }

  getMetrics(): VoiceSessionMetrics {
    return {
      turnLatenciesMs: [...this.turnLatencies],
      p50LatencyMs: this.computeP50(),
      turnCount: this.turnCount,
      degradedToText: this.degraded,
    };
  }
}
