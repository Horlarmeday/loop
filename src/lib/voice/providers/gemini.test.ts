import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceSessionError, type VoiceEvent } from '../types';

const connectMock = vi.fn();
const sendRealtimeInputMock = vi.fn();
const sendClientContentMock = vi.fn();
const closeSessionMock = vi.fn();
const generateMock = vi.fn();

let activeCallbacks: {
  onopen?: () => void;
  onmessage?: (e: unknown) => void;
  onerror?: (e: unknown) => void;
  onclose?: (e: unknown) => void;
} = {};

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    live = {
      connect: connectMock.mockImplementation(
        async (params: { callbacks: typeof activeCallbacks }) => {
          activeCallbacks = params.callbacks || {};
          activeCallbacks.onopen?.();
          return {
            sendRealtimeInput: sendRealtimeInputMock,
            sendClientContent: sendClientContentMock,
            close: closeSessionMock,
          };
        },
      ),
    };
  },
  Modality: {
    AUDIO: 'AUDIO',
    TEXT: 'TEXT',
  },
}));

vi.mock('@/lib/model', () => ({
  getModel: vi.fn().mockImplementation(() => ({
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    generate: generateMock,
    stream: vi.fn(),
  })),
}));

const { GeminiLiveVoiceSession } = await import('./gemini');

