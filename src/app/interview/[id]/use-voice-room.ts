'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomView, TurnView } from '@/lib/interview/session-view';
import type { VoiceEvent, VoiceProvider, VoiceSession } from '@/lib/voice';
import { useAudioPlayback } from './use-audio-playback';
import { useMicrophone } from './use-microphone';
import { toFailure, useRoom, type RoomPhase } from './use-room';
import { SessionOver, TurnFailed } from './live-room';
import type { VoiceStageState } from './voice-stage';

export type RoomMode = 'voice' | 'text';

export type DegradationReason =
  'voice-unavailable' | 'mic-unavailable' | 'user-choice' | null;

export interface UseVoiceRoomOptions {
  view: RoomView;
  voiceSession?: VoiceSession;
  injectedMicrophone?: ReturnType<typeof useMicrophone>;
  injectedPlayback?: ReturnType<typeof useAudioPlayback>;
  fetchVoiceConfig?: () => Promise<{
    sessionId: string;
    systemPrompt: string;
    voice?: string;
    apiKey?: string;
    token?: string;
    provider?: VoiceProvider;
    turnUrl?: string;
    ttsUrl?: string;
    ttsAvailable?: boolean;
    initialPrompt?: string;
  }>;
  onPersistTurn?: (turn: {
    userContent: string;
    interviewerContent: string;
  }) => Promise<{ isCompleted?: boolean } | TurnView | void>;
  onSubmitText?: (answer: string) => Promise<TurnView> | TurnView;
  initialMode?: RoomMode;
}

const SILENCE_THRESHOLD = 0.05;
const DELIBERATE_PAUSE_MS = 1000;

export function voiceAnnouncement(
  mode: RoomMode,
  voiceStage: VoiceStageState,
  roomPhase: RoomPhase,
  prompt: { content: string; isFollowUp: boolean } | null,
  degradationReason: DegradationReason,
): string {
  if (roomPhase === 'complete') {
    return 'This interview is complete. Your report is being prepared.';
  }
  if (roomPhase === 'failed') return 'This session ended unexpectedly.';
  if (roomPhase === 'expired') return 'This session has expired.';
  if (roomPhase === 'waiting') return 'Interviewer is responding.';

  if (mode === 'text') {
    if (degradationReason === 'voice-unavailable') {
      return 'Voice connection unavailable. Continuing in text mode.';
    }
    if (degradationReason === 'mic-unavailable') {
      return 'Microphone unavailable. Continuing in text mode.';
    }
    if (!prompt) return '';
    return prompt.isFollowUp ? `Follow-up. ${prompt.content}` : prompt.content;
  }

  if (voiceStage === 'interviewer-speaking') {
    return 'Interviewer speaking.';
  }
  if (voiceStage === 'candidate-speaking') {
    return 'Listening. Your microphone is active.';
  }
  if (voiceStage === 'muted') {
    return 'Microphone muted.';
  }
  if (voiceStage === 'deliberate-pause') {
    return 'Response received. The room is holding.';
  }
  if (voiceStage === 'interrupted') {
    return 'Listening. Interviewer playback stopped.';
  }

  return '';
}

