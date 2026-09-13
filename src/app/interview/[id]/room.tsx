'use client';

import { useEffect } from 'react';
import type { RoomView } from '@/lib/interview/session-view';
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
import { useRoom } from './use-room';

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
  onSubmit?: (answer: string) => void;
  /** Rejects if the session could not be ended; the room stays live. */
  onEnd?: () => void | Promise<void>;
}

/**
 * The room: a full-viewport grid of header / stage / composer.
 *
 * ! data-theme sits on the room rather than on <html>. The room is dark by
 * ! design (DESIGN.md §3) while the rest of the app still follows the system
 * ! preference, and globals.css scopes light to [data-theme='light'], so a
 * ! room-scoped attribute pins it without forcing the shell.
 */
export function Room({ view, onSubmit, onEnd }: RoomProps) {
  const room = useRoom(view);
  const { state, toggleTranscript, setEndDialogOpen } = room;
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

      <main
        className={`grid px-5 py-10 sm:px-12 lg:px-16 ${
          state.phase === 'waiting' || terminal
            ? 'place-items-center'
            : 'items-start'
        }`}
      >
        <Stage room={room} />
      </main>

      {/* ! The composer survives a failure. Unmounting it froze the answer the
          ! banner claimed to have saved: the user could neither revise it before
          ! retrying nor do anything at all on a non-retryable 429. */}
      {terminal || state.phase === 'waiting' ? null : (
        <Composer
          draft={state.draft}
          onDraftChange={room.setDraft}
          onSubmit={() => onSubmit?.(state.draft)}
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
          } catch {
            room.failEnd();
          }
        }}
      />
    </div>
  );
}

function Stage({ room }: { room: ReturnType<typeof useRoom> }) {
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
      onRetry={() => room.beginTurn()}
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
