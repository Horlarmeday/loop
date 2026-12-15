import {
  ARTICULATE_PROFICIENCY_THRESHOLD,
  TutorStateError,
  lessonStateSchema,
  type ArticulationGrade,
  type LessonCompletionReason,
  type LessonConceptOutcome,
  type LessonConceptResult,
  type LessonConfig,
  type LessonEvent,
  type LessonPathItem,
  type LessonQuestion,
  type LessonRecap,
  type LessonRecapItem,
  type LessonState,
  type ProficiencyAction,
  type QuizGrade,
  type TutorConceptMode,
  type TutorDirective,
  type TutorPhase,
} from './types';

/**
 * Branches tutor entry mode on existing proficiency ([[adr-0004]]):
 * - Unassessed (`assessed !== true`) ALWAYS starts in EXPLAIN mode, even when
 *   Postgres defaults `score` to 50.0.
 * - Assessed with score < ARTICULATE_PROFICIENCY_THRESHOLD (50) starts in EXPLAIN.
 * - Assessed with score >= 50 starts in ARTICULATE-first mode.
 */
export function selectStartingMode(
  proficiency?: { assessed: boolean; score: number } | null,
): TutorConceptMode {
  if (!proficiency || !proficiency.assessed) {
    return 'EXPLAIN';
  }
  return proficiency.score >= ARTICULATE_PROFICIENCY_THRESHOLD
    ? 'ARTICULATE'
    : 'EXPLAIN';
}

export function parseLessonState(raw: unknown): LessonState | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const parsed = lessonStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function phaseForMode(mode: TutorConceptMode): TutorPhase {
  return mode === 'ARTICULATE' ? 'ARTICULATING' : 'EXPLAINING';
}

/**
 * Builds the end-of-lesson recap partitioning concepts into `knownWell` and
 * `toReview`, including any unreached or mid-flight concepts when ended early
 * or truncated by the turn cap.
 */
export function buildLessonRecap(
  path: LessonPathItem[],
  results: LessonConceptResult[],
): LessonRecap {
  const knownWell: LessonRecapItem[] = [];
  const toReview: LessonRecapItem[] = [];
  const recordedIds = new Set<string>();

  for (const r of results) {
    recordedIds.add(r.conceptId);
    const item: LessonRecapItem = {
      conceptId: r.conceptId,
      conceptTitle: r.conceptTitle,
      ...(r.note ? { note: r.note } : {}),
    };

    if (r.outcome === 'KNOWN_WELL' || r.outcome === 'RECOVERED') {
      knownWell.push(item);
    } else {
      toReview.push(item);
    }
  }

  for (const pathItem of path) {
    if (!recordedIds.has(pathItem.conceptId)) {
      toReview.push({
        conceptId: pathItem.conceptId,
        conceptTitle: pathItem.title,
        note: 'Not yet completed in this session',
      });
    }
  }

  return { knownWell, toReview };
}

/**
 * Pure helper letting the service layer determine before calling `stepLesson`
 * whether a graded turn will advance to the next concept in `state.path` (and
 * therefore needs a fresh `QUIZ` question fetched for `path[conceptIndex + 1]`).
 */
export function willAdvanceToNextConcept(
  state: LessonState,
  graded:
    | { kind: 'quiz'; grade: QuizGrade }
    | { kind: 'articulation'; grade: ArticulationGrade },
): boolean {
  if (state.isCompleted || state.phase === 'RECAP') {
    return false;
  }

  const nextTurnCount = state.turnCount + 2;
  if (nextTurnCount >= state.config.turnCap) {
    return false;
  }

  if (state.conceptIndex + 1 >= state.path.length) {
    return false;
  }

  if (graded.kind === 'quiz') {
    if (state.phase === 'EXPLAINING') {
      return graded.grade.verdict === 'CORRECT';
    }
    if (state.phase === 'RE_EXPLAINING') {
      return true;
    }
    return false;
  }

  // Articulation
  if (state.phase === 'ARTICULATING') {
    return graded.grade.verdict === 'STRONG';
  }
  if (state.phase === 'REFINING') {
    if (graded.grade.verdict === 'STRONG' || graded.grade.verdict === 'SHAKY') {
      return true;
    }
    // GAP in REFINING: falls back to EXPLAIN if room remains for at least 1 check-in
    const canFallback =
      !state.fellBackToExplain && nextTurnCount + 2 < state.config.turnCap;
    return !canFallback;
  }

  return false;
}

