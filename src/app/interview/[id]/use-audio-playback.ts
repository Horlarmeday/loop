'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseAudioPlaybackOptions {
  onPlaybackEnd?: () => void;
  sampleRate?: number; // default 24000
}

/**
 * Converts 16-bit linear PCM (little-endian) byte buffer to Float32Array (-1.0 to 1.0).
 * Uses DataView to safely support unaligned (odd) byteOffset buffers without throwing RangeError.
 */
export function pcm16ToFloat32(bytes: Uint8Array): Float32Array {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  const dataView = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  );
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = dataView.getInt16(i * 2, true) / 32768.0;
  }
  return float32;
}

export function useAudioPlayback({
  onPlaybackEnd,
  sampleRate = 24000,
}: UseAudioPlaybackOptions = {}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSuspended, setIsSuspended] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef<number>(0);
  const endTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPlaybackEndRef = useRef(onPlaybackEnd);

  useEffect(() => {
    onPlaybackEndRef.current = onPlaybackEnd;
  });

  const getOrCreateContext = useCallback(() => {
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      return audioContextRef.current;
    }

    const AudioContextClass =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : null;

    if (!AudioContextClass) return null;

    const ctx = new AudioContextClass();
    audioContextRef.current = ctx;

    if (ctx.state === 'suspended') {
      setIsSuspended(true);
    }

    return ctx;
  }, []);

  const resumeAudio = useCallback(async () => {
    const ctx = getOrCreateContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
        setIsSuspended(false);
        if (activeSourcesRef.current.length > 0 && !endTimeoutRef.current) {
          const remainingTimeMs = Math.max(
            0,
            (nextStartTimeRef.current - ctx.currentTime) * 1000,
          );
          endTimeoutRef.current = setTimeout(() => {
            setIsPlaying(false);
            activeSourcesRef.current = [];
            nextStartTimeRef.current = 0;
            onPlaybackEndRef.current?.();
          }, remainingTimeMs + 50);
        }
      } catch (err) {
        console.warn('Failed to resume AudioContext:', err);
      }
    }
  }, [getOrCreateContext]);

  const stop = useCallback(() => {
    if (endTimeoutRef.current) {
      clearTimeout(endTimeoutRef.current);
      endTimeoutRef.current = null;
    }

    // Instantly stop and disconnect all scheduled audio nodes
    for (const source of activeSourcesRef.current) {
      try {
        source.stop(0);
        source.disconnect();
      } catch {
        // Source may already have completed
      }
    }
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;
    setIsPlaying(false);
  }, []);

  const playChunk = useCallback(
    (chunk: Uint8Array) => {
      if (chunk.length === 0) return;

      const ctx = getOrCreateContext();
      if (!ctx) return;

      if (ctx.state === 'suspended') {
        setIsSuspended(true);
      }

      const float32Data = pcm16ToFloat32(chunk);
      if (float32Data.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, float32Data.length, sampleRate);
      audioBuffer.copyToChannel(
        float32Data as unknown as Float32Array<ArrayBuffer>,
        0,
      );

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startTime = Math.max(now, nextStartTimeRef.current);
      source.start(startTime);

      const duration = audioBuffer.duration;
      nextStartTimeRef.current = startTime + duration;
      activeSourcesRef.current.push(source);

      setIsPlaying(true);

      const completePlayback = () => {
        if (endTimeoutRef.current) {
          clearTimeout(endTimeoutRef.current);
          endTimeoutRef.current = null;
        }
        setIsPlaying(false);
        activeSourcesRef.current = [];
        nextStartTimeRef.current = 0;
        onPlaybackEndRef.current?.();
      };

      // Native onended event on the source node
      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter(
          (s) => s !== source,
        );
        if (activeSourcesRef.current.length === 0) {
          completePlayback();
        }
      };

      // Handle end of playback via timer fallback (only while context is running)
      if (ctx.state === 'running') {
        if (endTimeoutRef.current) {
          clearTimeout(endTimeoutRef.current);
        }

        const remainingTimeMs = Math.max(
          0,
          (nextStartTimeRef.current - now) * 1000,
        );
        endTimeoutRef.current = setTimeout(() => {
          completePlayback();
        }, remainingTimeMs + 50);
      }
    },
    [getOrCreateContext, sampleRate],
  );

  useEffect(() => {
    return () => {
      stop();
      if (
        audioContextRef.current &&
        audioContextRef.current.state !== 'closed'
      ) {
        void audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
    };
  }, [stop]);

  return {
    isPlaying,
    isSuspended,
    playChunk,
    stop,
    interrupt: stop,
    resumeAudio,
  };
}
