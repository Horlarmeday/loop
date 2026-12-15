import { beforeEach, describe, expect, it, vi } from 'vitest';

const sessionCreateMock = vi.fn();
const sessionUpdateMock = vi.fn();
const sessionFindUniqueMock = vi.fn();
const messageCreateMock = vi.fn();
const conceptFindUniqueMock = vi.fn();
const conceptFindManyMock = vi.fn();
const userConceptProficiencyFindManyMock = vi.fn();
const userConceptProficiencyFindUniqueMock = vi.fn();
const userConceptProficiencyUpsertMock = vi.fn();
const proficiencyEventCreateMock = vi.fn();
const transactionMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      create: sessionCreateMock,
      update: sessionUpdateMock,
      findUnique: sessionFindUniqueMock,
    },
    message: {
      create: messageCreateMock,
    },
    concept: {
      findUnique: conceptFindUniqueMock,
      findMany: conceptFindManyMock,
    },
    userConceptProficiency: {
      findMany: userConceptProficiencyFindManyMock,
      findUnique: userConceptProficiencyFindUniqueMock,
      upsert: userConceptProficiencyUpsertMock,
    },
    proficiencyEvent: {
      create: proficiencyEventCreateMock,
    },
    $transaction: transactionMock,
  },
}));

const getAvailableQuestionForConceptMock = vi.fn();
const recordQuestionExposureMock = vi.fn();

vi.mock('@/lib/questions', () => ({
  getAvailableQuestionForConcept: (...args: unknown[]) =>
    getAvailableQuestionForConceptMock(...args),
  recordQuestionExposure: (...args: unknown[]) =>
    recordQuestionExposureMock(...args),
}));

const tutorGenerateMock = vi.fn();
const tutorStreamMock = vi.fn();
const graderGenerateMock = vi.fn();

vi.mock('@/lib/model', () => ({
  getModel: (role: string) => {
    if (role === 'tutor') {
      return {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        generate: tutorGenerateMock,
        stream: tutorStreamMock,
      };
    }
    if (role === 'grader') {
      return {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        generate: graderGenerateMock,
        stream: vi.fn(),
      };
    }
    throw new Error(`Unexpected role: ${role}`);
  },
}));

const {
  createLessonSession,
  getLessonSession,
  advanceLessonSession,
  endLessonSession,
} = await import('./service');
const { SessionError } = await import('@/lib/session/errors');
const { ModelResponseError, ModelUnavailableError } =
  await import('@/lib/model/types');

const conceptA = {
  id: 'sd-framework',
  topicId: 'system-design',
  title: 'System Design Framework',
  summary: 'Structured architecture framing.',
  dependsOn: [],
  interviewW: 1.2,
};

const conceptB = {
  id: 'cache-invalidation',
  topicId: 'system-design',
  title: 'Cache Invalidation',
  summary: 'Maintaining cache consistency with databases.',
  dependsOn: ['sd-framework'],
  interviewW: 1.1,
};

const quizA = {
  id: 'q-a',
  conceptId: 'sd-framework',
  kind: 'QUIZ',
  prompt: 'Why clarify SLAs first?',
  modelAnswer:
    'Latency and availability budgets shape storage and replication.',
  difficulty: 3,
  source: 'generated',
  approved: true,
};

const quizB = {
  id: 'q-b',
  conceptId: 'cache-invalidation',
  kind: 'QUIZ',
  prompt: 'Why combine cache-aside invalidation with a TTL?',
  modelAnswer: 'TTL bounds staleness if a delete fails.',
  difficulty: 3,
  source: 'generated',
  approved: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation(async (ops: Promise<unknown>[]) =>
    Promise.all(ops),
  );
  recordQuestionExposureMock.mockImplementation((opts) =>
    Promise.resolve({ id: `exp-${opts.questionId}`, ...opts }),
  );
  userConceptProficiencyUpsertMock.mockImplementation((args) =>
    Promise.resolve({ id: 'prof-1', ...args.create }),
  );
  proficiencyEventCreateMock.mockImplementation((args) =>
    Promise.resolve({ id: 'ev-1', ...args.data }),
  );
  sessionUpdateMock.mockImplementation((args) =>
    Promise.resolve({
      id: args.where.id,
      userId: 'user-1',
      type: 'LESSON',
      status: args.data.status ?? 'ACTIVE',
      mode: 'TEXT',
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
      endedAt: args.data.endedAt ?? null,
    }),
  );
});

