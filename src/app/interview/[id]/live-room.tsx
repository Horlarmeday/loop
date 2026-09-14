'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import type { RoomView, TurnView } from '@/lib/interview/session-view';
import { Room } from './room';
import { toFailure, type RoomFailure } from './use-room';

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

/**
 * Owns the network so `Room` stays a pure function of state, and so the page
 * above it stays a server component.
 */
export function LiveRoom({ view }: { view: RoomView }) {
  const router = useRouter();

  // ! The router lives here rather than in Room, which stays a pure function of
  // ! state. TerminalState has always rendered "Return to Loop" behind an
  // ! optional onLeave that nothing passed, so every ending was a dead end
  // ! until the doorway at / existed to return to (#32).
  const leave = useCallback(() => router.push('/'), [router]);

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
          // ! Before the failure fallback: 409 classified as a provider fault
          // ! painted "temporarily unavailable" over an interview that had
          // ! already ended, with a Retry that re-POSTed and 409ed forever.
          throw new SessionOver();
        }

        if (!response.ok) {
          // ! An unrecognised status is treated as a transient provider fault
          // ! rather than surfaced raw: the room never echoes error text, and a
          // ! retryable banner is the safer default for an unknown failure.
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

  const endSession = useCallback(async () => {
    const response = await fetch(`/api/sessions/${view.sessionId}/end`, {
      method: 'POST',
    });

    // ! 409 means the end already happened — a concurrent end, or the status
    // ! guard losing its race ([[adr-0010]]). Discarding the status told the
    // ! user the session "is still running" and invited a retry that could
    // ! never succeed, so it is reported as the ending it is.
    if (response.status === SESSION_OVER_STATUS) throw new SessionOver();

    // ! Throwing is the contract Room's dialog narrows on: it keeps the room
    // ! live and surfaces the failure rather than claiming the interview ended.
    if (!response.ok) throw new Error('Failed to end session');
  }, [view.sessionId]);

  return (
    <Room
      view={view}
      onSubmit={submitAnswer}
      onEnd={endSession}
      onLeave={leave}
    />
  );
}