export function initLessonState(opts: {
  config: LessonConfig;
  path: LessonPathItem[];
  currentQuestion: LessonQuestion;
}): { state: LessonState; directive: TutorDirective } {
  if (opts.path.length === 0) {
    throw new TutorStateError('Lesson path must contain at least one concept', {
      code: 'INVALID_PATH',
    });
  }

  const first = opts.path[0];
  const mode = first.startingMode;
  const phase = phaseForMode(mode);

  const state: LessonState = {
    phase,
    mode,
    config: opts.config,
    path: opts.path,
    conceptIndex: 0,
    currentQuestion: opts.currentQuestion,
    attemptsOnConcept: 0,
    fellBackToExplain: false,
    turnCount: 1,
    askedQuestionIds: [opts.currentQuestion.id],
    results: [],
    isCompleted: false,
  };

  const directive: TutorDirective =
    mode === 'ARTICULATE'
      ? { kind: 'OPEN_ARTICULATE', concept: first }
      : {
          kind: 'OPEN_EXPLAIN',
          concept: first,
          question: opts.currentQuestion,
        };

  return { state, directive };
}

function finalizeToRecap(opts: {
  state: LessonState;
  nextTurnCount: number;
  results: LessonConceptResult[];
  reason: LessonCompletionReason;
  lastConcept?: LessonPathItem;
  lastSummary?: string;
  lastCritique?: ArticulationGrade;
  proficiencyAction: ProficiencyAction | null;
}): {
  state: LessonState;
  directive: TutorDirective;
  proficiencyAction: ProficiencyAction | null;
} {
  const recap = buildLessonRecap(opts.state.path, opts.results);
  const nextState: LessonState = {
    ...opts.state,
    phase: 'RECAP',
    turnCount: opts.nextTurnCount,
    results: opts.results,
    isCompleted: true,
    completionReason: opts.reason,
    recap,
  };

  return {
    state: nextState,
    directive: {
      kind: 'RECAP',
      reason: opts.reason,
      recap,
      ...(opts.lastConcept ? { lastConcept: opts.lastConcept } : {}),
      ...(opts.lastSummary ? { lastSummary: opts.lastSummary } : {}),
      ...(opts.lastCritique ? { lastCritique: opts.lastCritique } : {}),
    },
    proficiencyAction: opts.proficiencyAction,
  };
}