describe('Tutor service (Tier-1)', () => {
  it('creates a single-concept drill session via conceptId in ARTICULATE mode when assessed >= 50', async () => {
    conceptFindUniqueMock.mockResolvedValue(conceptB);
    userConceptProficiencyFindManyMock.mockResolvedValue([
      { conceptId: 'cache-invalidation', score: 62, assessed: true },
    ]);
    getAvailableQuestionForConceptMock.mockResolvedValue(quizB);
    sessionCreateMock.mockResolvedValue({
      id: 'lesson-1',
      userId: 'user-1',
      type: 'LESSON',
      status: 'ACTIVE',
      mode: 'TEXT',
    });
    tutorGenerateMock.mockResolvedValue({
      text: 'Walk me through cache invalidation in 90 seconds.',
      usage: { tokensIn: 300, tokensOut: 40 },
    });
    messageCreateMock.mockResolvedValue({
      id: 'msg-1',
      role: 'ASSISTANT',
      content: 'Walk me through cache invalidation in 90 seconds.',
      conceptId: 'cache-invalidation',
      createdAt: new Date(),
    });

    const result = await createLessonSession({
      userId: 'user-1',
      input: { conceptId: 'cache-invalidation' },
    });

    expect(result.session.id).toBe('lesson-1');
    expect(result.session.config.topicId).toBe('system-design');
    expect(result.session.state.mode).toBe('ARTICULATE');
    expect(result.session.state.phase).toBe('ARTICULATING');
    expect(result.session.state.path).toHaveLength(1);
    expect(getAvailableQuestionForConceptMock).toHaveBeenCalledWith(
      'cache-invalidation',
      expect.objectContaining({ userId: 'user-1', kind: 'QUIZ' }),
    );
    expect(recordQuestionExposureMock).toHaveBeenCalledWith({
      userId: 'user-1',
      questionId: 'q-b',
    });
  });

  it('throws SessionError UNKNOWN_CONCEPT when conceptId does not exist', async () => {
    conceptFindUniqueMock.mockResolvedValue(null);

    await expect(
      createLessonSession({
        userId: 'user-1',
        input: { conceptId: 'nonexistent' },
      }),
    ).rejects.toMatchObject({ code: 'UNKNOWN_CONCEPT' });
  });

  it('creates a topic lesson falling back to root concepts in EXPLAIN mode when 0 concepts are assessed', async () => {
    conceptFindManyMock.mockResolvedValue([conceptB, conceptA]);
    userConceptProficiencyFindManyMock.mockResolvedValue([]);
    getAvailableQuestionForConceptMock.mockResolvedValue(quizA);
    sessionCreateMock.mockResolvedValue({
      id: 'lesson-root',
      userId: 'user-1',
      type: 'LESSON',
      status: 'ACTIVE',
      mode: 'TEXT',
    });
    tutorGenerateMock.mockResolvedValue({
      text: 'Let us start with System Design Framework...',
      usage: { tokensIn: 250, tokensOut: 60 },
    });
    messageCreateMock.mockResolvedValue({
      id: 'msg-1',
      role: 'ASSISTANT',
      content: 'Let us start with System Design Framework...',
      conceptId: 'sd-framework',
      createdAt: new Date(),
    });

    const result = await createLessonSession({
      userId: 'user-1',
      input: { topicId: 'system-design', maxConcepts: 2 },
    });

    expect(result.session.state.path[0].conceptId).toBe('sd-framework');
    expect(result.session.state.mode).toBe('EXPLAIN');
    expect(result.session.state.phase).toBe('EXPLAINING');
  });

  it('marks session FAILED if opening tutor model call throws ModelResponseError', async () => {
    conceptFindUniqueMock.mockResolvedValue(conceptA);
    userConceptProficiencyFindManyMock.mockResolvedValue([]);
    getAvailableQuestionForConceptMock.mockResolvedValue(quizA);
    sessionCreateMock.mockResolvedValue({
      id: 'lesson-fail',
      userId: 'user-1',
      type: 'LESSON',
      status: 'ACTIVE',
      mode: 'TEXT',
    });
    tutorGenerateMock.mockRejectedValue(
      new ModelResponseError('Blocked', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        blockReason: 'SAFETY',
        usage: { tokensIn: 200, tokensOut: 0 },
      }),
    );

    await expect(
      createLessonSession({
        userId: 'user-1',
        input: { conceptId: 'sd-framework' },
      }),
    ).rejects.toBeInstanceOf(ModelResponseError);

    expect(sessionUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'lesson-fail' },
        data: expect.objectContaining({
          status: 'FAILED',
          tokensIn: { increment: 200 },
        }),
      }),
    );
  });

  it('advances an articulation turn with streaming onDelta, captures generator usage, and writes proficiency atomically', async () => {
    const initialState = {
      phase: 'ARTICULATING',
      mode: 'ARTICULATE',
      config: { topicId: 'system-design', maxConcepts: 2, turnCap: 12 },
      path: [
        {
          conceptId: 'cache-invalidation',
          title: 'Cache Invalidation',
          summary: 'Maintaining cache consistency.',
          startingMode: 'ARTICULATE',
          initialAssessed: true,
          initialScore: 60,
        },
      ],
      conceptIndex: 0,
      currentQuestion: {
        id: 'q-b',
        conceptId: 'cache-invalidation',
        prompt: quizB.prompt,
        modelAnswer: quizB.modelAnswer,
        approved: false, // tests half-weight rule!
      },
      attemptsOnConcept: 0,
      fellBackToExplain: false,
      turnCount: 1,
      askedQuestionIds: ['q-b'],
      results: [],
      isCompleted: false,
    };

    sessionFindUniqueMock.mockResolvedValue({
      id: 'lesson-stream',
      userId: 'user-1',
      type: 'LESSON',
      status: 'ACTIVE',
      state: initialState,
      messages: [
        {
          id: 'm1',
          role: 'ASSISTANT',
          content: 'Explain cache invalidation.',
          conceptId: 'cache-invalidation',
          createdAt: new Date(),
        },
      ],
    });

    graderGenerateMock.mockResolvedValue({
      text: JSON.stringify({
        verdict: 'STRONG',
        missed: [],
        seniorWouldName: ['Dual-write race'],
        whatToCut: [],
        gapReason: null,
        summary: 'Crisp explanation.',
      }),
      usage: { tokensIn: 400, tokensOut: 80 },
    });

    userConceptProficiencyFindUniqueMock.mockResolvedValue({
      userId: 'user-1',
      conceptId: 'cache-invalidation',
      score: 60,
      assessed: true,
      reps: 0,
      easeFactor: 2.5,
      intervalDays: 0,
      nextReviewAt: new Date(),
    });

    tutorStreamMock.mockImplementation(async function* () {
      yield 'Good ';
      yield 'recap.';
      return { tokensIn: 500, tokensOut: 30 };
    });

    messageCreateMock
      .mockResolvedValueOnce({
        id: 'm-user',
        role: 'USER',
        content: 'Cache-aside deletes keys...',
        conceptId: 'cache-invalidation',
        createdAt: new Date(),
      })
      .mockResolvedValueOnce({
        id: 'm-tutor',
        role: 'ASSISTANT',
        content: 'Good recap.',
        conceptId: 'cache-invalidation',
        createdAt: new Date(),
      });

    const deltas: string[] = [];
    const grades: unknown[] = [];

    const result = await advanceLessonSession({
      sessionId: 'lesson-stream',
      userId: 'user-1',
      content: 'Cache-aside deletes keys on write with a TTL fallback.',
      onGrade: (g) => {
        grades.push(g);
      },
      onDelta: (chunk) => {
        deltas.push(chunk);
      },
    });

    expect(deltas).toEqual(['Good ', 'recap.']);
    expect(grades).toHaveLength(1);
    expect(result.isCompleted).toBe(true);
    expect(result.tutorMessage.content).toBe('Good recap.');

    // Unapproved question halves ARTICULATION_STRONG k (0.05 -> 0.025): 60 + 40 * 0.025 = 61
    expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { score: 61, assessed: true },
      }),
    );
    expect(proficiencyEventCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        conceptId: 'cache-invalidation',
        sessionId: 'lesson-stream',
        source: 'TUTOR_ARTICULATION',
        scoreBefore: 60,
        scoreAfter: 61,
        delta: 1,
        practice: false,
        partial: false,
        baseline: false,
        approved: false,
        evidence: {
          kind: 'tutor_articulation',
          verdict: 'STRONG',
          summary: 'Crisp explanation.',
        },
      }),
    });

    // Combined grader + streamed tutor usage billed atomically
    expect(sessionUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'COMPLETED',
          tokensIn: { increment: 900 },
          tokensOut: { increment: 110 },
        }),
      }),
    );
  });

  it('keeps session ACTIVE on ModelUnavailableError without persisting unresponded user turn', async () => {
    const initialState = {
      phase: 'EXPLAINING',
      mode: 'EXPLAIN',
      config: { topicId: 'system-design', maxConcepts: 1, turnCap: 12 },
      path: [
        {
          conceptId: 'sd-framework',
          title: 'System Design Framework',
          summary: 'Structured framing.',
          startingMode: 'EXPLAIN',
          initialAssessed: false,
          initialScore: null,
        },
      ],
      conceptIndex: 0,
      currentQuestion: {
        id: 'q-a',
        conceptId: 'sd-framework',
        prompt: quizA.prompt,
        modelAnswer: quizA.modelAnswer,
        approved: true,
      },
      attemptsOnConcept: 0,
      fellBackToExplain: false,
      turnCount: 1,
      askedQuestionIds: ['q-a'],
      results: [],
      isCompleted: false,
    };

    sessionFindUniqueMock.mockResolvedValue({
      id: 'lesson-unavail',
      userId: 'user-1',
      type: 'LESSON',
      status: 'ACTIVE',
      state: initialState,
      messages: [],
    });

    graderGenerateMock.mockRejectedValue(
      new ModelUnavailableError('Rate limited', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        status: 429,
        quotaExhausted: true,
        retryAfterSeconds: 30,
      }),
    );

    await expect(
      advanceLessonSession({
        sessionId: 'lesson-unavail',
        userId: 'user-1',
        content: 'My answer',
      }),
    ).rejects.toBeInstanceOf(ModelUnavailableError);

    expect(messageCreateMock).not.toHaveBeenCalled();
    expect(sessionUpdateMock).not.toHaveBeenCalled();
  });

  it('keeps lesson ACTIVE and records grader spend when tutor stream times out', async () => {
    const initialState = {
      phase: 'EXPLAINING',
      mode: 'EXPLAIN',
      config: { topicId: 'system-design', maxConcepts: 1, turnCap: 12 },
      path: [
        {
          conceptId: 'sd-framework',
          title: 'System Design Framework',
          summary: 'Structured framing.',
          startingMode: 'EXPLAIN',
          initialAssessed: false,
          initialScore: null,
        },
      ],
      conceptIndex: 0,
      currentQuestion: {
        id: 'q-a',
        conceptId: 'sd-framework',
        prompt: quizA.prompt,
        modelAnswer: quizA.modelAnswer,
        approved: true,
      },
      attemptsOnConcept: 0,
      fellBackToExplain: false,
      turnCount: 1,
      askedQuestionIds: ['q-a'],
      results: [],
      isCompleted: false,
    };

    sessionFindUniqueMock.mockResolvedValue({
      id: 'lesson-timeout',
      userId: 'user-1',
      type: 'LESSON',
      status: 'ACTIVE',
      state: initialState,
      messages: [],
    });

    graderGenerateMock.mockResolvedValue({
      text: JSON.stringify({
        verdict: 'CORRECT',
        missingOrWrong: null,
        deeperNuance: 'Tail latency matters.',
        summary: 'Accurate.',
      }),
      usage: { tokensIn: 120, tokensOut: 40 },
    });

    const timeoutErr = Object.assign(new Error('CLI timed out'), {
      name: 'TimeoutError',
    });
    tutorGenerateMock.mockRejectedValue(timeoutErr);

    await expect(
      advanceLessonSession({
        sessionId: 'lesson-timeout',
        userId: 'user-1',
        content: 'My answer',
      }),
    ).rejects.toMatchObject({ name: 'TimeoutError' });

    expect(messageCreateMock).not.toHaveBeenCalled();
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'lesson-timeout', status: 'ACTIVE' },
      data: expect.objectContaining({
        tokensIn: { increment: 120 },
        tokensOut: { increment: 40 },
      }),
    });
    const updateData = sessionUpdateMock.mock.calls[0][0].data;
    expect(updateData.status).toBeUndefined();
  });

  it('rejects getLessonSession with NOT_FOUND if session type is INTERVIEW', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      id: 'int-1',
      userId: 'user-1',
      type: 'INTERVIEW',
      status: 'ACTIVE',
      messages: [],
    });

    await expect(
      getLessonSession({ sessionId: 'int-1', userId: 'user-1' }),
    ).rejects.toThrow(SessionError);
  });

  it('ends an active lesson session manually with recap and without enqueueing ReportJob', async () => {
    const initialState = {
      phase: 'EXPLAINING',
      mode: 'EXPLAIN',
      config: { topicId: 'system-design', maxConcepts: 1, turnCap: 12 },
      path: [
        {
          conceptId: 'sd-framework',
          title: 'System Design Framework',
          summary: 'Structured framing.',
          startingMode: 'EXPLAIN',
          initialAssessed: false,
          initialScore: null,
        },
      ],
      conceptIndex: 0,
      currentQuestion: {
        id: 'q-a',
        conceptId: 'sd-framework',
        prompt: quizA.prompt,
        modelAnswer: quizA.modelAnswer,
        approved: true,
      },
      attemptsOnConcept: 0,
      fellBackToExplain: false,
      turnCount: 1,
      askedQuestionIds: ['q-a'],
      results: [],
      isCompleted: false,
    };

    sessionFindUniqueMock.mockResolvedValue({
      id: 'lesson-end',
      userId: 'user-1',
      type: 'LESSON',
      status: 'ACTIVE',
      state: initialState,
    });

    const ended = await endLessonSession({
      sessionId: 'lesson-end',
      userId: 'user-1',
    });

    expect(ended.session.status).toBe('COMPLETED');
    expect(ended.recap.toReview).toHaveLength(1);
    expect(ended.state.completionReason).toBe('MANUAL_END');
  });
});
