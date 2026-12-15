import type {
  ArticulationGrade,
  LessonCompletionReason,
  LessonRecap,
  LessonState,
  QuizGrade,
  TutorConceptMode,
  TutorPhase,
} from './types';

export interface LessonTranscriptMessage {
  id: string;
  role: 'TUTOR' | 'YOU';
  content: string;
  conceptId: string | null;
  createdAt: Date | string;
}

export interface LessonPathSummary {
  conceptId: string;
  title: string;
  startingMode: TutorConceptMode;
}

export interface LessonActivePrompt {
  kind: 'quiz' | 'articulation';
  phase: Exclude<TutorPhase, 'RECAP'>;
  text: string;
}

export interface LessonView {
  sessionId: string;
  status: string;
  topicId: string;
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
  phase: TutorPhase;
  isCompleted: boolean;
  recap: LessonRecap | null;
  messages: LessonTranscriptMessage[];
}

export interface LessonTurnView {
  sessionId: string;
  status: string;
  phase: TutorPhase;
  mode: TutorConceptMode;
  currentConcept: {
    conceptId: string;
    title: string;
  };
  path: LessonPathSummary[];
  conceptIndex: number;
  currentPrompt: LessonActivePrompt | null;
  completionReason: LessonCompletionReason | null;
  fellBackToExplain: boolean;
  isCompleted: boolean;
  recap: LessonRecap | null;
  grade:
    | { kind: 'articulation'; result: ArticulationGrade }
    | { kind: 'quiz'; result: QuizGrade };
  tutorMessage: {
    id: string;
    role: 'TUTOR';
    content: string;
    conceptId: string | null;
    createdAt: Date | string;
  };
}

export function deriveCurrentPrompt(
  state: LessonState,
): LessonActivePrompt | null {
  if (state.isCompleted || state.phase === 'RECAP') {
    return null;
  }

  const activeConcept = state.path[state.conceptIndex] ?? state.path[0];

  if (state.phase === 'ARTICULATING') {
    return {
      kind: 'articulation',
      phase: 'ARTICULATING',
      text: `Explain ${activeConcept.title} as you would to a senior interviewer in ~90 seconds, naming tradeoffs unprompted.`,
    };
  }

  if (state.phase === 'REFINING') {
    return {
      kind: 'articulation',
      phase: 'REFINING',
      text: `Take one tighter pass on ${activeConcept.title} (~60–90 seconds) incorporating the feedback above.`,
    };
  }

  return {
    kind: 'quiz',
    phase: state.phase,
    text: state.currentQuestion.prompt,
  };
}

function toPathSummary(state: LessonState): LessonPathSummary[] {
  return state.path.map((item) => ({
    conceptId: item.conceptId,
    title: item.title,
    startingMode: item.startingMode,
  }));
}

export function toLessonView(opts: {
  session: { id: string; status: string };
  state: LessonState;
  messages: Array<{
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    createdAt: Date | string;
  }>;
}): LessonView {
  const activeConcept =
    opts.state.path[opts.state.conceptIndex] ?? opts.state.path[0];

  return {
    sessionId: opts.session.id,
    status: opts.session.status,
    topicId: opts.state.config.topicId,
    currentConcept: {
      conceptId: activeConcept.conceptId,
      title: activeConcept.title,
      mode: opts.state.mode,
    },
    path: toPathSummary(opts.state),
    conceptIndex: opts.state.conceptIndex,
    currentPrompt: deriveCurrentPrompt(opts.state),
    completionReason: opts.state.completionReason ?? null,
    fellBackToExplain: opts.state.fellBackToExplain,
    phase: opts.state.phase,
    isCompleted: opts.state.isCompleted,
    recap: opts.state.recap ?? null,
    messages: opts.messages
      .filter((m) => m.role === 'ASSISTANT' || m.role === 'USER')
      .map((m) => ({
        id: m.id,
        role: m.role === 'ASSISTANT' ? 'TUTOR' : 'YOU',
        content: m.content,
        conceptId: m.conceptId,
        createdAt: m.createdAt,
      })),
  };
}

export function toLessonTurnView(result: {
  session: { id: string; status: string };
  state: LessonState;
  isCompleted: boolean;
  grade:
    | { kind: 'articulation'; result: ArticulationGrade }
    | { kind: 'quiz'; result: QuizGrade };
  tutorMessage: {
    id: string;
    content: string;
    conceptId: string | null;
    createdAt: Date | string;
  };
}): LessonTurnView {
  const activeConcept =
    result.state.path[result.state.conceptIndex] ?? result.state.path[0];

  return {
    sessionId: result.session.id,
    status: result.session.status,
    phase: result.state.phase,
    mode: result.state.mode,
    currentConcept: {
      conceptId: activeConcept.conceptId,
      title: activeConcept.title,
    },
    path: toPathSummary(result.state),
    conceptIndex: result.state.conceptIndex,
    currentPrompt: deriveCurrentPrompt(result.state),
    completionReason: result.state.completionReason ?? null,
    fellBackToExplain: result.state.fellBackToExplain,
    isCompleted: result.isCompleted,
    recap: result.state.recap ?? null,
    grade: result.grade,
    tutorMessage: {
      id: result.tutorMessage.id,
      role: 'TUTOR',
      content: result.tutorMessage.content,
      conceptId: result.tutorMessage.conceptId,
      createdAt: result.tutorMessage.createdAt,
    },
  };
}
