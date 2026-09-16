'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type MicrophonePermissionStatus =
  'idle' | 'prompt' | 'granted' | 'denied' | 'error';

export interface UseMicrophoneOptions {
  onAudioChunk?: (chunk: Uint8Array) => void;
  autoStart?: boolean;
}

/**
 * Downsamples Float32Array audio samples from inputSampleRate to 16kHz linear PCM 16-bit.
 */
export function downsampleTo16k(
  buffer: Float32Array,
  inputSampleRate: number,
): Int16Array {
  if (inputSampleRate === 16000) {
    const output = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      const val = s < 0 ? s * 0x8000 : s * 0x7fff;
      output[i] = Math.round(val);
    }
    return output;
  }

  const ratio = inputSampleRate / 16000;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    const sample = count > 0 ? accum / count : buffer[offsetBuffer] || 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    const val = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    result[offsetResult] = Math.round(val);
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

/**
 * Converts Int16Array buffer to Uint8Array for binary transport.
 */
export function int16ToUint8Array(int16: Int16Array): Uint8Array {
  return new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
}

/**
 * Calculates normalized RMS audio volume/energy level (0.0 to 1.0).
 */
export function computeRmsLevel(buffer: Float32Array): number {
  if (buffer.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    sum += buffer[i] * buffer[i];
  }
  const rms = Math.sqrt(sum / buffer.length);
  return Math.min(1, Math.max(0, rms * 5));
}

export function useMicrophone({
  onAudioChunk,
  autoStart = false,
}: UseMicrophoneOptions = {}) {
  const [status, setStatus] = useState<MicrophonePermissionStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);
  const audioLevelRef = useRef(audioLevel);
  const lastAudioLevelUpdateRef = useRef(0);
  const isMutedRef = useRef(isMuted);
  const onAudioChunkRef = useRef(onAudioChunk);

  useEffect(() => {
    isMutedRef.current = isMuted;
    onAudioChunkRef.current = onAudioChunk;
  });

  const stop = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (muteGainRef.current) {
      muteGainRef.current.disconnect();
      muteGainRef.current = null;
    }
    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setAudioLevel(0);
    audioLevelRef.current = 0;
  }, []);

  const start = useCallback(async () => {
    stop();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setStatus('error');
      return;
    }

    setStatus('prompt');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;
      setStatus('granted');

      // Create AudioContext
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;

      if (!AudioContextClass) {
        setStatus('error');
        return;
      }

      const audioContext = new AudioContextClass();
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      sourceRef.current = source;

      // 4096 buffer size yields ~92ms latency at 44.1kHz / ~85ms at 48kHz
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event: AudioProcessingEvent) => {
        const inputData = event.inputBuffer.getChannelData(0);

        if (isMutedRef.current) {
          if (audioLevelRef.current !== 0) {
            audioLevelRef.current = 0;
            setAudioLevel(0);
          }
          return;
        }

        const level = computeRmsLevel(inputData);
        const wasActive = audioLevelRef.current > 0.05;
        const isActive = level > 0.05;
        const now = Date.now();
        audioLevelRef.current = level;

        // Throttle React state updates: update immediately on activity crossing,
        // or every 200ms when actively speaking to avoid 12 FPS full-tree re-renders.
        if (
          wasActive !== isActive ||
          now - lastAudioLevelUpdateRef.current > 200
        ) {
          lastAudioLevelUpdateRef.current = now;
          setAudioLevel(level);
        }

        const pcm16 = downsampleTo16k(inputData, audioContext.sampleRate);
        const chunk = int16ToUint8Array(pcm16);

        onAudioChunkRef.current?.(chunk);
      };

      source.connect(processor);

      // Connect through a silent GainNode to prevent microphone feedback loop
      if (typeof audioContext.createGain === 'function') {
        const muteGain = audioContext.createGain();
        muteGain.gain.setValueAtTime(0, audioContext.currentTime);
        processor.connect(muteGain);
        muteGain.connect(audioContext.destination);
        muteGainRef.current = muteGain;
      } else {
        processor.connect(audioContext.destination);
      }

      // Handle track endings (e.g. unplugged microphone)
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          setStatus('error');
          stop();
        };
      });
    } catch (err: unknown) {
      const name =
        err instanceof Error
          ? err.name
          : typeof err === 'object' && err !== null && 'name' in err
            ? String((err as { name: unknown }).name)
            : '';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setStatus('denied');
      } else {
        setStatus('error');
      }
      stop();
    }
  }, [stop]);

  const mute = useCallback(() => {
    setIsMuted(true);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
    }
    setAudioLevel(0);
  }, []);

  const unmute = useCallback(() => {
    setIsMuted(false);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (isMuted) {
      unmute();
    } else {
      mute();
    }
  }, [isMuted, mute, unmute]);

  useEffect(() => {
    if (autoStart) {
      const timer = setTimeout(() => {
        void start();
      }, 0);
      return () => {
        clearTimeout(timer);
        stop();
      };
    }
    return () => {
      stop();
    };
  }, [autoStart, start, stop]);

  return {
    status,
    isMuted,
    audioLevel,
    start,
    stop,
    mute,
    unmute,
    toggleMute,
  };
}
