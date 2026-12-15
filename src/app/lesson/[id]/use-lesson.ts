'use client';

import { useCallback, useState } from 'react';
import type {
  GradedTurnPayload,
  LessonActivePrompt,
  LessonCompletionReason,
  LessonPathSummary,
  LessonRecap,
  LessonTranscriptMessage,
  LessonTurnView,
  LessonView,
  TutorConceptMode,
  TutorPhase,
} from '@/lib/tutor';
import type { LessonFailure } from './sse';

export type LessonMessageItem = LessonTranscriptMessage & {
  grade?: GradedTurnPayload;
};

export type LessonTurnStatus = 'idle' | 'grading' | 'streaming';

export interface LessonClientState {
  sessionId: string;
  topicId: string;
  status: string;
  phase: TutorPhase;
  currentConcept: {
    conceptId: string;
    title: string;
    mode: TutorConceptMode;
  };
  path: LessonPathSummary[];
  conceptIndex: number;
  currentPrompt: LessonActivePrompt | null;
  completionReason: LessonCompletionReason | null;
  fellBackToExplain: boolean;
  isCompleted: boolean;
  recap: LessonRecap | null;
  messages: LessonMessageItem[];
  draft: string;
  turnStatus: LessonTurnStatus;
  pendingUserContent: string | null;
  pendingGrade: GradedTurnPayload | null;
  streamingContent: string;
  failure: LessonFailure | null;
  endDialogOpen: boolean;
  endPending: boolean;
  endFailed: boolean;
  announcement: string;
}

function describeGradeAnnouncement(grade: GradedTurnPayload): string {
  if (grade.kind === 'articulation') {
    if (grade.result.verdict === 'STRONG') {
      return 'Articulation evaluated as solid. Tutor is responding.';
    }
    if (grade.result.verdict === 'SHAKY') {
      return 'Articulation needs tightening. Tutor is responding.';
    }
    return 'Gap identified. Tutor is switching to explanation.';
  }

  if (grade.result.verdict === 'CORRECT') {
    return 'Check-in answer is on target. Tutor is responding.';
  }
  if (grade.result.verdict === 'SHAKY') {
    return 'Check-in answer is shaky. Tutor is trying another angle.';
  }
  return 'Check-in answer missed the core point. Tutor is responding.';
}

