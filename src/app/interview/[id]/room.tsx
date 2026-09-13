'use client';

import { useCallback, useEffect } from 'react';
import type { RoomView, TurnView } from '@/lib/interview/session-view';
import {
  Composer,
  EndSessionDialog,
  FailureBanner,
  Prompt,
  RoomHeader,
  TerminalState,
  TranscriptPanel,
  WaitingIndicator,
} from './components';
import { SessionOver, TurnFailed } from './live-room';
import { toFailure, useRoom } from './use-room';

const STYLE_LABELS: Record<string, string> = {
  startup: 'Startup',
  'big tech': 'Big tech',
  tough: 'Tough',
};

const LENGTH_LABELS: Record<string, string> = {
  quick: 'Quick',
  standard: 'Standard',
  deep: 'Deep',
};

const TOPIC_LABELS: Record<string, string> = {
  'system-design': 'System design',
  'frontend-internals': 'Frontend internals',
  'backend-rest-apis': 'Backend & REST APIs',
  nodejs: 'Node.js',
  postgres: 'Postgres',
  behavioral: 'Behavioural',
};

export interface RoomProps {
  view: RoomView;
  /** Resolves with the next turn, or rejects carrying a RoomFailure. */
  onSubmit?: (answer: string) => TurnView | Promise<TurnView>;
  /** Rejects if the session could not be ended; the room stays live. */
  onEnd?: () => void | Promise<void>;
}

/**
 * The room: a full-viewport grid of header / stage / composer.
 *
 * ! data-theme sits on the room rather than on <html>. The room is dark by
 * ! design (DESIGN.md §3) while the rest of the app still follows the system
 * ! preference. This only works because globals.css scopes the palette to
 * ! [data-theme='dark'] as well as :root — while every selector was :root-only
 * ! the attribute matched nothing and the room rendered light on a light-mode
 * ! machine, which no jsdom test could see.
 */
export function Room({ view, onSubmit, onEnd }: RoomProps) {
  const room = useRoom(view);
  const { state, toggleTranscript, setEndDialogOpen } = room;

  // ! The draft is read at call time rather than captured, so a retry resubmits
  // ! whatever is in the composer now — the user may have revised it after the
  // ! failure, which is the reason the composer stays editable.
  const submitTurn = useCallback(
    async (answer: string) => {
      if (!onSubmit || answer.trim().length === 0) return;

      // ! A non-retryable failure (429) locks the turn: the banner disables its
      // ! own Retry, but the composer stays mounted and editable, so Submit and
      // ! ⌘↵ still reached the exhausted provider. The lockout has to hold here
      // ! too, or the disabled button is decoration.
      if (state.failure && !state.failure.retryable) return;

      // ! Belt and braces: both callers are already unmounted during `waiting`,
      // ! so this cannot currently fire. It states the invariant where phase is
      // ! owned, so a future caller that is not unmounted cannot start a second
      // ! turn — and it is why LiveRoom needs no guard of its own.
      if (state.phase === 'waiting') return;

      room.beginTurn();
      try {
        const turn = await onSubmit(answer);

        // ! A resolved-but-empty turn is a failure, not a crash. Dereferencing
        // ! it threw inside the state updater and took the whole room down
        // ! mid-interview, losing the answer the user had just written — the
        // ! one outcome the failure handling exists to prevent.
        if (!turn || typeof turn.isCompleted !== 'boolean') {
          throw new TurnFailed(toFailure(502)!);
        }

        room.completeTurn(turn);
      } catch (error) {
        // ! An interview the server has already ended is not a failed turn:
        // ! it goes terminal, reusing the ordinary ending so no 409 is
        // ! distinguishable from a normal finish (Pass 2 §7g).
        if (error instanceof SessionOver) {
          room.endSession();
          return;
        }

        room.failTurn(
          error instanceof TurnFailed ? error.failure : toFailure(503)!,
        );
      }
    },
    [onSubmit, room, state.failure, state.phase],
  );
  const terminal =
    state.phase === 'complete' ||
    state.phase === 'failed' ||
    state.phase === 'expired';

  // ! Esc closes the transcript. The dialog owns its own Esc, so this defers
  // ! while it is open rather than closing both at once.
  useEffect(() => {
    if (!state.transcriptOpen || state.endDialogOpen) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') toggleTranscript();
    }

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [state.transcriptOpen, state.endDialogOpen, toggleTranscript]);

  return (
    <div
      data-theme="dark"
      data-practice={state.practice ? '' : undefined}
      className="bg-background-base text-text-primary grid min-h-dvh grid-rows-[auto_minmax(0,1fr)_auto]"
    >
      {/* ! Terminal states drop the controls: there is nothing left to end or
          ! reveal, and the export shows the header bare. Keyed off phase, never
          ! off a null prompt — the finished question stays on screen. */}
      {terminal ? (
        <header className="border-border-subtle flex min-h-16 items-center border-b px-5 py-2 sm:px-12 lg:px-16">
          <span className="font-semibold tracking-tight">Loop</span>
        </header>
      ) : (
        <RoomHeader
          context={<SessionContext view={view} />}
          practice={state.practice}
          transcriptOpen={state.transcriptOpen}
          onToggleTranscript={toggleTranscript}
          onEnd={() => setEndDialogOpen(true)}
        />
      )}

      {/* ! One region, mounted for the life of the room. The prompt and the
          ! waiting indicator are swapped in and out by Stage, so a region living
          ! on either announces nothing when it is the one being mounted — AT
          ! reports changes inside regions already in the accessibility tree.
          ! This carries the utterance itself so a screen-reader user hears the
          ! new question, which is the whole point of the requirement. */}
      <p
        data-announcer
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement(state)}
      </p>

      <main
        className={`grid px-5 py-10 sm:px-12 lg:px-16 ${
          state.phase === 'waiting' || terminal
            ? 'place-items-center'
            : 'items-start'
        }`}
      >
        <Stage room={room} onRetry={() => submitTurn(state.draft)} />
      </main>

      {/* ! The composer survives a failure. Unmounting it froze the answer the
          ! banner claimed to have saved: the user could neither revise it before
          ! retrying nor do anything at all on a non-retryable 429. */}
      {terminal || state.phase === 'waiting' ? null : (
        <Composer
          draft={state.draft}
          disabled={state.failure ? !state.failure.retryable : false}
          onDraftChange={room.setDraft}
          onSubmit={() => submitTurn(state.draft)}
        />
      )}

      <EndSessionDialog
        open={state.endDialogOpen}
        pending={state.endPending}
        failed={state.endFailed}
        onDismiss={() => setEndDialogOpen(false)}
        onConfirm={async () => {
          // ! The server decides. Transitioning first meant a failed end left
          // ! the room asserting the interview was over when it was still ACTIVE.
          room.beginEnd();
          try {
            await onEnd?.();
            room.endSession();
          } catch (error) {
            // ! A 409 is the end succeeding elsewhere, not failing. Reporting
            // ! it as "could not be ended — it is still running" left the user
            // ! retrying a session the server had already closed.
            if (error instanceof SessionOver) {
              room.endSession();
              return;
            }

            room.failEnd();
          }
        }}
      />
    </div>
  );
}