describe('GeminiLiveVoiceSession (Tier-1 Unit Tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GEMINI_LIVE_MODEL;
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    activeCallbacks = {};
  });

  it('connects to Gemini Live with default gemini-3.8-live model and Puck voice', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];

    await session.connect({
      systemPrompt: 'Interviewer persona prompt',
      onEvent: (e) => events.push(e),
      sessionId: 'session-123',
    });

    expect(connectMock).toHaveBeenCalledTimes(1);
    const callArgs = connectMock.mock.calls[0][0];
    expect(callArgs.model).toBe('gemini-3.8-live');
    expect(callArgs.config.systemInstruction).toEqual({
      parts: [{ text: 'Interviewer persona prompt' }],
    });
    expect(
      callArgs.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,
    ).toBe('Puck');
    expect(callArgs.config.responseModalities).toEqual(['AUDIO']);
  });

  it('respects GEMINI_LIVE_MODEL env override and custom voice', async () => {
    process.env.GEMINI_LIVE_MODEL = 'gemini-3.8-live-custom';
    const session = new GeminiLiveVoiceSession();

    await session.connect({
      systemPrompt: 'Prompt',
      voice: 'Aoede',
      onEvent: vi.fn(),
    });

    const callArgs = connectMock.mock.calls[0][0];
    expect(callArgs.model).toBe('gemini-3.8-live-custom');
    expect(
      callArgs.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,
    ).toBe('Aoede');
  });

  it('translates incoming audio chunks into Uint8Array VoiceEvent', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];

    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    const pcmData = Buffer.from([1, 2, 3, 4]);
    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: {
          parts: [
            {
              inlineData: {
                mimeType: 'audio/pcm;rate=24000',
                data: pcmData.toString('base64'),
              },
            },
          ],
        },
      },
    });

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('audio');
    if (events[0].type === 'audio') {
      expect(Array.from(events[0].chunk)).toEqual([1, 2, 3, 4]);
    }
  });

  it('translates transcripts, interruptions, and turn completion', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];

    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: {
          parts: [
            { text: 'What are the trade-offs of using optimistic locking?' },
          ],
        },
        inputTranscription: {
          text: 'I think optimistic locking avoids deadlocks.',
        },
        turnComplete: true,
      },
    });

    expect(events).toContainEqual({
      type: 'assistant_transcript',
      text: 'What are the trade-offs of using optimistic locking?',
    });
    expect(events).toContainEqual({
      type: 'user_transcript',
      text: 'I think optimistic locking avoids deadlocks.',
      final: true,
    });
    expect(events).toContainEqual({ type: 'turn_complete' });

    // Test interrupted event
    activeCallbacks.onmessage?.({
      serverContent: { interrupted: true },
    });
    expect(events).toContainEqual({ type: 'interrupted' });
  });

  it('sends audio chunks via realtimeInput with PCM format', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
    });

    const chunk = new Uint8Array([10, 20, 30]);
    session.sendAudio(chunk);

    expect(sendRealtimeInputMock).toHaveBeenCalledTimes(1);
    expect(sendRealtimeInputMock).toHaveBeenCalledWith({
      media: {
        data: Buffer.from(chunk).toString('base64'),
        mimeType: 'audio/pcm;rate=16000',
      },
    });
  });

  it('sends text input via sendClientContent over the same transport', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
    });

    session.sendText(
      'Optimistic locking checks version numbers before update.',
    );

    expect(sendClientContentMock).toHaveBeenCalledTimes(1);
    expect(sendClientContentMock).toHaveBeenCalledWith({
      turns: [
        {
          role: 'user',
          parts: [
            {
              text: 'Optimistic locking checks version numbers before update.',
            },
          ],
        },
      ],
      turnComplete: true,
    });
  });

  it('measures mic-to-first-audio latency and computes p50 running median', async () => {
    const session = new GeminiLiveVoiceSession();
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
      sessionId: 'sess-latency-test',
    });

    const originalNow = performance.now;
    let mockTime = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => mockTime);

    // Turn 1: user sends audio at t=1000
    session.sendAudio(new Uint8Array([1, 2]));

    // First audio received at t=1800 (latency = 800ms)
    mockTime = 1800;
    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { data: 'AQI=', mimeType: 'audio/pcm;rate=24000' } },
          ],
        },
      },
    });

    expect(session.getMetrics().turnLatenciesMs).toEqual([800]);
    expect(session.getMetrics().p50LatencyMs).toBe(800);
    expect(infoSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Mic-to-first-audio latency: 800ms (p50: 800ms, turn: 1, target: <1200ms)',
      ),
    );

    // Turn 2: user sends audio at t=3000
    mockTime = 3000;
    session.sendAudio(new Uint8Array([3, 4]));

    // First audio received at t=4000 (latency = 1000ms)
    mockTime = 4000;
    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { data: 'AwQ=', mimeType: 'audio/pcm;rate=24000' } },
          ],
        },
      },
    });

    expect(session.getMetrics().turnLatenciesMs).toEqual([800, 1000]);
    expect(session.getMetrics().p50LatencyMs).toBe(900);

    infoSpy.mockRestore();
    performance.now = originalNow;
  });

  it('degrades gracefully to text on provider error without dropping session (kill-switch test)', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];

    await session.connect({
      systemPrompt: 'Interviewer persona instructions',
      onEvent: (e) => events.push(e),
      sessionId: 'sess-killswitch',
    });

    generateMock.mockResolvedValue({
      text: 'How would you handle conflict resolution when the version mismatch occurs?',
      usage: { tokensIn: 50, tokensOut: 20 },
    });

    // Deliberate kill switch: provider crashes mid-session
    session.simulateProviderError('Upstream WebSocket terminated unexpectedly');

    expect(events).toContainEqual({
      type: 'error',
      message: 'Upstream WebSocket terminated unexpectedly',
    });
    expect(session.getMetrics().degradedToText).toBe(true);

    // Candidate sends answer via sendText without dropping session
    session.sendText(
      'I would retry with exponential backoff and refresh the record.',
    );

    // Allow promise resolution inside degraded text fallback
    await vi.waitFor(() => {
      expect(generateMock).toHaveBeenCalledTimes(1);
    });

    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        system: 'Interviewer persona instructions',
        messages: [
          {
            role: 'user',
            content:
              'I would retry with exponential backoff and refresh the record.',
          },
        ],
      }),
    );

    expect(events).toContainEqual({
      type: 'assistant_transcript',
      text: 'How would you handle conflict resolution when the version mismatch occurs?',
    });
    expect(events).toContainEqual({ type: 'turn_complete' });
  });

  it('throws when connecting while already connected', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
    });

    await expect(
      session.connect({
        systemPrompt: 'Prompt 2',
        onEvent: vi.fn(),
      }),
    ).rejects.toThrowError('Voice session is already connected');
  });

  it('throws VoiceSessionError when GEMINI_API_KEY is not set', async () => {
    delete process.env.GEMINI_API_KEY;
    const session = new GeminiLiveVoiceSession();

    await expect(
      session.connect({
        systemPrompt: 'Prompt',
        onEvent: vi.fn(),
      }),
    ).rejects.toThrowError('GEMINI_API_KEY is not set');
  });

  it('throws when sending text or audio after session is closed', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
    });
    await session.close();

    expect(() => session.sendAudio(new Uint8Array([1]))).toThrowError(
      'Voice session is closed',
    );
    expect(() => session.sendText('Hello')).toThrowError(
      'Voice session is closed',
    );
  });

  it('warns via error event when sendAudio is called while degraded', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    session.simulateProviderError('Disconnect');
    session.sendAudio(new Uint8Array([1, 2]));

    expect(events).toContainEqual({
      type: 'error',
      message:
        'Voice connection degraded to text mode. Please continue by sending text.',
    });
  });

  it('handles live transport send failure by falling back to text model', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    sendClientContentMock.mockImplementationOnce(() => {
      throw new Error('Socket write error');
    });

    generateMock.mockResolvedValueOnce({
      text: 'Follow up question after socket recovery.',
      usage: { tokensIn: 30, tokensOut: 10 },
    });

    session.sendText('Answer');

    await vi.waitFor(() => {
      expect(generateMock).toHaveBeenCalledTimes(1);
    });

    expect(events).toContainEqual({
      type: 'assistant_transcript',
      text: 'Follow up question after socket recovery.',
    });
    expect(events).toContainEqual({ type: 'turn_complete' });
  });

  it('throws NOT_CONNECTED when sendAudio is called before connect', () => {
    const session = new GeminiLiveVoiceSession();
    expect(() => session.sendAudio(new Uint8Array([1, 2]))).toThrowError(
      'Voice session is not connected',
    );
    try {
      session.sendAudio(new Uint8Array([1, 2]));
    } catch (err) {
      expect((err as VoiceSessionError).code).toBe('NOT_CONNECTED');
    }
  });

  it('redacts GEMINI_API_KEY from WebSocket error messages', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    activeCallbacks.onerror?.(
      new Error(
        'WebSocket connection failed: wss://generativelanguage.googleapis.com/ws?key=AIzaSySecretApiKey123&version=v1alpha',
      ),
    );

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('error');
    if (events[0].type === 'error') {
      expect(events[0].message).not.toContain('AIzaSySecretApiKey123');
      expect(events[0].message).toContain('key=[REDACTED]');
    }
  });

  it('clears liveSession on provider error allowing subsequent reconnection', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt 1',
      onEvent: vi.fn(),
    });

    session.simulateProviderError('Connection lost');
    expect(closeSessionMock).toHaveBeenCalledTimes(1);

    // Should be able to reconnect without ALREADY_CONNECTED error
    await expect(
      session.connect({
        systemPrompt: 'Prompt 2',
        onEvent: vi.fn(),
      }),
    ).resolves.not.toThrow();
    expect(connectMock).toHaveBeenCalledTimes(2);
  });

  it('buffers streaming transcript chunks into single alternating turns in conversationHistory', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];
    await session.connect({
      systemPrompt: 'Interviewer instructions',
      onEvent: (e) => events.push(e),
    });

    generateMock.mockResolvedValueOnce({
      text: 'Tell me more about WAL.',
      usage: { tokensIn: 40, tokensOut: 15 },
    });

    // User streams 2 input transcription chunks
    activeCallbacks.onmessage?.({
      serverContent: {
        inputTranscription: { text: 'Postgres uses', finished: false },
      },
    });
    activeCallbacks.onmessage?.({
      serverContent: {
        inputTranscription: { text: ' MVCC for concurrency.', finished: true },
      },
    });

    // Model streams 2 assistant chunks
    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: { parts: [{ text: 'How does VACUUM' }] },
      },
    });
    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: { parts: [{ text: ' clean up dead tuples?' }] },
        turnComplete: true,
      },
    });

    expect(events).toContainEqual({
      type: 'user_transcript',
      text: 'Postgres uses',
      final: false,
    });
    expect(events).toContainEqual({
      type: 'user_transcript',
      text: ' MVCC for concurrency.',
      final: true,
    });

    // Now simulate disconnect / degradation
    session.simulateProviderError('WebSocket drop');

    // Candidate sends answer via sendText
    session.sendText(
      'VACUUM scans pages and frees tuples where xmax is committed before current oldest xmin.',
    );

    await vi.waitFor(() => {
      expect(generateMock).toHaveBeenCalledTimes(1);
    });

    // Verify messages sent to model alternate strictly user -> assistant -> user
    const sentMessages = generateMock.mock.calls[0][0].messages;
    expect(sentMessages).toEqual([
      { role: 'user', content: 'Postgres uses MVCC for concurrency.' },
      { role: 'assistant', content: 'How does VACUUM clean up dead tuples?' },
      {
        role: 'user',
        content:
          'VACUUM scans pages and frees tuples where xmax is committed before current oldest xmin.',
      },
    ]);
  });

  it('does not duplicate user turn when live transport send fails and degrades', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
    });

    sendClientContentMock.mockImplementationOnce(() => {
      throw new Error('Socket write error');
    });

    generateMock.mockResolvedValueOnce({
      text: 'Response from fallback model.',
      usage: { tokensIn: 30, tokensOut: 10 },
    });

    session.sendText('Single user turn');

    await vi.waitFor(() => {
      expect(generateMock).toHaveBeenCalledTimes(1);
    });

    const sentMessages = generateMock.mock.calls[0][0].messages;
    expect(sentMessages).toEqual([
      { role: 'user', content: 'Single user turn' },
    ]);
  });

  it('aborts in-flight degraded text generation when session is closed', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    session.simulateProviderError('Simulated error');

    let aborted = false;
    generateMock.mockImplementationOnce(
      async ({ signal }: { signal?: AbortSignal }) => {
        signal?.addEventListener('abort', () => {
          aborted = true;
        });
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { text: 'Should not emit', usage: null };
      },
    );

    session.sendText('Prompt during degraded');
    await session.close();

    expect(aborted).toBe(true);
    expect(events).not.toContainEqual(
      expect.objectContaining({ type: 'assistant_transcript' }),
    );
  });

  it('aborts in-flight degraded text generation when interrupted', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    session.simulateProviderError('Simulated error');

    let aborted = false;
    generateMock.mockImplementationOnce(
      async ({ signal }: { signal?: AbortSignal }) => {
        signal?.addEventListener('abort', () => {
          aborted = true;
        });
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { text: 'Should not emit', usage: null };
      },
    );

    session.sendText('Prompt during degraded');
    session.interrupt();

    expect(aborted).toBe(true);
    expect(events).toContainEqual({ type: 'interrupted' });
    expect(events).not.toContainEqual(
      expect.objectContaining({ type: 'assistant_transcript' }),
    );
  });

  it('deduplicates interruption events when client interrupts before server confirms', async () => {
    const session = new GeminiLiveVoiceSession();
    const events: VoiceEvent[] = [];
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: (e) => events.push(e),
    });

    session.interrupt();
    expect(events.filter((e) => e.type === 'interrupted')).toHaveLength(1);

    // Server later sends interrupted: true for the same turn
    activeCallbacks.onmessage?.({
      serverContent: { interrupted: true },
    });
    expect(events.filter((e) => e.type === 'interrupted')).toHaveLength(1);

    // After turnComplete, next turn can be interrupted again
    activeCallbacks.onmessage?.({
      serverContent: { turnComplete: true },
    });
    activeCallbacks.onmessage?.({
      serverContent: { interrupted: true },
    });
    expect(events.filter((e) => e.type === 'interrupted')).toHaveLength(2);
  });

  it('measures latency from last user audio dispatch to first assistant audio chunk and ignores subsequent chunks in same turn', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
    });

    const originalNow = performance.now;
    let mockTime = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => mockTime);

    // User speaks for 1000ms, dispatching chunks at t=1000, 1500, 2000
    session.sendAudio(new Uint8Array([1]));
    mockTime = 1500;
    session.sendAudio(new Uint8Array([2]));
    mockTime = 2000;
    session.sendAudio(new Uint8Array([3]));

    // Assistant first audio chunk arrives at t=2800 (turnaround latency = 800ms)
    mockTime = 2800;
    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { data: 'AQI=', mimeType: 'audio/pcm;rate=24000' } },
          ],
        },
      },
    });

    // Subsequent audio chunks for the same turn do not re-record latency
    mockTime = 2900;
    activeCallbacks.onmessage?.({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { data: 'AwQ=', mimeType: 'audio/pcm;rate=24000' } },
          ],
        },
      },
    });

    expect(session.getMetrics().turnLatenciesMs).toEqual([800]);
    expect(session.getMetrics().turnCount).toBe(1);

    performance.now = originalNow;
  });

  it('closes cleanly and tears down connection idempotently', async () => {
    const session = new GeminiLiveVoiceSession();
    await session.connect({
      systemPrompt: 'Prompt',
      onEvent: vi.fn(),
    });

    await session.close();
    await session.close(); // idempotent
    expect(closeSessionMock).toHaveBeenCalledTimes(1);
  });
});
