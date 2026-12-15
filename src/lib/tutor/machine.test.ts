import { describe, expect, it } from 'vitest';
import {
  buildLessonRecap,
  initLessonState,
  parseLessonState,
  selectStartingMode,
  stepLesson,
  willAdvanceToNextConcept,
} from './machine';
import {
  TutorStateError,
  type ArticulationGrade,
  type LessonConfig,
  type LessonPathItem,
  type LessonQuestion,
  type QuizGrade,
} from './types';

function makeConcept(
  id: string,
  startingMode: 'EXPLAIN' | 'ARTICULATE',
  opts?: { initialAssessed?: boolean; initialScore?: number | null },
): LessonPathItem {
  return {
    conceptId: id,
    title: `Title ${id}`,
    summary: `Summary for ${id}`,
    startingMode,
    initialAssessed: opts?.initialAssessed ?? startingMode === 'ARTICULATE',
    initialScore:
      opts?.initialScore !== undefined
        ? opts.initialScore
        : startingMode === 'ARTICULATE'
          ? 65
          : 35,
  };
}

function makeQuestion(
  id: string,
  conceptId: string,
  approved = true,
): LessonQuestion {
  return {
    id,
    conceptId,
    prompt: `Check-in prompt for ${conceptId}`,
    modelAnswer: `Model answer for ${conceptId}`,
    approved,
  };
}

const baseConfig: LessonConfig = {
  topicId: 'system-design',
  maxConcepts: 3,
  turnCap: 12,
};

const strongArticulation: ArticulationGrade = {
  verdict: 'STRONG',
  missed: [],
  seniorWouldName: ['Quantify write-amplification bounds'],
  whatToCut: [],
  gapReason: null,
  summary: 'Clear 90s explanation with unprompted tradeoffs.',
};

const shakyArticulation: ArticulationGrade = {
  verdict: 'SHAKY',
  missed: ['Stale-read window under async replication'],
  seniorWouldName: ['Write-through vs write-behind latency tradeoff'],
  whatToCut: ['Long intro history'],
  gapReason: null,
  summary: 'Core idea is right, delivery missed concrete tradeoffs.',
};

const gapArticulation: ArticulationGrade = {
  verdict: 'GAP',
  missed: ['Cache invalidation mechanics'],
  seniorWouldName: ['Cache-aside write invalidation'],
  whatToCut: [],
  gapReason: 'Confused write-through with cache-aside invalidation.',
  summary: 'Material gap on cache consistency mechanics.',
};

const correctQuiz: QuizGrade = {
  verdict: 'CORRECT',
  missingOrWrong: null,
  deeperNuance: 'Watch out for dual-write race conditions.',
  summary: 'Accurate check-in answer.',
};

const shakyQuiz: QuizGrade = {
  verdict: 'SHAKY',
  missingOrWrong: 'Missed the race window between DB commit and cache delete.',
  deeperNuance: null,
  summary: 'Partially right but missed concurrency hazard.',
};

describe('selectStartingMode ([[adr-0004]])', () => {
  it('returns EXPLAIN when proficiency is undefined or unassessed (even if score is 50 or 85)', () => {
    expect(selectStartingMode(undefined)).toBe('EXPLAIN');
    expect(selectStartingMode(null)).toBe('EXPLAIN');
    expect(selectStartingMode({ assessed: false, score: 50 })).toBe('EXPLAIN');
    expect(selectStartingMode({ assessed: false, score: 85 })).toBe('EXPLAIN');
  });

  it('returns EXPLAIN when assessed score is below threshold (50)', () => {
    expect(selectStartingMode({ assessed: true, score: 49.9 })).toBe('EXPLAIN');
    expect(selectStartingMode({ assessed: true, score: 25 })).toBe('EXPLAIN');
  });

  it('returns ARTICULATE when assessed score is >= 50', () => {
    expect(selectStartingMode({ assessed: true, score: 50 })).toBe(
      'ARTICULATE',
    );
    expect(selectStartingMode({ assessed: true, score: 78 })).toBe(
      'ARTICULATE',
    );
  });
});