export function useLesson(view: LessonView) {
  const [state, setState] = useState<LessonClientState>(() => ({
    sessionId: view.sessionId,
    topicId: view.topicId,
    status: view.status,
    phase: view.phase,
    currentConcept: view.currentConcept,
    path: view.path,
    conceptIndex: view.conceptIndex,
    currentPrompt: view.currentPrompt,
    completionReason: view.completionReason,
    fellBackToExplain: view.fellBackToExplain,
    isCompleted: view.isCompleted,
    recap: view.recap,
    messages: view.messages,
    draft: '',
    turnStatus: 'idle',
    pendingUserContent: null,
    pendingGrade: null,
    streamingContent: '',
    failure: null,
    endDialogOpen: false,
    endPending: false,
    endFailed: false,
    announcement: '',
  }));

  const setDraft = useCallback((draft: string) => {
    setState((prev) => ({ ...prev, draft }));
  }, []);

  const beginTurn = useCallback((content: string) => {
    setState((prev) => ({
      ...prev,
      draft: '',
      turnStatus: 'grading',
      pendingUserContent: content,
      pendingGrade: null,
      streamingContent: '',
      failure: null,
      announcement: 'Reading your answer.',
    }));
  }, []);

  const receiveGrade = useCallback((grade: GradedTurnPayload) => {
    setState((prev) => ({
      ...prev,
      turnStatus: 'streaming',
      pendingGrade: grade,
      announcement: describeGradeAnnouncement(grade),
    }));
  }, []);

  const appendDelta = useCallback((chunk: string) => {
    setState((prev) => ({
      ...prev,
      turnStatus: 'streaming',
      streamingContent: prev.streamingContent + chunk,
    }));
  }, []);

  const completeTurn = useCallback((turnView: LessonTurnView) => {
    setState((prev) => {
      const userContent = prev.pendingUserContent ?? prev.draft;
      const userConceptId = prev.currentConcept.conceptId;
      const userMsg: LessonMessageItem | null = userContent
        ? {
            id: `user-${prev.messages.length}-${turnView.tutorMessage.id}`,
            role: 'YOU',
            content: userContent,
            conceptId: userConceptId,
            createdAt: turnView.tutorMessage.createdAt,
            grade: turnView.grade,
          }
        : null;

      return {
        ...prev,
        status: turnView.status,
        phase: turnView.phase,
        currentConcept: {
          conceptId: turnView.currentConcept.conceptId,
          title: turnView.currentConcept.title,
          mode: turnView.mode,
        },
        path: turnView.path,
        conceptIndex: turnView.conceptIndex,
        currentPrompt: turnView.currentPrompt,
        completionReason: turnView.completionReason,
        fellBackToExplain: turnView.fellBackToExplain,
        isCompleted: turnView.isCompleted,
        recap: turnView.recap,
        messages: [
          ...prev.messages,
          ...(userMsg ? [userMsg] : []),
          turnView.tutorMessage,
        ],
        draft: '',
        turnStatus: 'idle',
        pendingUserContent: null,
        pendingGrade: null,
        streamingContent: '',
        failure: null,
        announcement: turnView.isCompleted
          ? 'Lesson complete. End-of-lesson recap is ready.'
          : `Tutor responded on ${turnView.currentConcept.title}.`,
      };
    });
  }, []);

  const failTurn = useCallback((failure: LessonFailure) => {
    setState((prev) => ({
      ...prev,
      draft: prev.pendingUserContent ?? prev.draft,
      turnStatus: 'idle',
      pendingUserContent: null,
      pendingGrade: null,
      streamingContent: '',
      failure,
      announcement:
        failure.kind === 'quota-exhausted'
          ? 'Usage limit reached. Your answer has been preserved.'
          : 'Tutor response could not be completed. Your answer has been preserved.',
    }));
  }, []);

  const syncView = useCallback((fresh: LessonView) => {
    setState((prev) => ({
      ...prev,
      status: fresh.status,
      phase: fresh.phase,
      currentConcept: fresh.currentConcept,
      path: fresh.path,
      conceptIndex: fresh.conceptIndex,
      currentPrompt: fresh.currentPrompt,
      completionReason: fresh.completionReason,
      fellBackToExplain: fresh.fellBackToExplain,
      isCompleted: fresh.isCompleted,
      recap: fresh.recap,
      messages: fresh.messages,
      draft: fresh.isCompleted ? '' : prev.draft,
      turnStatus: 'idle',
      pendingUserContent: null,
      pendingGrade: null,
      streamingContent: '',
      failure: null,
      endDialogOpen: false,
      endPending: false,
      endFailed: false,
      announcement: fresh.isCompleted
        ? 'This lesson has ended.'
        : 'Lesson state synchronized.',
    }));
  }, []);

  const setEndDialogOpen = useCallback((endDialogOpen: boolean) => {
    setState((prev) => ({
      ...prev,
      endDialogOpen,
      endFailed: endDialogOpen ? false : prev.endFailed,
    }));
  }, []);

  const beginEnd = useCallback(() => {
    setState((prev) => ({ ...prev, endPending: true, endFailed: false }));
  }, []);

  const completeEnd = useCallback((recap: LessonRecap) => {
    setState((prev) => ({
      ...prev,
      status: 'COMPLETED',
      phase: 'RECAP',
      isCompleted: true,
      completionReason: 'MANUAL_END',
      currentPrompt: null,
      recap,
      draft: '',
      turnStatus: 'idle',
      pendingUserContent: null,
      pendingGrade: null,
      streamingContent: '',
      failure: null,
      endDialogOpen: false,
      endPending: false,
      endFailed: false,
      announcement: 'Lesson ended. End-of-lesson recap is ready.',
    }));
  }, []);

  const failEnd = useCallback(() => {
    setState((prev) => ({
      ...prev,
      endPending: false,
      endFailed: true,
      announcement: 'Lesson could not be ended. It is still running.',
    }));
  }, []);

  return {
    state,
    setDraft,
    beginTurn,
    receiveGrade,
    appendDelta,
    completeTurn,
    failTurn,
    syncView,
    setEndDialogOpen,
    beginEnd,
    completeEnd,
    failEnd,
  };
}
