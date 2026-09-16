'use client';

import { useCallback, useState } from 'react';
import type { RoomTurn, RoomView } from '@/lib/interview/session-view';

export type FailureKind =
  'provider-unavailable' | 'quota-exhausted' | 'unusable-response';

export type RoomPhase =
  'idle' | 'answering' | 'waiting' | 'complete' | 'failed' | 'expired';

export interface RoomFailure {
  kind: FailureKind;
  retryable: boolean;
}

export interface RoomState {
  phase: RoomPhase;
  prompt: { content: string; isFollowUp: boolean } | null;
  transcript: RoomTurn[];
  draft: string;
  /** A banner over a live room, never a replacement screen. */
  failure: RoomFailure | null;
  practice: boolean;
  transcriptOpen: boolean;
  endDialogOpen: boolean;
  /** In flight between confirming the end and the server agreeing to it. */
  endPending: boolean;
  endFailed: boolean;
}

/** 503 and 429 leave the session ACTIVE; 502 is retryable since the turn is not persisted. */
export function toFailure(status: number): RoomFailure | null {
  if (status === 503) {
    return { kind: 'provider-unavailable', retryable: true };
  }
  if (status === 429) {
    return { kind: 'quota-exhausted', retryable: false };
  }
  if (status === 502) {
    return { kind: 'unusable-response', retryable: true };
  }
  return null;
}

function initialPhase(view: RoomView): RoomPhase {
  if (view.status === 'COMPLETED') return 'complete';
  if (view.status === 'FAILED') return 'failed';
  if (view.status === 'EXPIRED') return 'expired';
  return 'idle';
}

export function useRoom(view: RoomView) {
  const [state, setState] = useState<RoomState>(() => ({
    phase: initialPhase(view),
    prompt: view.prompt
      ? { content: view.prompt.content, isFollowUp: view.prompt.isFollowUp }
      : null,
    transcript: view.transcript,
    draft: '',
    failure: null,
    practice: view.practice,
    // ! Closed on every load, including a reload mid-interview. Reading your own
    // ! words while answering is the crutch [[adr-0004]] exists to remove, so
    // ! this is never persisted and never restored.
    transcriptOpen: false,
    endDialogOpen: false,
    endPending: false,
    endFailed: false,
  }));

  const setDraft = useCallback((draft: string) => {
    setState((prev) => ({
      ...prev,
      draft,
      phase:
        prev.phase === 'idle' && draft.length > 0
          ? 'answering'
          : prev.phase === 'answering' && draft.length === 0
            ? 'idle'
            : prev.phase,
    }));
  }, []);

  const toggleTranscript = useCallback(() => {
    setState((prev) => ({ ...prev, transcriptOpen: !prev.transcriptOpen }));
  }, []);

  const setEndDialogOpen = useCallback((endDialogOpen: boolean) => {
    // ! Reopening starts clean: a stale error from a previous attempt would
    // ! otherwise greet the user before they have tried anything.
    setState((prev) => ({
      ...prev,
      endDialogOpen,
      endFailed: endDialogOpen ? false : prev.endFailed,
    }));
  }, []);

  const beginTurn = useCallback(() => {
    // ! The answer leaves the screen but not the state: it is restored verbatim
    // ! if the turn fails. Losing it is the failure that makes the user close
    // ! the tab (Pass 2 §7i).
    setState((prev) => ({ ...prev, phase: 'waiting', failure: null }));
  }, []);

  const completeTurn = useCallback(
    (next: {
      prompt: { content: string; isFollowUp: boolean } | null;
      isCompleted: boolean;
    }) => {
      setState((prev) => ({
        ...prev,
        phase: next.isCompleted ? 'complete' : 'idle',
        prompt: next.prompt ?? prev.prompt,
        transcript: [
          ...prev.transcript,
          {
            id: `local-${prev.transcript.length}`,
            role: 'YOU',
            content: prev.draft,
          },
          ...(next.prompt
            ? [
                {
                  id: `local-${prev.transcript.length + 1}`,
                  role: 'INTERVIEWER' as const,
                  content: next.prompt.content,
                },
              ]
            : []),
        ],
        // ! Cleared on every completed turn, the last one included: the text is
        // ! already in the transcript above, so keeping it would leave the
        // ! submitted answer sitting in the composer on the terminal screen.
        // ! The draft survives a *failure* instead, via failTurn.
        draft: '',
        failure: null,
      }));
    },
    [],
  );

  const appendVoiceTurn = useCallback(
    ({
      userContent,
      assistantContent,
      nextPrompt,
      isCompleted,
    }: {
      userContent?: string;
      assistantContent?: string;
      nextPrompt?: { content: string; isFollowUp: boolean } | null;
      isCompleted?: boolean;
    }) => {
      setState((prev) => ({
        ...prev,
        phase: isCompleted ? 'complete' : prev.phase,
        prompt:
          nextPrompt !== undefined
            ? nextPrompt
            : assistantContent
              ? { content: assistantContent, isFollowUp: true }
              : prev.prompt,
        transcript: [
          ...prev.transcript,
          ...(userContent
            ? [
                {
                  id: `local-${crypto.randomUUID()}`,
                  role: 'YOU' as const,
                  content: userContent,
                },
              ]
            : []),
          ...(assistantContent
            ? [
                {
                  id: `local-${crypto.randomUUID()}`,
                  role: 'INTERVIEWER' as const,
                  content: assistantContent,
                },
              ]
            : []),
        ],
        failure: null,
      }));
    },
    [],
  );

  const failTurn = useCallback((failure: RoomFailure) => {
    // ! Back to answering with the draft intact, not to a dead end.
    setState((prev) => ({ ...prev, phase: 'answering', failure }));
  }, []);

  const beginEnd = useCallback(() => {
    setState((prev) => ({ ...prev, endPending: true, endFailed: false }));
  }, []);

  // ! Only ever called once the server has agreed the session is over. Going
  // ! terminal optimistically stranded the user on "your report is being
  // ! prepared" whenever the end request failed (409/403/404/500), with the
  // ! controls gone and nothing to retry.
  const endSession = useCallback(() => {
    setState((prev) => ({
      ...prev,
      phase: 'complete',
      endDialogOpen: false,
      endPending: false,
      endFailed: false,
      failure: null,
    }));
  }, []);

  const failEnd = useCallback(() => {
    // ! The dialog stays open and the room stays live: the interview is still
    // ! running, so the user can retry the end or go back to answering.
    setState((prev) => ({ ...prev, endPending: false, endFailed: true }));
  }, []);

  return {
    state,
    setDraft,
    toggleTranscript,
    setEndDialogOpen,
    beginTurn,
    completeTurn,
    appendVoiceTurn,
    failTurn,
    beginEnd,
    endSession,
    failEnd,
  };
}