function advanceOrRecap(opts: {
  state: LessonState;
  nextTurnCount: number;
  results: LessonConceptResult[];
  outcome: LessonConceptOutcome;
  nextQuestion?: LessonQuestion;
  deeperNuance: string | null;
  gapSummary: string;
  critique?: ArticulationGrade;
  proficiencyAction: ProficiencyAction;
}): {
  state: LessonState;
  directive: TutorDirective;
  proficiencyAction: ProficiencyAction;
} {
  const currentConcept = opts.state.path[opts.state.conceptIndex];
  const hitTurnCap = opts.nextTurnCount >= opts.state.config.turnCap;
  const hasMoreConcepts = opts.state.conceptIndex + 1 < opts.state.path.length;

  if (hitTurnCap || !hasMoreConcepts) {
    const reason: LessonCompletionReason = hitTurnCap
      ? 'TURN_CAP_REACHED'
      : 'CONCEPTS_COMPLETED';

    return {
      ...finalizeToRecap({
        state: opts.state,
        nextTurnCount: opts.nextTurnCount,
        results: opts.results,
        reason,
        lastConcept: currentConcept,
        lastSummary: opts.gapSummary,
        lastCritique: opts.critique,
        proficiencyAction: opts.proficiencyAction,
      }),
      proficiencyAction: opts.proficiencyAction,
    };
  }

  if (!opts.nextQuestion) {
    throw new TutorStateError(
      `Missing nextQuestion when advancing past concept '${currentConcept.conceptId}'`,
      { code: 'MISSING_QUESTION' },
    );
  }

  const nextIndex = opts.state.conceptIndex + 1;
  const nextConcept = opts.state.path[nextIndex];
  const nextMode = nextConcept.startingMode;
  const nextPhase = phaseForMode(nextMode);

  const nextState: LessonState = {
    ...opts.state,
    phase: nextPhase,
    mode: nextMode,
    conceptIndex: nextIndex,
    currentQuestion: opts.nextQuestion,
    attemptsOnConcept: 0,
    fellBackToExplain: false,
    turnCount: opts.nextTurnCount,
    askedQuestionIds: [...opts.state.askedQuestionIds, opts.nextQuestion.id],
    results: opts.results,
  };

  const directive: TutorDirective =
    opts.outcome === 'GAP_NOTED'
      ? {
          kind: 'NOTE_GAP_AND_ADVANCE',
          previousConcept: currentConcept,
          gapSummary: opts.gapSummary,
          critique: opts.critique,
          nextConcept,
          nextQuestion: opts.nextQuestion,
        }
      : {
          kind: 'AFFIRM_AND_ADVANCE',
          previousConcept: currentConcept,
          deeperNuance: opts.deeperNuance,
          critique: opts.critique,
          nextConcept,
          nextQuestion: opts.nextQuestion,
        };

  return {
    state: nextState,
    directive,
    proficiencyAction: opts.proficiencyAction,
  };
}

/**
 * Pure deterministic reducer for the Tutor engine.
 *
 * Enforces all Issue #22 & ADR-0004 rules:
 * - Decoupled from I/O, Prisma, and model calls (Tier-1 testable).
 * - Correct quiz / strong articulation: affirm + nuance, advance (or recap).
 * - Shaky quiz: re-explain with a different analogy, re-quiz once; if still
 *   shaky or wrong, record gap and move on — never lecture.
 * - Shaky articulation: critique + one refinement try; if still shaky, note gap
 *   and move on.
 * - Gap in articulation: immediately record negative proficiency signal and
 *   fall back to EXPLAIN mode for the same concept (if turn budget allows).
 * - Hard turn cap forces a RECAP.
 */
