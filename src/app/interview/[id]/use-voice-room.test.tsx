import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomView } from '@/lib/interview/session-view';
import type { VoiceSession } from '@/lib/voice';
import { useAudioPlayback } from './use-audio-playback';
import { useMicrophone } from './use-microphone';
import {
  useVoiceRoom,
  voiceAnnouncement,
  type UseVoiceRoomOptions,
} from './use-voice-room';

const mockView: RoomView = {
  sessionId: 'test-session-123',
  status: 'ACTIVE',
  prompt: {
    id: 'p1',
    content: 'Design a scalable notification system',
    isFollowUp: false,
  },
  transcript: [],
  practice: false,
  context: {
    topic: 'SYSTEM_DESIGN',
    style: 'CONVERSATIONAL',
    length: 'MEDIUM',
  },
};

describe('useVoiceRoom Hook (Tier-1 State Machine Tests)', () => {
  let mockVoiceSession: {
    connect: ReturnType<typeof vi.fn>;
    sendAudio: ReturnType<typeof vi.fn>;
    sendText: ReturnType<typeof vi.fn>;
    interrupt: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
    getMetrics: ReturnType<typeof vi.fn>;
  };

  let mockMicrophone: {
    status: 'idle' | 'granted' | 'denied' | 'error';
    isMuted: boolean;
    audioLevel: number;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    mute: ReturnType<typeof vi.fn>;
    unmute: ReturnType<typeof vi.fn>;
    toggleMute: ReturnType<typeof vi.fn>;
  };

  let mockPlayback: {
    isPlaying: boolean;
    isSuspended: boolean;
    playChunk: (chunk: Uint8Array) => void;
    stop: ReturnType<typeof vi.fn>;
    interrupt: ReturnType<typeof vi.fn>;
    resumeAudio: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.useFakeTimers();

    mockVoiceSession = {
      connect: vi.fn().mockResolvedValue(undefined),
      sendAudio: vi.fn(),
      sendText: vi.fn(),
      interrupt: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
      getMetrics: vi.fn().mockReturnValue({
        turnLatenciesMs: [],
        p50LatencyMs: null,
        turnCount: 0,
        degradedToText: false,
      }),
    };

    mockMicrophone = {
      status: 'granted',
      isMuted: false,
      audioLevel: 0,
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn(),
      mute: vi.fn().mockImplementation(() => {
        mockMicrophone.isMuted = true;
      }),
      unmute: vi.fn().mockImplementation(() => {
        mockMicrophone.isMuted = false;
      }),
      toggleMute: vi.fn().mockImplementation(() => {
        mockMicrophone.isMuted = !mockMicrophone.isMuted;
      }),
    };

    mockPlayback = {
      isPlaying: false,
      isSuspended: false,
      playChunk: vi.fn(),
      stop: vi.fn(),
      interrupt: vi.fn(),
      resumeAudio: vi.fn().mockResolvedValue(undefined),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function renderVoiceRoom(overrides?: Partial<UseVoiceRoomOptions>) {
    return renderHook(() =>
      useVoiceRoom({
        view: mockView,
        voiceSession: mockVoiceSession as unknown as VoiceSession,
        injectedMicrophone: mockMicrophone as unknown as ReturnType<
          typeof useMicrophone
        >,
        injectedPlayback: mockPlayback as unknown as ReturnType<
          typeof useAudioPlayback
        >,
        ...overrides,
      }),
    );
  }

  describe('voiceAnnouncement logic', () => {
    it('returns announcements for terminal and special room phases', () => {
      expect(
        voiceAnnouncement(
          'voice',
          'candidate-speaking',
          'complete',
          null,
          null,
        ),
      ).toBe('This interview is complete. Your report is being prepared.');
      expect(
        voiceAnnouncement('voice', 'candidate-speaking', 'failed', null, null),
      ).toBe('This session ended unexpectedly.');
      expect(
        voiceAnnouncement('voice', 'candidate-speaking', 'expired', null, null),
      ).toBe('This session has expired.');
      expect(
        voiceAnnouncement('voice', 'candidate-speaking', 'waiting', null, null),
      ).toBe('Interviewer is responding.');
    });

    it('returns announcements for voice stages', () => {
      expect(
        voiceAnnouncement('voice', 'interviewer-speaking', 'idle', null, null),
      ).toBe('Interviewer speaking.');
      expect(
        voiceAnnouncement('voice', 'candidate-speaking', 'idle', null, null),
      ).toBe('Listening. Your microphone is active.');
      expect(voiceAnnouncement('voice', 'muted', 'idle', null, null)).toBe(
        'Microphone muted.',
      );
      expect(
        voiceAnnouncement('voice', 'deliberate-pause', 'idle', null, null),
      ).toBe('Response received. The room is holding.');
      expect(
        voiceAnnouncement('voice', 'interrupted', 'idle', null, null),
      ).toBe('Listening. Interviewer playback stopped.');
    });

    it('returns text mode announcements when degraded', () => {
      expect(
        voiceAnnouncement(
          'text',
          'candidate-speaking',
          'idle',
          { content: 'What about caching?', isFollowUp: true },
          'voice-unavailable',
        ),
      ).toBe('Voice connection unavailable. Continuing in text mode.');

      expect(
        voiceAnnouncement(
          'text',
          'candidate-speaking',
          'idle',
          { content: 'What about caching?', isFollowUp: true },
          null,
        ),
      ).toBe('Follow-up. What about caching?');
    });
  });

  describe('initialization and sub-states', () => {
    it('initializes in voice mode with candidate-speaking stage', () => {
      const { result } = renderVoiceRoom();
      expect(result.current.mode).toBe('voice');
      expect(result.current.voiceStage).toBe('candidate-speaking');
      expect(result.current.degradationReason).toBe(null);
      expect(result.current.micError).toBe(false);
    });

    it('handles mute and unmute transitions', () => {
      const { result } = renderVoiceRoom();

      act(() => {
        result.current.toggleMute();
      });

      expect(mockMicrophone.mute).toHaveBeenCalledTimes(1);
      expect(result.current.voiceStage).toBe('muted');

      act(() => {
        result.current.toggleMute();
      });

      expect(mockMicrophone.unmute).toHaveBeenCalledTimes(1);
      expect(result.current.voiceStage).toBe('candidate-speaking');
    });

    it('transitions to deliberate-pause on finishAnswer()', () => {
      const { result } = renderVoiceRoom();

      act(() => {
        result.current.finishAnswer();
      });

      expect(result.current.voiceStage).toBe('deliberate-pause');
    });
  });

  describe('VoiceEvent processing', () => {
    it('handles audio chunk event by playing audio and transitioning to interviewer-speaking', async () => {
      const { result } = renderVoiceRoom();

      const chunk = new Uint8Array([1, 2, 3]);
      await act(async () => {
        await result.current.handleVoiceEvent({ type: 'audio', chunk });
      });

      expect(mockPlayback.playChunk).toHaveBeenCalledWith(chunk);
      expect(result.current.voiceStage).toBe('interviewer-speaking');
    });

    it('handles interrupted event by stopping playback and transitioning to interrupted', async () => {
      const { result } = renderVoiceRoom();

      await act(async () => {
        await result.current.handleVoiceEvent({ type: 'interrupted' });
      });

      expect(mockPlayback.interrupt).toHaveBeenCalledTimes(1);
      expect(result.current.voiceStage).toBe('interrupted');
    });

    it('commits completed turn to transcript and calls onPersistTurn', async () => {
      const onPersistTurn = vi.fn().mockResolvedValue(undefined);
      const { result } = renderVoiceRoom({ onPersistTurn });

      await act(async () => {
        await result.current.handleVoiceEvent({
          type: 'user_transcript',
          text: 'I would use a distributed message queue like Kafka.',
          final: true,
        });
        await result.current.handleVoiceEvent({
          type: 'assistant_transcript',
          text: 'How do you guarantee ordering?',
        });
        await result.current.handleVoiceEvent({ type: 'turn_complete' });
      });

      expect(result.current.room.state.transcript.length).toBe(2);
      expect(result.current.room.state.transcript[0].content).toBe(
        'I would use a distributed message queue like Kafka.',
      );
      expect(result.current.room.state.transcript[1].content).toBe(
        'How do you guarantee ordering?',
      );
      expect(onPersistTurn).toHaveBeenCalledWith({
        userContent: 'I would use a distributed message queue like Kafka.',
        interviewerContent: 'How do you guarantee ordering?',
      });
    });

    it('degrades to text mode on voice error and preserves transcript', async () => {
      const { result } = renderVoiceRoom();

      await act(async () => {
        await result.current.handleVoiceEvent({
          type: 'error',
          message: 'Gemini Live WebSocket connection closed',
        });
      });

      expect(result.current.mode).toBe('text');
      expect(result.current.degradationReason).toBe('voice-unavailable');
      expect(mockMicrophone.stop).toHaveBeenCalled();
      expect(mockPlayback.stop).toHaveBeenCalled();
      // Prompt remains intact
      expect(result.current.room.state.prompt?.content).toBe(
        'Design a scalable notification system',
      );
    });
  });

  describe('barge-in and VAD deliberate pause', () => {
    it('triggers barge-in if candidate speaks while interviewer is speaking', () => {
      const { result, rerender } = renderVoiceRoom();

      // Put stage into interviewer-speaking
      act(() => {
        result.current.handleVoiceEvent({
          type: 'audio',
          chunk: new Uint8Array(10),
        });
      });
      expect(result.current.voiceStage).toBe('interviewer-speaking');

      // Candidate starts speaking (energy > 0.05)
      mockMicrophone.audioLevel = 0.2;
      rerender();

      expect(mockPlayback.interrupt).toHaveBeenCalled();
      expect(mockVoiceSession.interrupt).toHaveBeenCalled();
      expect(result.current.voiceStage).toBe('interrupted');
    });

    it('triggers deliberate-pause after 1000ms silence following candidate speech', () => {
      const { result, rerender } = renderVoiceRoom();

      // User speaks
      mockMicrophone.audioLevel = 0.3;
      rerender();

      // User falls silent
      mockMicrophone.audioLevel = 0.01;
      rerender();

      expect(result.current.voiceStage).toBe('candidate-speaking');

      // Fast-forward 1000ms
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(result.current.voiceStage).toBe('deliberate-pause');
    });
  });

  describe('keyboard navigation', () => {
    it('Space interrupts when interviewer is speaking', () => {
      const { result } = renderVoiceRoom();

      act(() => {
        result.current.handleVoiceEvent({
          type: 'audio',
          chunk: new Uint8Array(10),
        });
      });
      expect(result.current.voiceStage).toBe('interviewer-speaking');

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      });

      expect(mockPlayback.interrupt).toHaveBeenCalled();
      expect(result.current.voiceStage).toBe('interrupted');
    });

    it('Space mutes when candidate is speaking, and unmutes when muted', () => {
      const { result } = renderVoiceRoom();
      expect(result.current.voiceStage).toBe('candidate-speaking');

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      });

      expect(mockMicrophone.mute).toHaveBeenCalled();
      expect(result.current.voiceStage).toBe('muted');

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      });

      expect(mockMicrophone.unmute).toHaveBeenCalled();
      expect(result.current.voiceStage).toBe('candidate-speaking');
    });

    it('I interrupts when interviewer is speaking', () => {
      const { result } = renderVoiceRoom();

      act(() => {
        result.current.handleVoiceEvent({
          type: 'audio',
          chunk: new Uint8Array(10),
        });
      });

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'i' }));
      });

      expect(mockPlayback.interrupt).toHaveBeenCalled();
      expect(result.current.voiceStage).toBe('interrupted');
    });

    it('T toggles transcript and Esc closes it', () => {
      const { result } = renderVoiceRoom();
      expect(result.current.room.state.transcriptOpen).toBe(false);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }));
      });
      expect(result.current.room.state.transcriptOpen).toBe(true);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(result.current.room.state.transcriptOpen).toBe(false);
    });

    it('does not intercept Space when target is a button or inside a dialog', () => {
      renderVoiceRoom();
      const button = document.createElement('button');
      document.body.appendChild(button);

      button.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'Space', bubbles: true }),
      );
      expect(mockMicrophone.mute).not.toHaveBeenCalled();
      expect(mockPlayback.interrupt).not.toHaveBeenCalled();

      document.body.removeChild(button);
    });
  });

  describe('safety timeouts and automatic connection', () => {
    it('times out after 8000ms in deliberate-pause and degrades to text mode', () => {
      const { result } = renderVoiceRoom();

      act(() => {
        result.current.finishAnswer();
      });
      expect(result.current.voiceStage).toBe('deliberate-pause');

      act(() => {
        vi.advanceTimersByTime(8000);
      });

      expect(result.current.mode).toBe('text');
      expect(result.current.degradationReason).toBe('voice-unavailable');
    });

    it('connects voice session with config from fetchVoiceConfig', async () => {
      const fetchVoiceConfig = vi.fn().mockResolvedValue({
        sessionId: 'session-1',
        systemPrompt: 'You are an interviewer',
        voice: 'Puck',
        apiKey: 'test-api-key',
      });

      renderVoiceRoom({ fetchVoiceConfig });

      await act(async () => {
        await Promise.resolve();
      });

      expect(fetchVoiceConfig).toHaveBeenCalledTimes(1);
      expect(mockVoiceSession.connect).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: 'session-1',
          systemPrompt: 'You are an interviewer',
          voice: 'Puck',
          apiKey: 'test-api-key',
        }),
      );
    });

    it('marks room phase complete when onPersistTurn returns isCompleted: true', async () => {
      const onPersistTurn = vi.fn().mockResolvedValue({ isCompleted: true });
      const { result } = renderVoiceRoom({ onPersistTurn });

      await act(async () => {
        await result.current.handleVoiceEvent({
          type: 'user_transcript',
          text: 'My answer',
          final: true,
        });
        await result.current.handleVoiceEvent({
          type: 'assistant_transcript',
          text: 'Great work, that concludes our interview.',
        });
        await result.current.handleVoiceEvent({ type: 'turn_complete' });
      });

      expect(result.current.room.state.phase).toBe('complete');
    });

    it('skips onPersistTurn when turn_complete has persisted: true and forwards endTurn on finishAnswer', async () => {
      const endTurn = vi.fn();
      const sessionWithEndTurn = {
        ...mockVoiceSession,
        endTurn,
      } as unknown as VoiceSession;
      const onPersistTurn = vi.fn();

      const { result } = renderVoiceRoom({
        voiceSession: sessionWithEndTurn,
        onPersistTurn,
      });

      act(() => {
        result.current.finishAnswer();
      });
      expect(endTurn).toHaveBeenCalledTimes(1);

      await act(async () => {
        await result.current.handleVoiceEvent({
          type: 'user_transcript',
          text: 'My spoken answer',
          final: true,
        });
        await result.current.handleVoiceEvent({
          type: 'assistant_transcript',
          text: 'Follow-up question',
        });
        await result.current.handleVoiceEvent({
          type: 'turn_complete',
          persisted: true,
          isCompleted: true,
        });
      });

      expect(onPersistTurn).not.toHaveBeenCalled();
      expect(result.current.room.state.phase).toBe('complete');
    });
  });
});
