import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pcm16ToFloat32, useAudioPlayback } from './use-audio-playback';

describe('useAudioPlayback & pcm16ToFloat32 (Tier-1 Component Tests)', () => {
  describe('pcm16ToFloat32 conversion utility', () => {
    it('converts empty Uint8Array to empty Float32Array', () => {
      const result = pcm16ToFloat32(new Uint8Array(0));
      expect(result.length).toBe(0);
    });

    it('converts 16-bit linear PCM little-endian byte buffer accurately', () => {
      // Create 4 samples: 0, 16384 (half scale), -32768 (min), 32767 (max)
      const buffer = new ArrayBuffer(8);
      const int16 = new Int16Array(buffer);
      int16[0] = 0;
      int16[1] = 16384;
      int16[2] = -32768;
      int16[3] = 32767;

      const uint8 = new Uint8Array(buffer);
      const float32 = pcm16ToFloat32(uint8);

      expect(float32.length).toBe(4);
      expect(float32[0]).toBe(0);
      expect(float32[1]).toBe(16384 / 32768);
      expect(float32[2]).toBe(-1.0);
      expect(float32[3]).toBe(32767 / 32768);
    });

    it('safely decodes unaligned byte buffers with odd byteOffset', () => {
      // Allocate buffer with 1 prepended byte offset (offset = 1)
      const raw = new Uint8Array([0xff, 0x00, 0x00, 0x00, 0x40]);
      const unaligned = raw.subarray(1); // byteOffset = 1
      expect(unaligned.byteOffset).toBe(1);

      // Should not throw RangeError: start offset of Int16Array should be a multiple of 2
      const float32 = pcm16ToFloat32(unaligned);
      expect(float32.length).toBe(2);
      expect(float32[0]).toBe(0);
      expect(float32[1]).toBe(16384 / 32768);
    });
  });

  describe('useAudioPlayback Hook', () => {
    let mockSources: {
      buffer: unknown;
      connect: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      onended: (() => void) | null;
    }[];

    let mockAudioContext: {
      state: string;
      currentTime: number;
      destination: object;
      createBuffer: ReturnType<typeof vi.fn>;
      createBufferSource: ReturnType<typeof vi.fn>;
      resume: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      vi.useFakeTimers();
      mockSources = [];

      mockAudioContext = {
        state: 'running',
        currentTime: 10,
        destination: {},
        createBuffer: vi
          .fn()
          .mockImplementation(
            (channels: number, length: number, sampleRate: number) => ({
              numberOfChannels: channels,
              length,
              sampleRate,
              duration: length / sampleRate,
              copyToChannel: vi.fn(),
            }),
          ),
        createBufferSource: vi.fn().mockImplementation(() => {
          const src = {
            buffer: null,
            connect: vi.fn(),
            disconnect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
            onended: null,
          };
          mockSources.push(src);
          return src;
        }),
        resume: vi.fn().mockImplementation(async () => {
          mockAudioContext.state = 'running';
        }),
        close: vi.fn().mockResolvedValue(undefined),
      };

      function MockAudioContext(this: unknown) {
        Object.assign(this as object, mockAudioContext);
      }

      vi.stubGlobal('AudioContext', MockAudioContext);
      vi.stubGlobal('webkitAudioContext', MockAudioContext);
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('initializes with idle state', () => {
      const { result } = renderHook(() => useAudioPlayback());
      expect(result.current.isPlaying).toBe(false);
      expect(result.current.isSuspended).toBe(false);
    });

    it('detects suspended AudioContext and resumes on resumeAudio()', async () => {
      mockAudioContext.state = 'suspended';
      const { result } = renderHook(() => useAudioPlayback());

      // Trigger context creation by calling resumeAudio
      await act(async () => {
        await result.current.resumeAudio();
      });

      expect(mockAudioContext.resume).toHaveBeenCalled();
      expect(result.current.isSuspended).toBe(false);
    });

    it('schedules playback of PCM chunk and sets isPlaying to true', () => {
      const { result } = renderHook(() => useAudioPlayback());

      // 4800 bytes = 2400 samples (at 24kHz = 0.1s duration)
      const chunk = new Uint8Array(4800);
      act(() => {
        result.current.playChunk(chunk);
      });

      expect(mockAudioContext.createBuffer).toHaveBeenCalledWith(
        1,
        2400,
        24000,
      );
      expect(mockSources.length).toBe(1);
      expect(mockSources[0].start).toHaveBeenCalledWith(10); // current time was 10
      expect(result.current.isPlaying).toBe(true);
    });

    it('queues multiple chunks sequentially without overlap', () => {
      const { result } = renderHook(() => useAudioPlayback());

      // 4800 bytes = 2400 samples at 24000Hz = 0.1s
      const chunk1 = new Uint8Array(4800);
      const chunk2 = new Uint8Array(4800);

      act(() => {
        result.current.playChunk(chunk1);
      });
      act(() => {
        result.current.playChunk(chunk2);
      });

      expect(mockSources.length).toBe(2);
      // First starts at now (10), duration 0.1s
      expect(mockSources[0].start).toHaveBeenCalledWith(10);
      // Second starts at 10 + 0.1 = 10.1s
      expect(mockSources[1].start).toHaveBeenCalledWith(10.1);
    });

    it('stops and disconnects all active audio nodes immediately on interrupt()', () => {
      const { result } = renderHook(() => useAudioPlayback());

      const chunk = new Uint8Array(4800);
      act(() => {
        result.current.playChunk(chunk);
      });

      expect(result.current.isPlaying).toBe(true);
      expect(mockSources.length).toBe(1);

      act(() => {
        result.current.interrupt();
      });

      expect(mockSources[0].stop).toHaveBeenCalledWith(0);
      expect(mockSources[0].disconnect).toHaveBeenCalled();
      expect(result.current.isPlaying).toBe(false);
    });

    it('fires onPlaybackEnd after all scheduled chunks finish', () => {
      const onPlaybackEnd = vi.fn();
      const { result } = renderHook(() => useAudioPlayback({ onPlaybackEnd }));

      // 2400 samples = 0.1s = 100ms
      const chunk = new Uint8Array(4800);
      act(() => {
        result.current.playChunk(chunk);
      });

      expect(onPlaybackEnd).not.toHaveBeenCalled();

      // Fast-forward past remainingTimeMs + 50 (100ms + 50ms = 150ms)
      act(() => {
        vi.advanceTimersByTime(200);
      });

      expect(onPlaybackEnd).toHaveBeenCalledTimes(1);
      expect(result.current.isPlaying).toBe(false);
    });

    it('cleans up on unmount by stopping sources and closing context', () => {
      const { result, unmount } = renderHook(() => useAudioPlayback());

      const chunk = new Uint8Array(4800);
      act(() => {
        result.current.playChunk(chunk);
      });

      unmount();

      expect(mockSources[0].stop).toHaveBeenCalledWith(0);
      expect(mockAudioContext.close).toHaveBeenCalled();
    });
  });
});
