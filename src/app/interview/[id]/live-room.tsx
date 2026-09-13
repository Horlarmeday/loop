'use client';

import { useCallback, useRef } from 'react';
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
 * Owns the network so `Room` stays a pure function of state, and so the page
 * above it stays a server component.
 */
export function LiveRoom({ view }: { view: RoomView }) {
  // ! An in-flight turn is held so a second submit cannot start one. The submit
  // ! button is disabled while waiting, but ⌘↵ reaches the form directly.
  const pending = useRef(false);

  const submitAnswer = useCallback(
    async (answer: string): Promise<TurnView> => {
      if (pending.current) throw new TurnFailed(toFailure(503)!);
      pending.current = true;

      try {
        const response = await fetch(
          `/api/sessions/${view.sessionId}/messages`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: answer }),
          },
        );

        if (!response.ok) {
          // ! An unrecognised status is treated as a transient provider fault
          // ! rather than surfaced raw: the room never echoes error text, and a
          // ! retryable banner is the safer default for an unknown failure.
          throw new TurnFailed(toFailure(response.status) ?? toFailure(503)!);
        }

        return (await response.json()) as TurnView;
      } catch (error) {
        if (error instanceof TurnFailed) throw error;
        // A dropped connection is indistinguishable from an unavailable
        // provider from in here, and both are worth retrying.
        throw new TurnFailed(toFailure(503)!);
      } finally {
        pending.current = false;
      }
    },
    [view.sessionId],
  );

  const endSession = useCallback(async () => {
    const response = await fetch(`/api/sessions/${view.sessionId}/end`, {
      method: 'POST',
    });

    // ! Throwing is the contract Room's dialog narrows on: it keeps the room
    // ! live and surfaces the failure rather than claiming the interview ended.
    if (!response.ok) throw new Error('Failed to end session');
  }, [view.sessionId]);

  return <Room view={view} onSubmit={submitAnswer} onEnd={endSession} />;
}
