import type {
  ArticulationGrade,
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
  createdAt: Date;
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
    createdAt: Date;
  };
}

export function toLessonView(opts: {
  session: { id: string; status: string };
  state: LessonState;
  messages: Array<{
    id: string;
    role: string;
    content: string;
    conceptId: string | null;
    createdAt: Date;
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
    createdAt: Date;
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