export function useVoiceRoom({
  view,
  voiceSession,
  injectedMicrophone,
  injectedPlayback,
  fetchVoiceConfig,
  onPersistTurn,
  onSubmitText,
  initialMode,
}: UseVoiceRoomOptions) {
  const room = useRoom(view);
  const [mode, setMode] = useState<RoomMode>(initialMode ?? 'voice');
  const [voiceStage, setVoiceStage] =
    useState<VoiceStageState>('candidate-speaking');
  const [degradationReason, setDegradationReason] =
    useState<DegradationReason>(null);

  const voiceSessionRef = useRef<VoiceSession | null>(voiceSession ?? null);

  useEffect(() => {
    voiceSessionRef.current = voiceSession ?? null;
  }, [voiceSession]);

  const currentTurnUserTranscriptRef = useRef('');
  const currentTurnAssistantTranscriptRef = useRef('');
  const hasAudioThisTurnRef = useRef(false);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deliberatePauseTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const hasSpokenRef = useRef(false);

  // Audio Playback Hook
  const onPlaybackEnd = useCallback(() => {
    setVoiceStage((prev) =>
      prev === 'interviewer-speaking' ? 'candidate-speaking' : prev,
    );
  }, []);

  const defaultPlayback = useAudioPlayback({ onPlaybackEnd });
  const playback = injectedPlayback ?? defaultPlayback;

  // Audio Capture Hook
  const onAudioChunk = useCallback((chunk: Uint8Array) => {
    if (voiceSessionRef.current) {
      try {
        voiceSessionRef.current.sendAudio(chunk);
      } catch {
        // Safe send
      }
    }
  }, []);

  const defaultMicrophone = useMicrophone({
    onAudioChunk,
    autoStart: (initialMode ?? 'voice') === 'voice',
  });
  const mic = injectedMicrophone ?? defaultMicrophone;
  const micError = mic.status === 'denied' || mic.status === 'error';

  // Interrupt action
  const interrupt = useCallback(() => {
    playback.interrupt();
    voiceSessionRef.current?.interrupt();
    setVoiceStage('interrupted');
  }, [playback]);

  // Toggle Mute action
  const toggleMute = useCallback(() => {
    if (mic.isMuted) {
      mic.unmute();
      setVoiceStage('candidate-speaking');
    } else {
      mic.mute();
      setVoiceStage('muted');
    }
  }, [mic]);

  // Downgrade / Degrade to text mode
  const continueInText = useCallback(
    (reason: DegradationReason = 'user-choice') => {
      if (deliberatePauseTimeoutRef.current) {
        clearTimeout(deliberatePauseTimeoutRef.current);
        deliberatePauseTimeoutRef.current = null;
      }
      mic.stop();
      playback.stop();
      setMode('text');
      setDegradationReason(reason);
    },
    [mic, playback],
  );

  // Finish Answer action
  const finishAnswer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    hasSpokenRef.current = false;
    setVoiceStage('deliberate-pause');
    voiceSessionRef.current?.endTurn?.();

    if (deliberatePauseTimeoutRef.current) {
      clearTimeout(deliberatePauseTimeoutRef.current);
    }
    deliberatePauseTimeoutRef.current = setTimeout(() => {
      deliberatePauseTimeoutRef.current = null;
      console.warn('Voice session response timed out in deliberate-pause');
      continueInText('voice-unavailable');
    }, 8000);
  }, [continueInText]);

  // Retry microphone
  const retryMicrophone = useCallback(async () => {
    await mic.start();
  }, [mic]);

  // Handle voice session events
  const handleVoiceEvent = useCallback(
    async (event: VoiceEvent) => {
      if (deliberatePauseTimeoutRef.current) {
        clearTimeout(deliberatePauseTimeoutRef.current);
        deliberatePauseTimeoutRef.current = null;
      }

      switch (event.type) {
        case 'audio': {
          hasAudioThisTurnRef.current = true;
          playback.playChunk(event.chunk);
          setVoiceStage('interviewer-speaking');
          break;
        }
        case 'assistant_transcript': {
          currentTurnAssistantTranscriptRef.current += event.text;
          break;
        }
        case 'user_transcript': {
          currentTurnUserTranscriptRef.current += event.text;
          break;
        }
        case 'interrupted': {
          hasAudioThisTurnRef.current = false;
          playback.interrupt();
          setVoiceStage('interrupted');
          break;
        }
        case 'turn_complete': {
          const userContent = currentTurnUserTranscriptRef.current.trim();
          const assistantContent =
            currentTurnAssistantTranscriptRef.current.trim();
          const hadAudio = hasAudioThisTurnRef.current;

          currentTurnUserTranscriptRef.current = '';
          currentTurnAssistantTranscriptRef.current = '';
          hasAudioThisTurnRef.current = false;

          room.appendVoiceTurn({
            userContent,
            assistantContent,
            isCompleted: event.isCompleted,
          });

          if (
            !event.persisted &&
            onPersistTurn &&
            (userContent || assistantContent)
          ) {
            try {
              const res = await onPersistTurn({
                userContent,
                interviewerContent: assistantContent,
              });
              if (
                res &&
                typeof res === 'object' &&
                'isCompleted' in res &&
                res.isCompleted
              ) {
                room.appendVoiceTurn({ isCompleted: true });
              }
            } catch (err) {
              if (err instanceof SessionOver) {
                room.appendVoiceTurn({ isCompleted: true });
              } else {
                console.warn('Failed to persist spoken turn to server:', err);
              }
            }
          }

          if (!playback.isPlaying && !hadAudio) {
            setVoiceStage('candidate-speaking');
          }
          break;
        }
        case 'error': {
          console.warn('Voice session encountered error:', event.message);
          continueInText('voice-unavailable');
          break;
        }
      }
    },
    [continueInText, onPersistTurn, playback, room],
  );

  // Connect voice session when in voice mode and voiceSession + fetchVoiceConfig are available
  useEffect(() => {
    if (mode !== 'voice' || !voiceSession || !fetchVoiceConfig) return;

    let mounted = true;
    let connected = false;

    async function connectVoice() {
      try {
        const config = await fetchVoiceConfig!();
        if (!mounted) return;
        await voiceSession!.connect({
          ...config,
          onEvent: (event) => {
            if (mounted) {
              void handleVoiceEvent(event);
            }
          },
        });
        connected = true;
      } catch (err) {
        if (!mounted) return;
        console.warn('Failed to connect voice session:', err);
        continueInText('voice-unavailable');
      }
    }

    void connectVoice();

    return () => {
      mounted = false;
      if (connected) {
        void voiceSession.close().catch(() => {});
      }
    };
  }, [fetchVoiceConfig, handleVoiceEvent, mode, voiceSession, continueInText]);

  // Monitor candidate speech level for VAD & Barge-in
  useEffect(() => {
    if (mode !== 'voice') return;

    const level = mic.audioLevel;

    // Barge-in: if interviewer is speaking and candidate speaks
    if (
      voiceStage === 'interviewer-speaking' &&
      level > SILENCE_THRESHOLD &&
      !mic.isMuted
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      interrupt();
      return;
    }

    // Candidate speaking VAD detection
    if (
      (voiceStage === 'candidate-speaking' || voiceStage === 'interrupted') &&
      !mic.isMuted
    ) {
      if (level > SILENCE_THRESHOLD) {
        hasSpokenRef.current = true;
        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
      } else if (hasSpokenRef.current && !silenceTimerRef.current) {
        // Silence detected after speaking -> start 1000ms deliberate pause timer
        silenceTimerRef.current = setTimeout(() => {
          finishAnswer();
        }, DELIBERATE_PAUSE_MS);
      }
    }
  }, [finishAnswer, interrupt, mic.isMuted, mic.audioLevel, mode, voiceStage]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
      }
      if (deliberatePauseTimeoutRef.current) {
        clearTimeout(deliberatePauseTimeoutRef.current);
      }
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Don't hijack keystrokes if typing in input/textarea, clicking buttons, or dialog is open
      const target = event.target;
      const element = target instanceof Element ? target : null;
      const isInteractive =
        element &&
        (element.tagName === 'TEXTAREA' ||
          element.tagName === 'INPUT' ||
          element.tagName === 'BUTTON' ||
          element.tagName === 'SELECT' ||
          (element as HTMLElement).isContentEditable ||
          Boolean(element.closest('dialog, [role="dialog"]')));

      if (event.key === 'Escape') {
        if (room.state.transcriptOpen && !room.state.endDialogOpen) {
          event.preventDefault();
          room.toggleTranscript();
        }
        return;
      }

      if (isInteractive || room.state.endDialogOpen) return;

      if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        room.toggleTranscript();
        return;
      }

      if (mode === 'voice') {
        if (event.code === 'Space') {
          event.preventDefault();
          if (voiceStage === 'interviewer-speaking') {
            interrupt();
          } else {
            toggleMute();
          }
          return;
        }

        if (event.key === 'i' || event.key === 'I') {
          if (voiceStage === 'interviewer-speaking') {
            event.preventDefault();
            interrupt();
          }
          return;
        }

        if (event.key === 'm' || event.key === 'M') {
          event.preventDefault();
          toggleMute();
          return;
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interrupt, mode, room, toggleMute, voiceStage]);

  const submitTextTurn = useCallback(
    async (answer: string) => {
      if (!onSubmitText || answer.trim().length === 0) return;
      if (room.state.failure && !room.state.failure.retryable) return;
      if (room.state.phase === 'waiting') return;

      room.beginTurn();
      try {
        const turn = await onSubmitText(answer);
        if (!turn || typeof turn.isCompleted !== 'boolean') {
          throw new Error('Unusable turn');
        }
        room.completeTurn(turn);
      } catch (error) {
        if (error instanceof SessionOver) {
          room.endSession();
          return;
        }
        if (error instanceof TurnFailed) {
          room.failTurn(error.failure);
          return;
        }
        room.failTurn(toFailure(503)!);
      }
    },
    [onSubmitText, room],
  );

  return {
    room,
    mode,
    voiceStage,
    degradationReason,
    micError,
    mic,
    playback,
    interrupt,
    toggleMute,
    finishAnswer,
    continueInText,
    retryMicrophone,
    handleVoiceEvent,
    submitTextTurn,
    announcement: voiceAnnouncement(
      mode,
      voiceStage,
      room.state.phase,
      room.state.prompt,
      degradationReason,
    ),
  };
}
