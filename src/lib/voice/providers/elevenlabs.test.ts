// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoiceEvent } from '../types';
import { ElevenLabsVoiceSession, resampleToPcm24k } from './elevenlabs';

class MockSpeechRecognition {
  static latest: MockSpeechRecognition | null = null;
  continuous = false;
  interimResults = false;
  lang = '';
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    MockSpeechRecognition.latest = this;
  }

  emitFinal(transcript: string) {
    this.onresult?.({
      resultIndex: 0,
      results: [
        {
          isFinal: true,
          0: { transcript },
        },
      ],
    });
  }
}

describe('ElevenLabsVoiceSession & resampleToPcm24k (Tier-1)', () => {
  beforeEach(() => {
    MockSpeechRecognition.latest = null;
    vi.stubGlobal('SpeechRecognition', MockSpeechRecognition);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('resamples mono Float32 samples to 24kHz PCM16 bytes', () => {
    const samples48k = new Float32Array([0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5]);
    const pcm = resampleToPcm24k(samples48k, 48_000);
    // 8 samples at 48kHz -> 4 samples at 24kHz -> 8 bytes (Int16)
    expect(pcm.byteLength).toBe(8);

    const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    expect(view.getInt16(0, true)).toBe(0);
    expect(view.getInt16(2, true)).toBe(0x7fff);
    expect(view.getInt16(4, true)).toBe(0);
    expect(view.getInt16(6, true)).toBe(-0x8000);
  });

  it('captures SpeechRecognition, calls turnUrl + ttsUrl, emits 24kHz audio, and marks turn_complete persisted', async () => {
    const closeMock = vi.fn().mockResolvedValue(undefined);
    const decodedSamples = new Float32Array([0.25, -0.25, 0.5, -0.5]);
    class MockAudioContext {
      state = 'running';
      decodeAudioData = vi.fn().mockResolvedValue({
        sampleRate: 24_000,
        getChannelData: () => decodedSamples,
      });
      close = closeMock;
    }
    vi.stubGlobal('AudioContext', MockAudioContext);

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/messages')) {
        return new Response(
          JSON.stringify({
            message: { content: 'Why cache-aside over write-through?' },
            isCompleted: false,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/voice/tts')) {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { 'Content-Type': 'audio/mpeg' },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const events: VoiceEvent[] = [];
    const session = new ElevenLabsVoiceSession();

    await session.connect({
      sessionId: 'sess-1',
      systemPrompt: 'Interviewer prompt',
      provider: 'elevenlabs',
      voice: 'voice-abc',
      turnUrl: '/api/sessions/sess-1/messages',
      ttsUrl: '/api/sessions/sess-1/voice/tts',
      ttsAvailable: true,
      onEvent: (e) => events.push(e),
    });

    expect(MockSpeechRecognition.latest?.start).toHaveBeenCalledTimes(1);

    MockSpeechRecognition.latest!.emitFinal('I would use Redis cache-aside.');
    session.endTurn();

    await vi.waitFor(() => {
      expect(events.some((e) => e.type === 'turn_complete')).toBe(true);
    });

    expect(events.map((e) => e.type)).toEqual([
      'user_transcript',
      'assistant_transcript',
      'audio',
      'turn_complete',
    ]);

    const audioEvent = events.find((e) => e.type === 'audio');
    expect(audioEvent?.type === 'audio' && audioEvent.chunk.byteLength).toBe(8);

    const completeEvent = events.find((e) => e.type === 'turn_complete');
    expect(completeEvent).toEqual({
      type: 'turn_complete',
      persisted: true,
      isCompleted: false,
    });

    expect(session.getMetrics().turnCount).toBe(1);
    await session.close();
    expect(MockSpeechRecognition.latest?.stop).toHaveBeenCalled();
    expect(closeMock).toHaveBeenCalled();
  });

  it('falls back seamlessly to browser speechSynthesis when ElevenLabs TTS returns 429', async () => {
    const speakMock = vi.fn((utterance: { onend?: () => void }) => {
      queueMicrotask(() => utterance.onend?.());
    });
    const cancelMock = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak: speakMock, cancel: cancelMock });
    class MockUtterance {
      text: string;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/messages')) {
        return new Response(
          JSON.stringify({
            message: { content: 'Walk me through TTL jitter.' },
            isCompleted: false,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ fallbackToBrowserTts: true }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const events: VoiceEvent[] = [];
    const session = new ElevenLabsVoiceSession();

    await session.connect({
      sessionId: 'sess-1',
      systemPrompt: 'Sys',
      provider: 'elevenlabs',
      turnUrl: '/api/sessions/sess-1/messages',
      ttsUrl: '/api/sessions/sess-1/voice/tts',
      ttsAvailable: true,
      onEvent: (e) => events.push(e),
    });

    session.sendText('TTL prevents permanent stale cache keys.');

    await vi.waitFor(() => {
      expect(events.some((e) => e.type === 'turn_complete')).toBe(true);
    });

    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(events.some((e) => e.type === 'error')).toBe(false);
    expect(events.find((e) => e.type === 'turn_complete')).toEqual({
      type: 'turn_complete',
      persisted: true,
      isCompleted: false,
    });

    await session.close();
  });

  it('completes cleanly on 409 from turnUrl and cancels speech on interrupt()', async () => {
    const cancelMock = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak: vi.fn(), cancel: cancelMock });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 409 })),
    );

    const events: VoiceEvent[] = [];
    const session = new ElevenLabsVoiceSession();

    await session.connect({
      sessionId: 'sess-1',
      systemPrompt: 'Sys',
      provider: 'elevenlabs',
      turnUrl: '/api/sessions/sess-1/messages',
      onEvent: (e) => events.push(e),
    });

    session.sendText('Final answer.');

    await vi.waitFor(() => {
      expect(events.some((e) => e.type === 'turn_complete')).toBe(true);
    });

    expect(events.find((e) => e.type === 'turn_complete')).toEqual({
      type: 'turn_complete',
      persisted: true,
      isCompleted: true,
    });

    session.interrupt();
    expect(cancelMock).toHaveBeenCalled();

    await session.close();
  });
});
