'use client';

import { useCallback } from 'react';
import type { RoomView, TurnView } from '@/lib/interview/session-view';
import { lengthLabel, styleLabel, topicLabel } from '@/lib/session/labels';
import type { VoiceSession } from '@/lib/voice';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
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
import { useAudioPlayback } from './use-audio-playback';
import { useMicrophone } from './use-microphone';
import { toFailure, useRoom } from './use-room';
import { useVoiceRoom, type RoomMode } from './use-voice-room';
import { VoiceStage } from './voice-stage';

export interface RoomProps {
  view: RoomView;
  /** Resolves with the next turn, or rejects carrying a RoomFailure. */
  onSubmit?: (answer: string) => TurnView | Promise<TurnView>;
  /** Rejects if the session could not be ended; the room stays live. */
  onEnd?: () => void | Promise<void>;
  /** The way out of a finished interview. Absent leaves the ending a dead end. */
  onLeave?: () => void;
  /** Navigate directly to the report once completed. */
  onViewReport?: () => void;
  /** Optional voice session instance or mock */
  voiceSession?: VoiceSession;
  injectedMicrophone?: ReturnType<typeof useMicrophone>;
  injectedPlayback?: ReturnType<typeof useAudioPlayback>;
  fetchVoiceConfig?: () => Promise<{
    sessionId: string;
    systemPrompt: string;
    voice?: string;
    apiKey?: string;
    token?: string;
  }>;
  initialMode?: RoomMode;
  onPersistTurn?: (turn: {
    userContent: string;
    interviewerContent: string;
  }) => Promise<{ isCompleted?: boolean } | TurnView | void>;
}

/**
 * The room: a full-viewport grid of header / stage / composer (or voice stage).
 *
 * ! data-theme sits on the room rather than on <html>. The room is dark by
 * ! design (DESIGN.md §3) while the rest of the app still follows the system
 * ! preference. This only works because globals.css scopes the palette to
 * ! [data-theme='dark'] as well as :root — while every selector was :root-only
 * ! the attribute matched nothing and the room rendered light on a light-mode
 * ! machine, which no jsdom test could see.
 */
export function Room({
  view,
  onSubmit,
  onEnd,
  onLeave,
  onViewReport,
  voiceSession,
  injectedMicrophone,
  injectedPlayback,
  fetchVoiceConfig,
  initialMode,
  onPersistTurn,
}: RoomProps) {
  const voice = useVoiceRoom({
    view,
    voiceSession,
    injectedMicrophone,
    injectedPlayback,
    fetchVoiceConfig,
    initialMode,
    onPersistTurn,
    onSubmitText: onSubmit,
  });

  const { room } = voice;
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

      {/* ! Persistent announcer region */}
      <p
        data-announcer
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {voice.announcement}
      </p>

      <main
        className={`grid px-5 py-10 sm:px-12 lg:px-16 ${
          state.phase === 'waiting' || terminal
            ? 'place-items-center'
            : 'items-start'
        }`}
      >
        <Stage
          sessionId={view.sessionId}
          room={room}
          voice={voice}
          onRetry={() => submitTurn(state.draft)}
          onLeave={onLeave}
          onViewReport={onViewReport}
        />
      </main>

      {/* ! Composer is only rendered in text mode or after degradation */}
      {terminal ||
      state.phase === 'waiting' ||
      voice.mode === 'voice' ? null : (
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
          room.beginEnd();
          try {
            await onEnd?.();
            room.endSession();
          } catch (error) {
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

function Stage({
  sessionId,
  room,
  voice,
  onRetry,
  onLeave,
  onViewReport,
}: {
  sessionId?: string;
  room: ReturnType<typeof useRoom>;
  voice: ReturnType<typeof useVoiceRoom>;
  onRetry: () => void;
  onLeave?: () => void;
  onViewReport?: () => void;
}) {
  const { state } = room;

  if (
    state.phase === 'complete' ||
    state.phase === 'failed' ||
    state.phase === 'expired'
  ) {
    return (
      <TerminalState
        phase={state.phase}
        sessionId={sessionId}
        onLeave={onLeave}
        onViewReport={onViewReport}
        isVoice={voice.mode === 'voice'}
      />
    );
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

  const failureBanner = state.failure ? (
    <FailureBanner
      failure={state.failure}
      onRetry={onRetry}
      onEnd={() => room.setEndDialogOpen(true)}
    />
  ) : null;

  const suspendedBanner =
    voice.mode === 'voice' && voice.playback.isSuspended ? (
      <Banner
        variant="info"
        title="Audio playback suspended"
        detail="Click to enable interviewer audio in this browser."
        actions={
          <Button variant="primary" onClick={voice.playback.resumeAudio}>
            Enable audio
          </Button>
        }
      />
    ) : null;

  const micErrorBanner =
    voice.mode === 'voice' && voice.micError ? (
      <Banner
        variant="danger"
        title="Microphone unavailable"
        detail="Allow microphone access or reconnect your input device, then retry."
        actions={
          <>
            <Button variant="primary" onClick={voice.retryMicrophone}>
              Retry microphone
            </Button>
            <Button
              variant="secondary"
              onClick={() => voice.continueInText('mic-unavailable')}
            >
              Continue in text
            </Button>
          </>
        }
      />
    ) : null;

  const degradationBanner =
    voice.mode === 'text' && voice.degradationReason ? (
      <Banner
        variant="info"
        title={
          voice.degradationReason === 'mic-unavailable'
            ? 'Microphone unavailable'
            : 'Voice connection unavailable'
        }
        detail="Continuing in text mode. Your session and previous responses are intact."
      />
    ) : null;

  const voiceStageComponent =
    voice.mode === 'voice' && !voice.micError ? (
      <div className="mt-8 flex justify-center">
        <VoiceStage
          state={voice.voiceStage}
          transcriptOpen={state.transcriptOpen}
          onInterrupt={voice.interrupt}
          onToggleMute={voice.toggleMute}
          onFinishAnswer={voice.finishAnswer}
        />
      </div>
    ) : null;

  if (state.transcriptOpen) {
    return (
      <div className="grid w-full items-start gap-8 lg:grid-cols-[minmax(0,1.65fr)_minmax(18.75rem,0.75fr)]">
        <div className="grid gap-6">
          {failureBanner}
          {suspendedBanner}
          {micErrorBanner}
          {degradationBanner}
          {prompt}
          {voiceStageComponent}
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
      {failureBanner}
      {suspendedBanner}
      {micErrorBanner}
      {degradationBanner}
      {prompt}
      {voiceStageComponent}
    </div>
  );
}

/**
 * Topic, style and length — the things the user chose, shown quietly as context.
 * Nothing here reports progress or performance (Pass 2 §5).
 */
export function SessionContext({ view }: { view: RoomView }) {
  const parts = [
    topicLabel(view.context.topic),
    styleLabel(view.context.style),
    lengthLabel(view.context.length),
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
