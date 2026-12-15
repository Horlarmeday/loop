import {
  VoiceSessionError,
  type VoiceEvent,
  type VoiceSession,
  type VoiceSessionConfig,
  type VoiceSessionMetrics,
} from '../types';

const TARGET_PLAYBACK_SAMPLE_RATE = 24_000;
const AUTO_FLUSH_SILENCE_MS = 1200;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

/**
 * Resamples mono Float32 PCM samples from `inputSampleRate` to 24kHz signed
 * 16-bit little-endian PCM bytes matching `useAudioPlayback`.
 */
export function resampleToPcm24k(
  samples: Float32Array,
  inputSampleRate: number,
): Uint8Array {
  if (samples.length === 0 || inputSampleRate <= 0) {
    return new Uint8Array(0);
  }

  const ratio = inputSampleRate / TARGET_PLAYBACK_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const buffer = new ArrayBuffer(outputLength * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < outputLength; i++) {
    const srcPos = i * ratio;
    const low = Math.floor(srcPos);
    const high = Math.min(samples.length - 1, low + 1);
    const frac = srcPos - low;
    const interpolated = samples[low] * (1 - frac) + samples[high] * frac;
    const clamped = Math.max(-1, Math.min(1, interpolated));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, Math.round(int16), true);
  }

  return new Uint8Array(buffer);
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export class ElevenLabsVoiceSession implements VoiceSession {
  private config: VoiceSessionConfig | null = null;
  private recognition: SpeechRecognitionLike | null = null;
  private decodeContext: AudioContext | null = null;
  private turnAbortController: AbortController | null = null;
  private ttsAbortController: AbortController | null = null;
  private autoFlushTimer: ReturnType<typeof setTimeout> | null = null;

  private connected = false;
  private closed = false;
  private processingTurn = false;
  private speaking = false;
  private pendingFinalTranscript = '';
  private pendingInterimTranscript = '';

  private turnLatencies: number[] = [];
  private turnCount = 0;
  private degradedToText = false;

  async connect(config: VoiceSessionConfig): Promise<void> {
    if (this.closed) {
      throw new VoiceSessionError(
        'CLOSED',
        'Voice session has already been closed',
      );
    }
    if (this.connected) {
      throw new VoiceSessionError(
        'ALREADY_CONNECTED',
        'Voice session is already connected',
      );
    }

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      this.degradedToText = true;
      throw new VoiceSessionError(
        'PROVIDER_ERROR',
        'Browser SpeechRecognition is unavailable',
      );
    }

    this.config = config;
    this.connected = true;

    const recognition = new RecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (
        !this.connected ||
        this.closed ||
        this.processingTurn ||
        this.speaking
      ) {
        return;
      }

      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += text;
        } else {
          interimChunk += text;
        }
      }

      if (finalChunk) {
        this.pendingFinalTranscript = [
          this.pendingFinalTranscript.trim(),
          finalChunk.trim(),
        ]
          .filter(Boolean)
          .join(' ');
        this.pendingInterimTranscript = '';
        this.scheduleAutoFlush();
      } else if (interimChunk) {
        this.pendingInterimTranscript = interimChunk.trim();
      }
    };

    recognition.onerror = (event) => {
      if (!this.connected || this.closed) return;
      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed'
      ) {
        this.degradedToText = true;
        this.emit({
          type: 'error',
          message: `Speech recognition permission error: ${event.error}`,
        });
      }
    };

    recognition.onend = () => {
      if (!this.connected || this.closed) return;
      try {
        recognition.start();
      } catch {
        // Ignore restart race when stopping or when tab loses focus
      }
    };

    this.recognition = recognition;
    try {
      recognition.start();
    } catch {
      // Ignore if start is deferred
    }

    if (config.initialPrompt?.trim()) {
      void this.speakText(config.initialPrompt.trim()).catch(() => {});
    }
  }

  sendAudio(): void {
    if (!this.connected || this.closed) {
      throw new VoiceSessionError(
        'NOT_CONNECTED',
        'Voice session is not connected',
      );
    }
    // Audio capture feeds VAD/barge-in in useVoiceRoom; SpeechRecognition performs STT.
  }

  endTurn(): void {
    if (!this.connected || this.closed || this.processingTurn) {
      return;
    }
    this.clearAutoFlush();
    const text = (
      this.pendingFinalTranscript.trim() || this.pendingInterimTranscript.trim()
    ).trim();
    this.pendingFinalTranscript = '';
    this.pendingInterimTranscript = '';
    if (text) {
      void this.submitTurn(text);
    }
  }

  sendText(text: string): void {
    if (!this.connected || this.closed) {
      throw new VoiceSessionError(
        'NOT_CONNECTED',
        'Voice session is not connected',
      );
    }
    const trimmed = text.trim();
    if (!trimmed || this.processingTurn) {
      return;
    }
    this.clearAutoFlush();
    this.pendingFinalTranscript = '';
    this.pendingInterimTranscript = '';
    void this.submitTurn(trimmed);
  }

  interrupt(): void {
    if (!this.connected || this.closed) return;
    this.ttsAbortController?.abort();
    this.ttsAbortController = null;
    this.cancelBrowserSpeech();
    this.speaking = false;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.connected = false;
    this.clearAutoFlush();
    this.turnAbortController?.abort();
    this.turnAbortController = null;
    this.ttsAbortController?.abort();
    this.ttsAbortController = null;
    this.cancelBrowserSpeech();

    if (this.recognition) {
      this.recognition.onresult = null;
      this.recognition.onerror = null;
      this.recognition.onend = null;
      try {
        this.recognition.stop();
      } catch {
        // Ignore stop error if not started
      }
      this.recognition = null;
    }

    if (this.decodeContext && this.decodeContext.state !== 'closed') {
      await this.decodeContext.close().catch(() => {});
      this.decodeContext = null;
    }
  }

  getMetrics(): VoiceSessionMetrics {
    const sorted = [...this.turnLatencies].sort((a, b) => a - b);
    const p50LatencyMs =
      sorted.length > 0 ? sorted[Math.floor((sorted.length - 1) / 2)] : null;
    return {
      turnLatenciesMs: [...this.turnLatencies],
      p50LatencyMs,
      turnCount: this.turnCount,
      degradedToText: this.degradedToText,
    };
  }

  private emit(event: VoiceEvent): void {
    this.config?.onEvent(event);
  }

  private clearAutoFlush(): void {
    if (this.autoFlushTimer) {
      clearTimeout(this.autoFlushTimer);
      this.autoFlushTimer = null;
    }
  }

  private scheduleAutoFlush(): void {
    this.clearAutoFlush();
    this.autoFlushTimer = setTimeout(() => {
      this.autoFlushTimer = null;
      this.endTurn();
    }, AUTO_FLUSH_SILENCE_MS);
  }

  private async submitTurn(userText: string): Promise<void> {
    if (!this.config || this.closed) return;

    const turnUrl =
      this.config.turnUrl ||
      (this.config.sessionId
        ? `/api/sessions/${this.config.sessionId}/messages`
        : null);
    if (!turnUrl) {
      this.degradedToText = true;
      this.emit({ type: 'error', message: 'Voice turn URL is not configured' });
      return;
    }

    this.processingTurn = true;
    this.emit({ type: 'user_transcript', text: userText, final: true });

    const startedAt = Date.now();
    const controller = new AbortController();
    this.turnAbortController = controller;

    try {
      const response = await fetch(turnUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: userText }),
        signal: controller.signal,
      });

      if (this.closed) return;

      if (response.status === 409) {
        this.emit({
          type: 'turn_complete',
          persisted: true,
          isCompleted: true,
        });
        return;
      }

      if (!response.ok) {
        this.degradedToText = true;
        this.emit({
          type: 'error',
          message: `Interviewer turn failed (HTTP ${response.status})`,
        });
        return;
      }

      const turn = (await response.json()) as {
        message?: { content?: string };
        isCompleted?: boolean;
      };

      const latencyMs = Date.now() - startedAt;
      this.turnLatencies.push(latencyMs);
      this.turnCount++;

      const assistantText = turn.message?.content?.trim() ?? '';
      if (assistantText) {
        this.emit({ type: 'assistant_transcript', text: assistantText });
        await this.speakText(assistantText);
      }

      if (!this.closed) {
        this.emit({
          type: 'turn_complete',
          persisted: true,
          isCompleted: Boolean(turn.isCompleted),
        });
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }
      if (!this.closed) {
        this.degradedToText = true;
        this.emit({
          type: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Failed to submit voice turn',
        });
      }
    } finally {
      if (this.turnAbortController === controller) {
        this.turnAbortController = null;
      }
      this.processingTurn = false;
    }
  }

  private async speakText(text: string): Promise<void> {
    if (!this.config || this.closed || !text.trim()) return;

    this.speaking = true;
    try {
      const ttsUrl = this.config.ttsUrl;
      if (this.config.ttsAvailable !== false && ttsUrl) {
        const controller = new AbortController();
        this.ttsAbortController = controller;

        try {
          const ttsResponse = await fetch(ttsUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text,
              ...(this.config.voice ? { voiceId: this.config.voice } : {}),
            }),
            signal: controller.signal,
          });

          if (ttsResponse.ok) {
            const audioBytes = await ttsResponse.arrayBuffer();
            const pcmChunk = await this.decodeAudioToPcm24k(audioBytes);
            if (pcmChunk && pcmChunk.length > 0 && !this.closed) {
              this.emit({ type: 'audio', chunk: pcmChunk });
              return;
            }
          }
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') {
            return;
          }
          // Fall through to browser speechSynthesis fallback
        } finally {
          if (this.ttsAbortController === controller) {
            this.ttsAbortController = null;
          }
        }
      }

      await this.speakWithBrowserSynthesis(text);
    } finally {
      this.speaking = false;
    }
  }

  private async decodeAudioToPcm24k(
    audioBytes: ArrayBuffer,
  ): Promise<Uint8Array | null> {
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) return null;

    try {
      if (!this.decodeContext || this.decodeContext.state === 'closed') {
        this.decodeContext = new AudioCtx();
      }
      const decoded = await this.decodeContext.decodeAudioData(
        audioBytes.slice(0),
      );
      const channel0 = decoded.getChannelData(0);
      return resampleToPcm24k(channel0, decoded.sampleRate);
    } catch {
      return null;
    }
  }

  private speakWithBrowserSynthesis(text: string): Promise<void> {
    if (
      typeof window === 'undefined' ||
      typeof window.speechSynthesis === 'undefined' ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      } catch {
        resolve();
      }
    });
  }

  private cancelBrowserSpeech(): void {
    if (
      typeof window !== 'undefined' &&
      typeof window.speechSynthesis !== 'undefined'
    ) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
  }
}
