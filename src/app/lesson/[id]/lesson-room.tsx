'use client';

import { useCallback, useEffect, useRef } from 'react';
import type {
  GradedTurnPayload,
  LessonRecap,
  LessonTurnView,
  LessonView,
} from '@/lib/tutor';
import {
  ActivePromptCard,
  ConceptRail,
  ConversationThread,
  EndLessonDialog,
  LessonComposer,
  LessonFailureBanner,
  LessonHeader,
  LessonRecapPanel,
  TerminalLessonBanner,
} from './components';
import { LessonSessionOver, LessonTurnFailed, toLessonFailure } from './sse';
import { useLesson } from './use-lesson';

export interface LessonRoomProps {
  view: LessonView;
  onSubmitTurn?: (opts: {
    content: string;
    onGrade: (grade: GradedTurnPayload) => void;
    onDelta: (chunk: string) => void;
  }) => Promise<LessonTurnView>;
  onEndLesson?: () => Promise<LessonRecap>;
  onSyncSession?: () => Promise<LessonView>;
}

export function LessonRoom({
  view,
  onSubmitTurn,
  onEndLesson,
  onSyncSession,
}: LessonRoomProps) {
  const lesson = useLesson(view);
  const { state } = lesson;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end' });
  }, [
    state.messages.length,
    state.pendingUserContent,
    state.pendingGrade,
    state.streamingContent,
    state.isCompleted,
  ]);

  const submitTurn = useCallback(
    async (rawAnswer: string) => {
      const answer = rawAnswer.trim();
      if (!onSubmitTurn || answer.length === 0) return;
      if (state.turnStatus !== 'idle') return;
      if (state.isCompleted || state.status !== 'ACTIVE') return;
      if (state.failure && !state.failure.retryable) return;

      lesson.beginTurn(rawAnswer);

      try {
        const turn = await onSubmitTurn({
          content: answer,
          onGrade: (grade) => lesson.receiveGrade(grade),
          onDelta: (chunk) => lesson.appendDelta(chunk),
        });

        if (!turn || typeof turn.isCompleted !== 'boolean') {
          throw new LessonTurnFailed(toLessonFailure(502));
        }

        lesson.completeTurn(turn);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          lesson.failTurn(toLessonFailure(503));
          return;
        }

        if (error instanceof LessonSessionOver) {
          if (onSyncSession) {
            try {
              const fresh = await onSyncSession();
              lesson.syncView(fresh);
              return;
            } catch {
              // Fall through to terminal fallback if sync fails
            }
          }
          lesson.completeEnd(
            state.recap ?? {
              knownWell: [],
              toReview: [
                {
                  conceptId: state.currentConcept.conceptId,
                  conceptTitle: state.currentConcept.title,
                  note: 'Session ended on server',
                },
              ],
            },
          );
          return;
        }

        lesson.failTurn(
          error instanceof LessonTurnFailed
            ? error.failure
            : toLessonFailure(503),
        );
      }
    },
    [
      lesson,
      onSubmitTurn,
      onSyncSession,
      state.currentConcept.conceptId,
      state.currentConcept.title,
      state.failure,
      state.isCompleted,
      state.recap,
      state.status,
      state.turnStatus,
    ],
  );

  const isActive = state.status === 'ACTIVE' && !state.isCompleted;
  const isTerminalEnded =
    !state.isCompleted &&
    (state.status === 'FAILED' || state.status === 'ABANDONED');
  const showRecap =
    state.isCompleted ||
    state.phase === 'RECAP' ||
    state.status === 'COMPLETED';
  const composerLocked = Boolean(state.failure && !state.failure.retryable);

  return (
    <div className="bg-background-base text-text-primary flex min-h-dvh flex-col">
      <LessonHeader
        topicId={state.topicId}
        canEnd={isActive}
        onEndClick={() => lesson.setEndDialogOpen(true)}
      />

      <ConceptRail
        path={state.path}
        conceptIndex={state.conceptIndex}
        currentMode={state.currentConcept.mode}
        isCompleted={showRecap}
      />

      <p
        data-announcer
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {state.announcement}
      </p>

      <main className="mx-auto flex w-full max-w-[780px] flex-1 flex-col gap-6 px-5 py-8 sm:px-6">
        <ConversationThread
          messages={state.messages}
          path={state.path}
          pendingUserContent={state.pendingUserContent}
          pendingGrade={state.pendingGrade}
          streamingContent={state.streamingContent}
          turnStatus={state.turnStatus}
        />

        {state.failure ? (
          <LessonFailureBanner
            failure={state.failure}
            onRetry={() => submitTurn(state.draft)}
            onEnd={() => lesson.setEndDialogOpen(true)}
          />
        ) : null}

        {isActive && state.turnStatus === 'idle' && state.currentPrompt ? (
          <div className="border-border-subtle space-y-4 border-t pt-6">
            <ActivePromptCard prompt={state.currentPrompt} />
            <LessonComposer
              draft={state.draft}
              phase={state.phase}
              disabled={state.turnStatus !== 'idle'}
              locked={composerLocked}
              onDraftChange={lesson.setDraft}
              onSubmit={() => submitTurn(state.draft)}
            />
          </div>
        ) : null}

        {showRecap && state.recap ? (
          <div className="pt-2">
            <LessonRecapPanel
              topicId={state.topicId}
              recap={state.recap}
              completionReason={state.completionReason}
            />
          </div>
        ) : null}

        {isTerminalEnded ? (
          <div className="pt-2">
            <TerminalLessonBanner
              status={state.status}
              topicId={state.topicId}
              conceptId={state.currentConcept.conceptId}
            />
          </div>
        ) : null}

        <div ref={bottomRef} aria-hidden="true" />
      </main>

      <EndLessonDialog
        open={state.endDialogOpen}
        pending={state.endPending}
        failed={state.endFailed}
        onDismiss={() => lesson.setEndDialogOpen(false)}
        onConfirm={async () => {
          lesson.beginEnd();
          try {
            const recap = await onEndLesson?.();
            lesson.completeEnd(
              recap ?? {
                knownWell: [],
                toReview: [],
              },
            );
          } catch (error) {
            if (error instanceof LessonSessionOver && onSyncSession) {
              try {
                const fresh = await onSyncSession();
                lesson.syncView(fresh);
                return;
              } catch {
                // Fall through to failEnd
              }
            }
            lesson.failEnd();
          }
        }}
      />
    </div>
  );
}