/**
 * What the room says out loud. Carries no pace or progress — the same rule the
 * visible room obeys (Pass 2 §5) — only which utterance is live now.
 */
function announcement(state: ReturnType<typeof useRoom>['state']): string {
  if (state.phase === 'waiting') return 'Interviewer is responding.';
  if (state.phase === 'complete') {
    return 'This interview is complete. Your report is being prepared.';
  }
  if (state.phase === 'failed') return 'This session ended unexpectedly.';
  if (state.phase === 'expired') return 'This session has expired.';
  if (!state.prompt) return '';

  return state.prompt.isFollowUp
    ? `Follow-up. ${state.prompt.content}`
    : state.prompt.content;
}

function Stage({
  room,
  onRetry,
}: {
  room: ReturnType<typeof useRoom>;
  onRetry: () => void;
}) {
  const { state } = room;

  if (
    state.phase === 'complete' ||
    state.phase === 'failed' ||
    state.phase === 'expired'
  ) {
    return <TerminalState phase={state.phase} />;
  }

  if (state.phase === 'waiting') {
    return <WaitingIndicator />;
  }

  const prompt = state.prompt ? (
    <Prompt
      content={state.prompt.content}
      isFollowUp={state.prompt.isFollowUp}
    />
  ) : null;

  // ! A banner over a live room, not a replacement screen: the question stays
  // ! lit and the composer below stays editable, so the failure is something
  // ! that happened to the turn rather than a wall in front of the interview.
  const banner = state.failure ? (
    <FailureBanner
      failure={state.failure}
      onRetry={onRetry}
      onEnd={() => room.setEndDialogOpen(true)}
    />
  ) : null;

  if (state.transcriptOpen) {
    return (
      <div className="grid w-full items-start gap-8 lg:grid-cols-[minmax(0,1.65fr)_minmax(18.75rem,0.75fr)]">
        <div className="grid gap-6">
          {banner}
          {prompt}
        </div>
        <TranscriptPanel
          turns={state.transcript}
          onClose={room.toggleTranscript}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-[55rem] gap-6">
      {banner}
      {prompt}
    </div>
  );
}

/**
 * Topic, style and length — the things the user chose, shown quietly as context.
 * Nothing here reports progress or performance (Pass 2 §5).
 */
export function SessionContext({ view }: { view: RoomView }) {
  const parts = [
    TOPIC_LABELS[view.context.topic] ?? view.context.topic,
    STYLE_LABELS[view.context.style] ?? view.context.style,
    LENGTH_LABELS[view.context.length] ?? view.context.length,
  ];

  return (
    <div className="text-text-tertiary hidden flex-wrap gap-2 text-xs sm:flex">
      {parts.map((part, index) => (
        <span key={part}>
          {index > 0 ? (
            <span aria-hidden="true" className="text-border-strong mr-2">
              ·
            </span>
          ) : null}
          {part}
        </span>
      ))}
    </div>
  );
}