describe('Tutor state machine (Tier-1)', () => {
  it('opens in ARTICULATING mode when startingMode is ARTICULATE and advances on STRONG', () => {
    const c1 = makeConcept('c1', 'ARTICULATE');
    const c2 = makeConcept('c2', 'EXPLAIN');
    const q1 = makeQuestion('q1', 'c1');
    const q2 = makeQuestion('q2', 'c2');

    const init = initLessonState({
      config: baseConfig,
      path: [c1, c2],
      currentQuestion: q1,
    });

    expect(init.state.phase).toBe('ARTICULATING');
    expect(init.state.mode).toBe('ARTICULATE');
    expect(init.directive.kind).toBe('OPEN_ARTICULATE');

    expect(
      willAdvanceToNextConcept(init.state, {
        kind: 'articulation',
        grade: strongArticulation,
      }),
    ).toBe(true);

    const step1 = stepLesson(init.state, {
      type: 'ARTICULATION_GRADED',
      grade: strongArticulation,
      nextQuestion: q2,
    });

    expect(step1.directive.kind).toBe('AFFIRM_AND_ADVANCE');
    expect(step1.proficiencyAction).toEqual({
      conceptId: 'c1',
      isApproved: true,
      outcome: { kind: 'articulation', verdict: 'STRONG' },
    });
    expect(step1.state.conceptIndex).toBe(1);
    expect(step1.state.phase).toBe('EXPLAINING');
    expect(step1.state.mode).toBe('EXPLAIN');
    expect(step1.state.results).toHaveLength(1);
    expect(step1.state.results[0].outcome).toBe('KNOWN_WELL');
  });

  it('opens in EXPLAINING mode for low/unassessed proficiency and handles CORRECT check-in', () => {
    const c1 = makeConcept('c1', 'EXPLAIN', {
      initialAssessed: false,
      initialScore: null,
    });
    const q1 = makeQuestion('q1', 'c1', false);

    const init = initLessonState({
      config: baseConfig,
      path: [c1],
      currentQuestion: q1,
    });

    expect(init.state.phase).toBe('EXPLAINING');
    expect(init.directive.kind).toBe('OPEN_EXPLAIN');

    const step1 = stepLesson(init.state, {
      type: 'QUIZ_GRADED',
      grade: correctQuiz,
    });

    expect(step1.state.isCompleted).toBe(true);
    expect(step1.state.phase).toBe('RECAP');
    expect(step1.state.completionReason).toBe('CONCEPTS_COMPLETED');
    expect(step1.directive.kind).toBe('RECAP');
    expect(step1.proficiencyAction).toEqual({
      conceptId: 'c1',
      isApproved: false,
      outcome: { kind: 'quiz', correct: true, firstTry: true },
    });
    expect(step1.state.recap?.knownWell).toHaveLength(1);
    expect(step1.state.recap?.toReview).toHaveLength(0);
  });

  it('falls back to EXPLAIN mode when articulation reveals a genuine GAP and records GAP immediately', () => {
    const c1 = makeConcept('c1', 'ARTICULATE');
    const q1 = makeQuestion('q1', 'c1');

    const init = initLessonState({
      config: baseConfig,
      path: [c1],
      currentQuestion: q1,
    });

    expect(
      willAdvanceToNextConcept(init.state, {
        kind: 'articulation',
        grade: gapArticulation,
      }),
    ).toBe(false);

    const step1 = stepLesson(init.state, {
      type: 'ARTICULATION_GRADED',
      grade: gapArticulation,
    });

    expect(step1.directive.kind).toBe('FALLBACK_TO_EXPLAIN');
    expect(step1.state.phase).toBe('EXPLAINING');
    expect(step1.state.mode).toBe('EXPLAIN');
    expect(step1.state.fellBackToExplain).toBe(true);
    expect(step1.state.isCompleted).toBe(false);
    expect(step1.proficiencyAction).toEqual({
      conceptId: 'c1',
      isApproved: true,
      outcome: { kind: 'articulation', verdict: 'GAP' },
    });

    // User subsequently passes check-in after fallback explanation
    const step2 = stepLesson(step1.state, {
      type: 'QUIZ_GRADED',
      grade: correctQuiz,
    });

    expect(step2.state.isCompleted).toBe(true);
    expect(step2.state.results[0].fellBackToExplain).toBe(true);
    expect(step2.proficiencyAction).toEqual({
      conceptId: 'c1',
      isApproved: true,
      outcome: { kind: 'quiz', correct: true, firstTry: true },
    });
  });

  it('re-explains once on shaky quiz, then notes gap and moves on without lecturing if still shaky', () => {
    const c1 = makeConcept('c1', 'EXPLAIN');
    const c2 = makeConcept('c2', 'EXPLAIN');
    const q1 = makeQuestion('q1', 'c1');
    const q2 = makeQuestion('q2', 'c2');

    const init = initLessonState({
      config: baseConfig,
      path: [c1, c2],
      currentQuestion: q1,
    });

    // First shaky answer -> RE_EXPLAINING
    const step1 = stepLesson(init.state, {
      type: 'QUIZ_GRADED',
      grade: shakyQuiz,
    });
    expect(step1.state.phase).toBe('RE_EXPLAINING');
    expect(step1.directive.kind).toBe('RE_EXPLAIN_AND_REQUIZ');
    expect(step1.proficiencyAction).toBeNull();

    // Second shaky answer -> NOTE_GAP_AND_ADVANCE (never a third re-explain)
    const step2 = stepLesson(step1.state, {
      type: 'QUIZ_GRADED',
      grade: shakyQuiz,
      nextQuestion: q2,
    });
    expect(step2.directive.kind).toBe('NOTE_GAP_AND_ADVANCE');
    expect(step2.state.conceptIndex).toBe(1);
    expect(step2.state.phase).toBe('EXPLAINING');
    expect(step2.state.results[0].outcome).toBe('GAP_NOTED');
    expect(step2.proficiencyAction).toEqual({
      conceptId: 'c1',
      isApproved: true,
      outcome: { kind: 'quiz', correct: false },
    });
  });

  it('critiques once on shaky articulation, then notes gap and moves on if refinement stays shaky', () => {
    const c1 = makeConcept('c1', 'ARTICULATE');
    const c2 = makeConcept('c2', 'ARTICULATE');
    const q1 = makeQuestion('q1', 'c1');
    const q2 = makeQuestion('q2', 'c2');

    const init = initLessonState({
      config: baseConfig,
      path: [c1, c2],
      currentQuestion: q1,
    });

    const step1 = stepLesson(init.state, {
      type: 'ARTICULATION_GRADED',
      grade: shakyArticulation,
    });
    expect(step1.state.phase).toBe('REFINING');
    expect(step1.directive.kind).toBe('CRITIQUE_AND_REFINE');
    expect(step1.proficiencyAction).toBeNull();

    const step2 = stepLesson(step1.state, {
      type: 'ARTICULATION_GRADED',
      grade: shakyArticulation,
      nextQuestion: q2,
    });
    expect(step2.directive.kind).toBe('NOTE_GAP_AND_ADVANCE');
    expect(step2.state.conceptIndex).toBe(1);
    expect(step2.state.results[0].outcome).toBe('GAP_NOTED');
    expect(step2.proficiencyAction).toEqual({
      conceptId: 'c1',
      isApproved: true,
      outcome: { kind: 'articulation', verdict: 'SHAKY' },
    });
  });

  it('forces a RECAP when hard turnCap is reached and places unreached concepts in toReview', () => {
    const c1 = makeConcept('c1', 'EXPLAIN');
    const c2 = makeConcept('c2', 'EXPLAIN');
    const q1 = makeQuestion('q1', 'c1');

    const init = initLessonState({
      config: { ...baseConfig, turnCap: 4 },
      path: [c1, c2],
      currentQuestion: q1,
    });

    // turnCount = 1 -> nextTurnCount = 3 (< 4) -> re-explaining
    const step1 = stepLesson(init.state, {
      type: 'QUIZ_GRADED',
      grade: shakyQuiz,
    });
    expect(step1.state.turnCount).toBe(3);
    expect(step1.state.isCompleted).toBe(false);

    // turnCount = 3 -> nextTurnCount = 5 (>= 4) -> TURN_CAP_REACHED forces RECAP
    expect(
      willAdvanceToNextConcept(step1.state, {
        kind: 'quiz',
        grade: correctQuiz,
      }),
    ).toBe(false);

    const step2 = stepLesson(step1.state, {
      type: 'QUIZ_GRADED',
      grade: correctQuiz,
    });
    expect(step2.state.isCompleted).toBe(true);
    expect(step2.state.phase).toBe('RECAP');
    expect(step2.state.completionReason).toBe('TURN_CAP_REACHED');
    expect(step2.directive.kind).toBe('RECAP');
    expect(step2.state.recap?.knownWell.map((i) => i.conceptId)).toEqual([
      'c1',
    ]);
    expect(step2.state.recap?.toReview.map((i) => i.conceptId)).toEqual(['c2']);
  });

  it('supports MANUAL_END producing RECAP and blocks further graded turns', () => {
    const c1 = makeConcept('c1', 'ARTICULATE');
    const q1 = makeQuestion('q1', 'c1');
    const init = initLessonState({
      config: baseConfig,
      path: [c1],
      currentQuestion: q1,
    });

    const ended = stepLesson(init.state, { type: 'MANUAL_END' });
    expect(ended.state.isCompleted).toBe(true);
    expect(ended.state.completionReason).toBe('MANUAL_END');
    expect(ended.state.recap?.toReview.map((i) => i.conceptId)).toEqual(['c1']);

    expect(() =>
      stepLesson(ended.state, {
        type: 'ARTICULATION_GRADED',
        grade: strongArticulation,
      }),
    ).toThrow(TutorStateError);
  });

  it('round-trips LessonState cleanly through parseLessonState and buildLessonRecap', () => {
    const c1 = makeConcept('c1', 'ARTICULATE');
    const q1 = makeQuestion('q1', 'c1');
    const init = initLessonState({
      config: baseConfig,
      path: [c1],
      currentQuestion: q1,
    });

    const parsed = parseLessonState(JSON.parse(JSON.stringify(init.state)));
    expect(parsed).toEqual(init.state);
    expect(parseLessonState(null)).toBeNull();
    expect(parseLessonState({ invalid: true })).toBeNull();

    const recap = buildLessonRecap([c1], []);
    expect(recap.knownWell).toEqual([]);
    expect(recap.toReview).toHaveLength(1);
  });
});
