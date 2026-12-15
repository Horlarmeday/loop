'use client';

import { useCallback, useEffect, useRef } from 'react';
import type {
  GradedTurnPayload,
  LessonRecap,
  LessonTurnView,
  LessonView,
} from '@/lib/tutor';
import { LessonRoom } from './lesson-room';
import { LessonSessionOver, submitLessonTurnStream } from './sse';

export interface LiveLessonProps {
  view: LessonView;
}

export function LiveLesson({ view }: LiveLessonProps) {
  const activeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
    };
  }, []);

  const submitTurn = useCallback(
    async ({
      content,
      onGrade,
      onDelta,
    }: {
      content: string;
      onGrade: (grade: GradedTurnPayload) => void;
      onDelta: (chunk: string) => void;
    }): Promise<LessonTurnView> => {
      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;

      try {
        return await submitLessonTurnStream({
          sessionId: view.sessionId,
          content,
          signal: controller.signal,
          onGrade,
          onDelta,
        });
      } finally {
        if (activeAbortRef.current === controller) {
          activeAbortRef.current = null;
        }
      }
    },
    [view.sessionId],
  );

  const endLesson = useCallback(async (): Promise<LessonRecap> => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;

    const response = await fetch(`/api/lessons/${view.sessionId}/end`, {
      method: 'POST',
    });

    if (response.status === 409) {
      throw new LessonSessionOver();
    }

    if (!response.ok) {
      throw new Error(`Failed to end lesson: ${response.status}`);
    }

    const body = (await response.json()) as { recap: LessonRecap };
    return body.recap;
  }, [view.sessionId]);

  const syncSession = useCallback(async (): Promise<LessonView> => {
    const response = await fetch(`/api/lessons/${view.sessionId}`);
    if (!response.ok) {
      throw new Error(`Failed to sync lesson: ${response.status}`);
    }
    return (await response.json()) as LessonView;
  }, [view.sessionId]);

  return (
    <LessonRoom
      view={view}
      onSubmitTurn={submitTurn}
      onEndLesson={endLesson}
      onSyncSession={syncSession}
    />
  );
}
