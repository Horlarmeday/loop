'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { RoomView, TurnView } from '@/lib/interview/session-view';
import {
  createVoiceSession,
  type VoiceProvider,
  type VoiceSession,
} from '@/lib/voice';
import { Room } from './room';
import { toFailure, type RoomFailure } from './use-room';
import type { RoomMode } from './use-voice-room';

export class TurnFailed extends Error {
  readonly failure: RoomFailure;

  constructor(failure: RoomFailure) {
    super(failure.kind);
    this.name = 'TurnFailed';
    this.failure = failure;
  }
}

/**
 * The server says this interview is already over.
 *
 * ! Distinct from TurnFailed because it is not a failure: 409 is the server
 * ! reporting a state change this tab missed — a concurrent end, a second tab,
 * ! or the turn cap completing the session on the previous turn. Folding it
 * ! into a retryable provider banner told the user the interviewer was
 * ! "temporarily unavailable" and offered a Retry that could only 409 again.
 */
export class SessionOver extends Error {
  constructor() {
    super('session-over');
    this.name = 'SessionOver';
  }
}

// ! 409 is the only status meaning "already over". 403 and 404 are left to the
// ! generic paths: they indicate the room is looking at a session it may not
// ! have, which is a different problem from one that has ended.
const SESSION_OVER_STATUS = 409;

export interface LiveRoomProps {
  view: RoomView;
  initialMode?: RoomMode;
  injectedVoiceSession?: VoiceSession;
}

/**
 * Owns the network so `Room` stays a pure function of state, and so the page
 * above it stays a server component.
 */
export function LiveRoom({
  view,
  initialMode = 'voice',
  injectedVoiceSession,
}: LiveRoomProps) {
  const router = useRouter();
  const [createdSession] = useState<VoiceSession | null>(() =>
    !injectedVoiceSession && initialMode === 'voice' && view.status === 'ACTIVE'
      ? createVoiceSession({ provider: 'auto' })
      : null,
  );
  const voiceSession = injectedVoiceSession ?? createdSession;
  const voiceSessionRef = useRef<VoiceSession | null>(voiceSession);

  useEffect(() => {
    voiceSessionRef.current = voiceSession;
  }, [voiceSession]);

  useEffect(() => {
    return () => {
      void voiceSessionRef.current?.close().catch(() => {});
      voiceSessionRef.current = null;
    };
  }, []);

  // ! The router lives here rather than in Room, which stays a pure function of
  // ! state. TerminalState has always rendered "Return to Loop" behind an
  // ! optional onLeave that nothing passed, so every ending was a dead end
  // ! until the doorway at / existed to return to (#32).
  const leave = useCallback(() => router.push('/'), [router]);
  const viewReport = useCallback(
    () => router.push(`/interview/${view.sessionId}/report`),
    [router, view.sessionId],
  );

  const fetchVoiceConfig = useCallback(async () => {
    const response = await fetch(`/api/sessions/${view.sessionId}/voice`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error(
        `Failed to fetch voice configuration: ${response.status}`,
      );
    }
    return (await response.json()) as {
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
    };
  }, [view.sessionId]);

  const submitAnswer = useCallback(
    async (answer: string): Promise<TurnView> => {
      try {
        const response = await fetch(
          `/api/sessions/${view.sessionId}/messages`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: answer }),
          },
        );

        if (response.status === SESSION_OVER_STATUS) {
          throw new SessionOver();
        }

        if (!response.ok) {
          throw new TurnFailed(toFailure(response.status) ?? toFailure(503)!);
        }

        return (await response.json()) as TurnView;
      } catch (error) {
        if (error instanceof TurnFailed || error instanceof SessionOver) {
          throw error;
        }
        // A dropped connection is indistinguishable from an unavailable
        // provider from in here, and both are worth retrying.
        throw new TurnFailed(toFailure(503)!);
      }
    },
    [view.sessionId],
  );

  const persistSpokenTurn = useCallback(
    async (turn: { userContent: string; interviewerContent: string }) => {
      if (!turn.userContent.trim() && !turn.interviewerContent.trim()) return;
      try {
        const response = await fetch(
          `/api/sessions/${view.sessionId}/voice/turn`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(turn),
          },
        );

        if (response.status === SESSION_OVER_STATUS) {
          throw new SessionOver();
        }

        if (!response.ok) {
          throw new Error(`Failed to persist spoken turn: ${response.status}`);
        }

        return (await response.json()) as { isCompleted?: boolean };
      } catch (error) {
        if (error instanceof SessionOver) throw error;
        console.warn('Failed to persist spoken turn to server:', error);
      }
    },
    [view.sessionId],
  );

  const endSession = useCallback(async () => {
    void voiceSessionRef.current?.close().catch(() => {});

    const response = await fetch(`/api/sessions/${view.sessionId}/end`, {
      method: 'POST',
    });

    if (response.status === SESSION_OVER_STATUS) throw new SessionOver();
    if (!response.ok) throw new Error('Failed to end session');
  }, [view.sessionId]);

  return (
    <Room
      view={view}
      initialMode={initialMode}
      voiceSession={voiceSession ?? undefined}
      fetchVoiceConfig={fetchVoiceConfig}
      onSubmit={submitAnswer}
      onPersistTurn={persistSpokenTurn}
      onEnd={endSession}
      onLeave={leave}
      onViewReport={viewReport}
    />
  );
}
