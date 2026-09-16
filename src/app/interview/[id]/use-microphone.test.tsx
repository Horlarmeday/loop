import { renderHook, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeRmsLevel,
  downsampleTo16k,
  int16ToUint8Array,
  useMicrophone,
} from './use-microphone';

describe('Microphone PCM Utilities (Tier-1 Tests)', () => {
  it('downsamples Float32Array from 16kHz directly to Int16Array', () => {
    const input = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const output = downsampleTo16k(input, 16000);

    expect(output.length).toBe(5);
    expect(output[0]).toBe(0);
    expect(output[1]).toBe(Math.round(0.5 * 0x7fff));
    expect(output[2]).toBe(Math.round(-0.5 * 0x8000));
    expect(output[3]).toBe(0x7fff);
    expect(output[4]).toBe(-0x8000);
  });

  it('downsamples from 48kHz to 16kHz (3:1 ratio)', () => {
    // 4800 samples at 48kHz should produce 1600 samples at 16kHz
    const input = new Float32Array(4800).fill(0.25);
    const output = downsampleTo16k(input, 48000);

    expect(output.length).toBe(1600);
    expect(output[0]).toBe(Math.round(0.25 * 0x7fff));
  });

  it('downsamples from 44.1kHz to 16kHz with correct proportional length', () => {
    const input = new Float32Array(4410).fill(0.1);
    const output = downsampleTo16k(input, 44100);

    // 4410 / (44100/16000) = 1600
    expect(output.length).toBe(1600);
  });

  it('converts Int16Array to binary Uint8Array', () => {
    const int16 = new Int16Array([100, -200, 300]);
    const uint8 = int16ToUint8Array(int16);

    expect(uint8.byteLength).toBe(6);
    expect(uint8 instanceof Uint8Array).toBe(true);
  });

  it('calculates RMS volume level and clamps between 0 and 1', () => {
    expect(computeRmsLevel(new Float32Array([]))).toBe(0);
    expect(computeRmsLevel(new Float32Array([0, 0, 0, 0]))).toBe(0);

    const activeSignal = new Float32Array([0.5, -0.5, 0.5, -0.5]);
    const level = computeRmsLevel(activeSignal);
    expect(level).toBeGreaterThan(0);
    expect(level).toBeLessThanOrEqual(1);

    const loudSignal = new Float32Array([1.0, 1.0, 1.0, 1.0]);
    expect(computeRmsLevel(loudSignal)).toBe(1);
  });
});

describe('useMicrophone Hook (Tier-1 Component Tests)', () => {
  let mockTrack: {
    enabled: boolean;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
  };
  let mockStream: {
    getTracks: () => unknown[];
    getAudioTracks: () => unknown[];
  };
  let mockAudioContext: {
    sampleRate: number;
    state: string;
    createMediaStreamSource: ReturnType<typeof vi.fn>;
    createScriptProcessor: ReturnType<typeof vi.fn>;
    createGain: ReturnType<typeof vi.fn>;
    destination: object;
    close: ReturnType<typeof vi.fn>;
  };
  let mockProcessor: {
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    onaudioprocess: ((e: unknown) => void) | null;
  };
  let mockSource: {
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockTrack = {
      enabled: true,
      stop: vi.fn(),
      onended: null,
    };
    mockStream = {
      getTracks: () => [mockTrack],
      getAudioTracks: () => [mockTrack],
    };

    mockProcessor = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      onaudioprocess: null,
    };

    mockSource = {
      connect: vi.fn(),
      disconnect: vi.fn(),
    };

    const mockGain = {
      gain: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    };

    mockAudioContext = {
      sampleRate: 48000,
      state: 'running',
      createMediaStreamSource: vi.fn().mockReturnValue(mockSource),
      createScriptProcessor: vi.fn().mockReturnValue(mockProcessor),
      createGain: vi.fn().mockReturnValue(mockGain),
      destination: {},
      close: vi.fn().mockResolvedValue(undefined),
    };

    function MockAudioContext(this: unknown) {
      Object.assign(this as object, mockAudioContext);
    }

    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('webkitAudioContext', MockAudioContext);

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue(mockStream),
      },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('initializes in idle status and grants mic permission upon start', async () => {
    const { result } = renderHook(() => useMicrophone());

    expect(result.current.status).toBe('idle');
    expect(result.current.isMuted).toBe(false);

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe('granted');
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  });

  it('handles permission denial gracefully', async () => {
    const notAllowedError = new DOMException(
      'Permission denied',
      'NotAllowedError',
    );
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockRejectedValue(
      notAllowedError,
    );

    const { result } = renderHook(() => useMicrophone());

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe('denied');
  });

  it('handles microphone hardware error', async () => {
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockRejectedValue(
      new Error('Hardware disconnected'),
    );

    const { result } = renderHook(() => useMicrophone());

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe('error');
  });

  it('manages mute and unmute states and toggles track.enabled', async () => {
    const { result } = renderHook(() => useMicrophone());

    await act(async () => {
      await result.current.start();
    });

    act(() => {
      result.current.mute();
    });

    expect(result.current.isMuted).toBe(true);
    expect(mockTrack.enabled).toBe(false);

    act(() => {
      result.current.unmute();
    });

    expect(result.current.isMuted).toBe(false);
    expect(mockTrack.enabled).toBe(true);

    act(() => {
      result.current.toggleMute();
    });
    expect(result.current.isMuted).toBe(true);
  });

  it('dispatches audio chunks through onAudioChunk when processor fires', async () => {
    const onAudioChunk = vi.fn();
    const { result } = renderHook(() => useMicrophone({ onAudioChunk }));

    await act(async () => {
      await result.current.start();
    });

    expect(mockProcessor.onaudioprocess).toBeDefined();

    const fakeInput = new Float32Array(4800).fill(0.3);
    const fakeEvent = {
      inputBuffer: {
        getChannelData: () => fakeInput,
      },
    };

    act(() => {
      mockProcessor.onaudioprocess!(fakeEvent);
    });

    expect(onAudioChunk).toHaveBeenCalledTimes(1);
    const chunk = onAudioChunk.mock.calls[0][0];
    expect(chunk instanceof Uint8Array).toBe(true);
    expect(chunk.length).toBe(1600 * 2);
  });

  it('suppresses audio chunks when muted', async () => {
    const onAudioChunk = vi.fn();
    const { result } = renderHook(() => useMicrophone({ onAudioChunk }));

    await act(async () => {
      await result.current.start();
    });

    act(() => {
      result.current.mute();
    });

    const fakeInput = new Float32Array(4800).fill(0.5);
    act(() => {
      mockProcessor.onaudioprocess!({
        inputBuffer: { getChannelData: () => fakeInput },
      });
    });

    expect(onAudioChunk).not.toHaveBeenCalled();
    expect(result.current.audioLevel).toBe(0);
  });

  it('stops media stream and cleans up audio context on stop', async () => {
    const { result } = renderHook(() => useMicrophone());

    await act(async () => {
      await result.current.start();
    });

    act(() => {
      result.current.stop();
    });

    expect(mockTrack.stop).toHaveBeenCalled();
    expect(mockProcessor.disconnect).toHaveBeenCalled();
    expect(mockAudioContext.close).toHaveBeenCalled();
  });
});