export function stepLesson(
  state: LessonState,
  event: LessonEvent,
): {
  state: LessonState;
  directive: TutorDirective;
  proficiencyAction: ProficiencyAction | null;
} {
  if (event.type === 'MANUAL_END') {
    if (state.isCompleted || state.phase === 'RECAP') {
      const recap = state.recap ?? buildLessonRecap(state.path, state.results);
      return {
        state: { ...state, isCompleted: true, phase: 'RECAP', recap },
        directive: {
          kind: 'RECAP',
          reason: state.completionReason ?? 'MANUAL_END',
          recap,
        },
        proficiencyAction: null,
      };
    }

    return finalizeToRecap({
      state,
      nextTurnCount: state.turnCount,
      results: state.results,
      reason: 'MANUAL_END',
      proficiencyAction: null,
    });
  }

  if (state.isCompleted || state.phase === 'RECAP') {
    throw new TutorStateError(
      `Invalid transition: cannot process '${event.type}' on completed lesson in RECAP phase`,
      { code: 'INVALID_TRANSITION' },
    );
  }

  const currentConcept = state.path[state.conceptIndex];
  const nextTurnCount = state.turnCount + 2;
  const hitTurnCap = nextTurnCount >= state.config.turnCap;

  if (event.type === 'QUIZ_GRADED') {
    if (state.phase !== 'EXPLAINING' && state.phase !== 'RE_EXPLAINING') {
      throw new TutorStateError(
        `Invalid transition: QUIZ_GRADED received in phase '${state.phase}'`,
        { code: 'INVALID_TRANSITION' },
      );
    }

    const { grade } = event;
    const isApproved = state.currentQuestion.approved;

    if (state.phase === 'EXPLAINING') {
      if (grade.verdict === 'CORRECT') {
        const result: LessonConceptResult = {
          conceptId: currentConcept.conceptId,
          conceptTitle: currentConcept.title,
          startingMode: currentConcept.startingMode,
          outcome: 'KNOWN_WELL',
          fellBackToExplain: state.fellBackToExplain,
          attempts: state.attemptsOnConcept + 1,
          note: grade.summary,
        };
        return advanceOrRecap({
          state,
          nextTurnCount,
          results: [...state.results, result],
          outcome: 'KNOWN_WELL',
          nextQuestion: event.nextQuestion,
          deeperNuance: grade.deeperNuance,
          gapSummary: grade.summary,
          proficiencyAction: {
            conceptId: currentConcept.conceptId,
            isApproved,
            outcome: { kind: 'quiz', correct: true, firstTry: true },
          },
        });
      }

      // SHAKY or INCORRECT on first check-in
      if (hitTurnCap) {
        const result: LessonConceptResult = {
          conceptId: currentConcept.conceptId,
          conceptTitle: currentConcept.title,
          startingMode: currentConcept.startingMode,
          outcome: 'GAP_NOTED',
          fellBackToExplain: state.fellBackToExplain,
          attempts: state.attemptsOnConcept + 1,
          note: grade.missingOrWrong ?? grade.summary,
        };
        return finalizeToRecap({
          state,
          nextTurnCount,
          results: [...state.results, result],
          reason: 'TURN_CAP_REACHED',
          lastConcept: currentConcept,
          lastSummary: grade.missingOrWrong ?? grade.summary,
          proficiencyAction: {
            conceptId: currentConcept.conceptId,
            isApproved,
            outcome: { kind: 'quiz', correct: false },
          },
        });
      }

      // Re-explain with a different analogy and re-quiz once
      return {
        state: {
          ...state,
          phase: 'RE_EXPLAINING',
          attemptsOnConcept: state.attemptsOnConcept + 1,
          turnCount: nextTurnCount,
        },
        directive: {
          kind: 'RE_EXPLAIN_AND_REQUIZ',
          concept: currentConcept,
          question: state.currentQuestion,
          missingOrWrong: grade.missingOrWrong ?? grade.summary,
        },
        proficiencyAction: null,
      };
    }

    // phase === 'RE_EXPLAINING'
    if (grade.verdict === 'CORRECT') {
      const result: LessonConceptResult = {
        conceptId: currentConcept.conceptId,
        conceptTitle: currentConcept.title,
        startingMode: currentConcept.startingMode,
        outcome: 'RECOVERED',
        fellBackToExplain: state.fellBackToExplain,
        attempts: state.attemptsOnConcept + 1,
        note: grade.summary,
      };
      return advanceOrRecap({
        state,
        nextTurnCount,
        results: [...state.results, result],
        outcome: 'RECOVERED',
        nextQuestion: event.nextQuestion,
        deeperNuance: grade.deeperNuance,
        gapSummary: grade.summary,
        proficiencyAction: {
          conceptId: currentConcept.conceptId,
          isApproved,
          outcome: { kind: 'quiz', correct: true, reExplain: true },
        },
      });
    }

    // Still shaky/wrong after one re-explain: note gap and move on (never lecture)
    const gapNote = grade.missingOrWrong ?? grade.summary;
    const result: LessonConceptResult = {
      conceptId: currentConcept.conceptId,
      conceptTitle: currentConcept.title,
      startingMode: currentConcept.startingMode,
      outcome: 'GAP_NOTED',
      fellBackToExplain: state.fellBackToExplain,
      attempts: state.attemptsOnConcept + 1,
      note: gapNote,
    };
    return advanceOrRecap({
      state,
      nextTurnCount,
      results: [...state.results, result],
      outcome: 'GAP_NOTED',
      nextQuestion: event.nextQuestion,
      deeperNuance: null,
      gapSummary: gapNote,
      proficiencyAction: {
        conceptId: currentConcept.conceptId,
        isApproved,
        outcome: { kind: 'quiz', correct: false },
      },
    });
  }

  // event.type === 'ARTICULATION_GRADED'
  if (state.phase !== 'ARTICULATING' && state.phase !== 'REFINING') {
    throw new TutorStateError(
      `Invalid transition: ARTICULATION_GRADED received in phase '${state.phase}'`,
      { code: 'INVALID_TRANSITION' },
    );
  }

  const { grade } = event;
  const isApproved = state.currentQuestion.approved;

  if (state.phase === 'ARTICULATING') {
    if (grade.verdict === 'STRONG') {
      const result: LessonConceptResult = {
        conceptId: currentConcept.conceptId,
        conceptTitle: currentConcept.title,
        startingMode: currentConcept.startingMode,
        outcome: 'KNOWN_WELL',
        fellBackToExplain: false,
        attempts: state.attemptsOnConcept + 1,
        note: grade.summary,
        critique: grade,
      };
      return advanceOrRecap({
        state,
        nextTurnCount,
        results: [...state.results, result],
        outcome: 'KNOWN_WELL',
        nextQuestion: event.nextQuestion,
        deeperNuance: grade.seniorWouldName[0] ?? null,
        gapSummary: grade.summary,
        critique: grade,
        proficiencyAction: {
          conceptId: currentConcept.conceptId,
          isApproved,
          outcome: { kind: 'articulation', verdict: 'STRONG' },
        },
      });
    }

    if (grade.verdict === 'SHAKY') {
      if (hitTurnCap) {
        const result: LessonConceptResult = {
          conceptId: currentConcept.conceptId,
          conceptTitle: currentConcept.title,
          startingMode: currentConcept.startingMode,
          outcome: 'GAP_NOTED',
          fellBackToExplain: false,
          attempts: state.attemptsOnConcept + 1,
          note: grade.summary,
          critique: grade,
        };
        return finalizeToRecap({
          state,
          nextTurnCount,
          results: [...state.results, result],
          reason: 'TURN_CAP_REACHED',
          lastConcept: currentConcept,
          lastSummary: grade.summary,
          lastCritique: grade,
          proficiencyAction: {
            conceptId: currentConcept.conceptId,
            isApproved,
            outcome: { kind: 'articulation', verdict: 'SHAKY' },
          },
        });
      }

      return {
        state: {
          ...state,
          phase: 'REFINING',
          attemptsOnConcept: state.attemptsOnConcept + 1,
          turnCount: nextTurnCount,
        },
        directive: {
          kind: 'CRITIQUE_AND_REFINE',
          concept: currentConcept,
          critique: grade,
        },
        proficiencyAction: null,
      };
    }

    // grade.verdict === 'GAP' -> write negative signal immediately, fall back to EXPLAIN
    const gapAction: ProficiencyAction = {
      conceptId: currentConcept.conceptId,
      isApproved,
      outcome: { kind: 'articulation', verdict: 'GAP' },
    };

    if (hitTurnCap) {
      const gapNote = grade.gapReason ?? grade.summary;
      const result: LessonConceptResult = {
        conceptId: currentConcept.conceptId,
        conceptTitle: currentConcept.title,
        startingMode: currentConcept.startingMode,
        outcome: 'GAP_NOTED',
        fellBackToExplain: true,
        attempts: state.attemptsOnConcept + 1,
        note: gapNote,
        critique: grade,
      };
      return finalizeToRecap({
        state,
        nextTurnCount,
        results: [...state.results, result],
        reason: 'TURN_CAP_REACHED',
        lastConcept: currentConcept,
        lastSummary: gapNote,
        lastCritique: grade,
        proficiencyAction: gapAction,
      });
    }

    return {
      state: {
        ...state,
        phase: 'EXPLAINING',
        mode: 'EXPLAIN',
        fellBackToExplain: true,
        attemptsOnConcept: 0,
        turnCount: nextTurnCount,
      },
      directive: {
        kind: 'FALLBACK_TO_EXPLAIN',
        concept: currentConcept,
        question: state.currentQuestion,
        critique: grade,
      },
      proficiencyAction: gapAction,
    };
  }

  // phase === 'REFINING'
  if (grade.verdict === 'STRONG') {
    const result: LessonConceptResult = {
      conceptId: currentConcept.conceptId,
      conceptTitle: currentConcept.title,
      startingMode: currentConcept.startingMode,
      outcome: 'RECOVERED',
      fellBackToExplain: false,
      attempts: state.attemptsOnConcept + 1,
      note: grade.summary,
      critique: grade,
    };
    return advanceOrRecap({
      state,
      nextTurnCount,
      results: [...state.results, result],
      outcome: 'RECOVERED',
      nextQuestion: event.nextQuestion,
      deeperNuance: grade.seniorWouldName[0] ?? null,
      gapSummary: grade.summary,
      critique: grade,
      proficiencyAction: {
        conceptId: currentConcept.conceptId,
        isApproved,
        outcome: { kind: 'articulation', verdict: 'STRONG' },
      },
    });
  }

  if (grade.verdict === 'GAP') {
    const gapAction: ProficiencyAction = {
      conceptId: currentConcept.conceptId,
      isApproved,
      outcome: { kind: 'articulation', verdict: 'GAP' },
    };

    const canFallback =
      !state.fellBackToExplain && nextTurnCount + 2 < state.config.turnCap;

    if (canFallback) {
      return {
        state: {
          ...state,
          phase: 'EXPLAINING',
          mode: 'EXPLAIN',
          fellBackToExplain: true,
          attemptsOnConcept: 0,
          turnCount: nextTurnCount,
        },
        directive: {
          kind: 'FALLBACK_TO_EXPLAIN',
          concept: currentConcept,
          question: state.currentQuestion,
          critique: grade,
        },
        proficiencyAction: gapAction,
      };
    }

    const gapNote = grade.gapReason ?? grade.summary;
    const result: LessonConceptResult = {
      conceptId: currentConcept.conceptId,
      conceptTitle: currentConcept.title,
      startingMode: currentConcept.startingMode,
      outcome: 'GAP_NOTED',
      fellBackToExplain: state.fellBackToExplain,
      attempts: state.attemptsOnConcept + 1,
      note: gapNote,
      critique: grade,
    };
    return advanceOrRecap({
      state,
      nextTurnCount,
      results: [...state.results, result],
      outcome: 'GAP_NOTED',
      nextQuestion: event.nextQuestion,
      deeperNuance: null,
      gapSummary: gapNote,
      critique: grade,
      proficiencyAction: gapAction,
    });
  }

  // Still SHAKY after refinement: note gap and move on (do not lecture or grind)
  const result: LessonConceptResult = {
    conceptId: currentConcept.conceptId,
    conceptTitle: currentConcept.title,
    startingMode: currentConcept.startingMode,
    outcome: 'GAP_NOTED',
    fellBackToExplain: false,
    attempts: state.attemptsOnConcept + 1,
    note: grade.summary,
    critique: grade,
  };
  return advanceOrRecap({
    state,
    nextTurnCount,
    results: [...state.results, result],
    outcome: 'GAP_NOTED',
    nextQuestion: event.nextQuestion,
    deeperNuance: null,
    gapSummary: grade.summary,
    critique: grade,
    proficiencyAction: {
      conceptId: currentConcept.conceptId,
      isApproved,
      outcome: { kind: 'articulation', verdict: 'SHAKY' },
    },
  });
}
