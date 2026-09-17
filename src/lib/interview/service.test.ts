import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateMock = vi.fn();
const sessionCreateMock = vi.fn();
const sessionUpdateMock = vi.fn();
const sessionFindUniqueMock = vi.fn();
const messageCreateMock = vi.fn();
const transactionMock = vi.fn();

const questionFindManyMock = vi.fn();
const conceptFindManyMock = vi.fn();
const userConceptProficiencyFindManyMock = vi.fn();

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
    question: {
      findMany: questionFindManyMock,
    },
    concept: {
      findMany: conceptFindManyMock,
    },
    userConceptProficiency: {
      findMany: userConceptProficiencyFindManyMock,
    },
    reportJob: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    report: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: transactionMock,
  },
}));

const getAvailableQuestionForTopicMock = vi.fn();
const getAvailableQuestionForActiveTopicsMock = vi.fn();
const recordQuestionExposureMock = vi.fn();

vi.mock('@/lib/questions', () => ({
  getAvailableQuestionForTopic: (...args: unknown[]) =>
    getAvailableQuestionForTopicMock(...args),
  getAvailableQuestionForActiveTopics: (...args: unknown[]) =>
    getAvailableQuestionForActiveTopicsMock(...args),
  recordQuestionExposure: (...args: unknown[]) =>
    recordQuestionExposureMock(...args),
}));

vi.mock('@/lib/model', () => ({
  getModel: (role: string) => {
    if (role !== 'interviewer') {
      throw new Error(`Unexpected role: ${role}`);
    }
    return {
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      generate: generateMock,
    };
  },
}));

const {
  createInterviewSession,
  advanceInterviewSession,
  endInterviewSession,
  recordCandidateAnswer,
  getSessionWithConfig,
  recordTransportLoss,
  resumeInterviewSession,
} = await import('./service');
const { SessionConfigError } = await import('@/lib/session/config');
const { ModelResponseError, ModelUnavailableError } =
  await import('@/lib/model/types');
const { parseInterviewState } = await import('./machine');
const { SEED_QUESTIONS, SEED_TOPIC_IDS } = await import('./questions');

beforeEach(() => {
  vi.clearAllMocks();
  conceptFindManyMock.mockResolvedValue([]);
  userConceptProficiencyFindManyMock.mockResolvedValue([]);
  getAvailableQuestionForTopicMock.mockImplementation(
    async (topicId: string, opts?: { excludeQuestionIds?: string[] }) => {
      const candidates = SEED_QUESTIONS.filter(
        (q) =>
          q.topicId === topicId &&
          (!opts?.excludeQuestionIds ||
            !opts.excludeQuestionIds.includes(q.id)),
      );
      if (candidates.length === 0) {
        return null;
      }
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      return {
        id: chosen.id,
        conceptId: chosen.conceptId,
        kind: 'INTERVIEW',
        prompt: chosen.prompt,
        modelAnswer:
          chosen.modelAnswer ?? 'Key criteria and solution tradeoffs',
        difficulty: 3,
        source: 'authored',
        approved: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    },
  );
  recordQuestionExposureMock.mockResolvedValue(undefined);

  questionFindManyMock.mockImplementation(
    async ({ where }: { where?: { id?: { in?: string[] } } }) => {
      const ids = where?.id?.in ?? [];
      return ids.map((id) => {
        const seed = SEED_QUESTIONS.find((q) => q.id === id);
        return {
          id,
          concept: {
            topicId: seed?.topicId ?? 'system-design',
          },
        };
      });
    },
  );

  getAvailableQuestionForActiveTopicsMock.mockImplementation(
    async (topicIds: string[], opts?: { excludeQuestionIds?: string[] }) => {
      for (const topicId of topicIds) {
        const candidates = SEED_QUESTIONS.filter(
          (q) =>
            q.topicId === topicId &&
            (!opts?.excludeQuestionIds ||
              !opts.excludeQuestionIds.includes(q.id)),
        );
        if (candidates.length > 0) {
          const chosen =
            candidates[Math.floor(Math.random() * candidates.length)];
          return {
            question: {
              id: chosen.id,
              conceptId: chosen.conceptId,
              kind: 'INTERVIEW',
              prompt: chosen.prompt,
              modelAnswer:
                chosen.modelAnswer ?? 'Key criteria and solution tradeoffs',
              difficulty: 3,
              source: 'authored',
              approved: true,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            topicId,
          };
        }
      }
      return { question: null, topicId: null };
    },
  );

  let lastCreatedSession: Record<string, unknown> | null = null;

  sessionCreateMock.mockImplementation(async ({ data }) => {
    const record = {
      id: 'session-123',
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    lastCreatedSession = record;
    return record;
  });

  sessionUpdateMock.mockImplementation(async ({ data }) => ({
    id: 'session-123',
    userId: 'user-456',
    type: 'INTERVIEW',
    status: data.status ?? 'ACTIVE',
    tokensIn: data.tokensIn?.increment ?? 50,
    tokensOut: data.tokensOut?.increment ?? 30,
    costUsd: data.costUsd?.increment ?? 0.000025,
    practice:
      (lastCreatedSession as { practice?: boolean } | null)?.practice ?? false,
    baseline:
      (lastCreatedSession as { baseline?: boolean } | null)?.baseline ?? false,
    config: data.config ??
      lastCreatedSession?.config ?? {
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        difficulty: 3,
        practice: false,
      },
  }));

  messageCreateMock.mockImplementation(async ({ data }) => ({
    id: 'msg-999',
    ...data,
    createdAt: new Date(),
  }));

  transactionMock.mockImplementation(async (operations) =>
    Promise.all(operations),
  );

  generateMock.mockResolvedValue({
    text: 'How would you architect cache invalidation across distributed caches?',
    usage: { tokensIn: 50, tokensOut: 30 },
  });
});

describe('createInterviewSession', () => {
  it('creates session with system-owned difficulty, runs interviewer turn, and records tokens', async () => {
    const result = await createInterviewSession({
      userId: 'user-456',
      input: {
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
      },
    });

    // 1. Session created with system-default difficulty and practice: false
    expect(sessionCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-456',
        type: 'INTERVIEW',
        status: 'ACTIVE',
        practice: false,
        baseline: false,
        config: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
          difficulty: 3,
          systemDifficulty: 3,
          practice: false,
          baseline: false,
          probeBudget: 2,
          turnCap: 16,
        },
      }),
    });

    // 2. Model called with cache-stable prompt bound to the chosen concept
    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining(
          `Target Concept: ${result.question.conceptId}`,
        ),
        messages: [{ role: 'user', content: 'Begin the interview.' }],
      }),
    );

    // 3. Message persisted carrying conceptId
    expect(messageCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sessionId: 'session-123',
        userId: 'user-456',
        role: 'ASSISTANT',
        conceptId: result.question.conceptId,
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        tokensIn: 50,
        tokensOut: 30,
      }),
    });

    // 4. Tokens and cost accumulate on session
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'session-123' },
      data: {
        tokensIn: { increment: 50 },
        tokensOut: { increment: 30 },
        costUsd: { increment: expect.any(Number) },
      },
    });

    // 5. Message write, token accumulation, and exposure share one transaction, so spend
    //    and exposure are never persisted apart from the message that incurred it.
    expect(transactionMock).toHaveBeenCalledTimes(1);
    expect(transactionMock.mock.calls[0][0]).toHaveLength(3);

    expect(result.question.topicId).toBe('system-design');
    expect(result.message.content).toContain('cache invalidation');
  });

  it('creates baseline session with fixed parameters and pulls initial question from activeTopics', async () => {
    const result = await createInterviewSession({
      userId: 'user-456',
      input: {
        baseline: true,
        activeTopics: ['system-design', 'frontend-internals'],
      },
    });

    expect(result.session.baseline).toBe(true);
    expect(result.session.config.baseline).toBe(true);
    expect(result.session.config.activeTopics).toEqual([
      'system-design',
      'frontend-internals',
    ]);
    expect(result.session.config.difficulty).toBe(3);
    expect(result.session.config.systemDifficulty).toBe(3);
    expect(result.session.config.style).toBe('big tech');
    expect(result.session.config.practice).toBe(false);
    expect(result.session.config.probeBudget).toBe(1);

    expect(sessionCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          baseline: true,
          practice: false,
        }),
      }),
    );
    expect(getAvailableQuestionForActiveTopicsMock).toHaveBeenCalledWith(
      ['system-design', 'frontend-internals'],
      expect.anything(),
    );
  });

  it('derives difficulty from concept proficiencies for standard session', async () => {
    conceptFindManyMock.mockResolvedValueOnce([
      { id: 'c1', topicId: 'system-design' },
    ]);
    userConceptProficiencyFindManyMock.mockResolvedValueOnce([
      { conceptId: 'c1', score: 75, assessed: true },
    ]);

    const result = await createInterviewSession({
      userId: 'user-456',
      input: {
        topic: 'system-design',
        style: 'tough',
        length: 'standard',
      },
    });

    expect(result.session.config.difficulty).toBe(4);
    expect(result.session.config.systemDifficulty).toBe(4);
    expect(result.session.practice).toBe(false);
    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('System Difficulty: 4 of 5'),
      }),
    );
  });

  it('runs practice session below derived difficulty while preserving systemDifficulty', async () => {
    conceptFindManyMock.mockResolvedValueOnce([
      { id: 'c1', topicId: 'system-design' },
    ]);
    userConceptProficiencyFindManyMock.mockResolvedValueOnce([
      { conceptId: 'c1', score: 75, assessed: true },
    ]);

    const result = await createInterviewSession({
      userId: 'user-456',
      input: {
        topic: 'system-design',
        style: 'tough',
        length: 'standard',
        practice: true,
      },
    });

    // Derived system difficulty is 4, practice is 4 - 1 = 3
    expect(result.session.config.difficulty).toBe(3);
    expect(result.session.config.systemDifficulty).toBe(4);
    expect(result.session.practice).toBe(true);
    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('System Difficulty: 3 of 5'),
      }),
    );
  });

  it('draws from every seed question for the topic rather than a fixed one', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i += 1) {
      const result = await createInterviewSession({
        userId: 'user-456',
        input: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
        },
      });
      seen.add(result.question.id);
    }

    expect(seen).toContain('seed-sys-cache-inv');
    expect(seen).toContain('seed-sys-scaling-reads');
  });

  it('rejects a topic with no seed question before creating a session row', async () => {
    await expect(
      createInterviewSession({
        userId: 'user-456',
        input: {
          topic: 'quantum-computing',
          style: 'startup',
          length: 'standard',
        },
      }),
    ).rejects.toThrow(/quantum-computing|Topic must be one of/);

    expect(sessionCreateMock).not.toHaveBeenCalled();
    expect(generateMock).not.toHaveBeenCalled();
  });

  it('marks session FAILED if model generation fails or times out', async () => {
    generateMock.mockRejectedValueOnce(new Error('Model timeout'));

    await expect(
      createInterviewSession({
        userId: 'user-456',
        input: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
        },
      }),
    ).rejects.toThrow('Model timeout');

    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'session-123' },
      data: expect.objectContaining({
        status: 'FAILED',
        endedAt: expect.any(Date),
      }),
    });
  });

  it('records usage carried on a blocked response, which is still billed', async () => {
    generateMock.mockRejectedValueOnce(
      new ModelResponseError('gemini/gemini-3.8-flash returned no text', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        blockReason: 'SAFETY',
        usage: { tokensIn: 120, tokensOut: 0 },
      }),
    );

    await expect(
      createInterviewSession({
        userId: 'user-456',
        input: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
        },
      }),
    ).rejects.toThrowError(ModelResponseError);

    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'session-123' },
      data: expect.objectContaining({
        status: 'FAILED',
        tokensIn: { increment: 120 },
        tokensOut: { increment: 0 },
        costUsd: { increment: expect.any(Number) },
      }),
    });
  });
});

describe('recordCandidateAnswer', () => {
  it('records user answer and enforces config parsing on read', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce({
      id: 'session-123',
      userId: 'user-456',
      status: 'ACTIVE',
      config: {
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        difficulty: 3,
        practice: false,
      },
    });

    const result = await recordCandidateAnswer({
      sessionId: 'session-123',
      userId: 'user-456',
      content: 'We use write-through cache with Redis.',
    });

    expect(messageCreateMock).toHaveBeenCalledWith({
      data: {
        sessionId: 'session-123',
        userId: 'user-456',
        role: 'USER',
        content: 'We use write-through cache with Redis.',
        tokensIn: 0,
        tokensOut: 0,
      },
    });

    expect(result.config.topic).toBe('system-design');
  });

  it('rejects empty answer', async () => {
    await expect(
      recordCandidateAnswer({
        sessionId: 'session-123',
        userId: 'user-456',
        content: '   ',
      }),
    ).rejects.toThrow(/empty/i);
  });

  it('fails loudly if session has a stale or corrupted config', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce({
      id: 'session-123',
      userId: 'user-456',
      status: 'ACTIVE',
      config: {
        topic: 'system-design',
        style: 'corrupted-style',
      },
    });

    await expect(
      recordCandidateAnswer({
        sessionId: 'session-123',
        userId: 'user-456',
        content: 'Valid answer',
      }),
    ).rejects.toThrowError(SessionConfigError);
  });
});

describe('getSessionWithConfig', () => {
  it('returns session with parsed config and ordered messages', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce({
      id: 'session-123',
      userId: 'user-456',
      status: 'ACTIVE',
      config: {
        topic: 'postgres',
        style: 'tough',
        length: 'deep',
        difficulty: 4,
        practice: false,
      },
      messages: [
        { id: 'm1', role: 'ASSISTANT', content: 'Index question' },
        { id: 'm2', role: 'USER', content: 'Index answer' },
      ],
    });

    const result = await getSessionWithConfig('session-123', 'user-456');
    expect(result.id).toBe('session-123');
    expect(result.config.difficulty).toBe(4);
    expect(result.messages).toHaveLength(2);
  });
});

describe('advanceInterviewSession', () => {
  const activeSessionWithState = {
    id: 'session-123',
    userId: 'user-456',
    status: 'ACTIVE',
    tokensIn: 50,
    tokensOut: 30,
    costUsd: 0.000025,
    practice: false,
    config: {
      topic: 'system-design',
      style: 'startup',
      length: 'quick', // probeBudget: 1, turnCap: 8
      difficulty: 3,
      practice: false,
      probeBudget: 1,
      turnCap: 8,
    },
    state: {
      phase: 'ASKING',
      config: {
        topic: 'system-design',
        style: 'startup',
        length: 'quick',
        difficulty: 3,
        practice: false,
        probeBudget: 1,
        turnCap: 8,
      },
      currentQuestion: {
        id: 'seed-sys-cache-inv',
        topicId: 'system-design',
        conceptId: 'cache-invalidation',
        prompt: 'Design cache invalidation across distributed caches.',
        focalPoints: ['Write-through vs write-back'],
      },
      questionIndex: 0,
      probesCount: 0,
      turnCount: 1,
      askedQuestionIds: ['seed-sys-cache-inv'],
      isCompleted: false,
    },
    messages: [
      {
        id: 'm1',
        role: 'ASSISTANT',
        content: 'Design cache invalidation across distributed caches.',
        conceptId: 'cache-invalidation',
        createdAt: new Date('2026-09-13T07:00:00Z'),
      },
    ],
  };

  describe('answerCount on terminal writes', () => {
    // The Evaluator's partial threshold reads this off state ([[adr-0010]]).
    // Absent, a session with ample evidence looks like one with none.
    function persistedState() {
      const call = sessionUpdateMock.mock.calls.at(-1)?.[0];
      return call?.data?.state;
    }

    it('stamps the count when the turn cap ends the interview', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        ...activeSessionWithState,
        // turnCount 6 of turnCap 8: answering leaves no room for another turn.
        state: { ...activeSessionWithState.state, turnCount: 6 },
      });

      const result = await advanceInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
        content: 'Request coalescing on the hot key.',
      });

      expect(result.isCompleted).toBe(true);
      expect(generateMock).not.toHaveBeenCalled();
      // One stored ASSISTANT message, plus the answer written in this same
      // transaction, which is not yet in the loaded messages.
      expect(persistedState()).toMatchObject({ answerCount: 1 });
    });

    it('stamps the count when the session dies mid-turn', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
      generateMock.mockRejectedValueOnce(new Error('unrecognised fault'));

      await expect(
        advanceInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
          content: 'Write-through with a short TTL.',
        }),
      ).rejects.toThrow(/unrecognised fault/);

      const state = persistedState();
      expect(state).toMatchObject({ answerCount: 1 });
    });

    it('leaves a still-running session unstamped', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
      generateMock.mockResolvedValueOnce({
        text: 'What breaks during a stampede?',
        usage: { tokensIn: 80, tokensOut: 25 },
      });

      const result = await advanceInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
        content: 'Write-through with a short TTL.',
      });

      // A stale count on a live session would be read back as final.
      expect(result.isCompleted).toBe(false);
      expect(persistedState()).not.toHaveProperty('answerCount');
    });
  });

  it('records candidate answer, steps machine to PROBING, calls model for probe, and accumulates spend', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
    generateMock.mockResolvedValueOnce({
      text: 'What happens during a cache stampede if a hot key expires?',
      usage: { tokensIn: 80, tokensOut: 25 },
    });

    const result = await advanceInterviewSession({
      sessionId: 'session-123',
      userId: 'user-456',
      content: 'We use write-through caching with Redis.',
    });

    // Model called with prompt
    expect(generateMock).toHaveBeenCalledTimes(1);

    // Messages persisted and spend accumulated in transaction
    expect(transactionMock).toHaveBeenCalled();
    expect(result.state.phase).toBe('PROBING');
    expect(result.state.probesCount).toBe(1);
    expect(result.state.turnCount).toBe(3);
    expect(result.isCompleted).toBe(false);
    expect(result.userMessage.content).toBe(
      'We use write-through caching with Redis.',
    );
    expect(result.interviewerMessage?.content).toContain('cache stampede');
  });

  it('handles question-shaped candidate answer cleanly and generates interviewer redirect', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
    generateMock.mockResolvedValueOnce({
      text: "I'd like to hear your thinking on that. How would you choose between the two?",
      usage: { tokensIn: 85, tokensOut: 20 },
    });

    const result = await advanceInterviewSession({
      sessionId: 'session-123',
      userId: 'user-456',
      content: "I'm not sure — is it write-through or write-behind?",
    });

    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(result.interviewerMessage?.content).toContain(
      "I'd like to hear your thinking on that",
    );
    expect(result.state.phase).toBe('PROBING');
    expect(result.isCompleted).toBe(false);
  });

  it('forces completion when turnCap is reached on candidate answer', async () => {
    const sessionNearCap = {
      ...activeSessionWithState,
      state: {
        ...activeSessionWithState.state,
        turnCount: 7, // turnCap is 8, so candidate answer becomes turn 8!
      },
    };
    sessionFindUniqueMock.mockResolvedValueOnce(sessionNearCap);

    const result = await advanceInterviewSession({
      sessionId: 'session-123',
      userId: 'user-456',
      content: 'Final answer hitting the turn cap.',
    });

    // Should NOT call model because interview completed immediately
    expect(generateMock).not.toHaveBeenCalled();

    expect(result.state.phase).toBe('SCORING');
    expect(result.state.turnCount).toBe(8);
    expect(result.isCompleted).toBe(true);
    expect(result.interviewerMessage).toBeNull();
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'session-123', status: 'ACTIVE' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        endedAt: expect.any(Date),
      }),
    });
  });

  it('advances to next question when probe budget is exhausted and questions remain', async () => {
    const sessionProbeExhausted = {
      ...activeSessionWithState,
      state: {
        ...activeSessionWithState.state,
        phase: 'PROBING',
        probesCount: 1, // Budget is 1, so 1 probe was already asked
        turnCount: 3,
      },
    };
    sessionFindUniqueMock.mockResolvedValueOnce(sessionProbeExhausted);
    getAvailableQuestionForTopicMock.mockResolvedValueOnce({
      id: 'seed-sys-scaling-reads',
      conceptId: 'scaling-reads',
      kind: 'INTERVIEW',
      prompt:
        'Our primary database is saturated with read queries during peak traffic. How would you scale reads while accounting for replica lag and read-your-own-writes guarantees?',
      modelAnswer: 'Key criteria and solution tradeoffs',
      difficulty: 3,
      source: 'authored',
      approved: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    generateMock.mockResolvedValueOnce({
      text: 'Our primary database is saturated with read queries. How would you scale reads?',
      usage: { tokensIn: 90, tokensOut: 30 },
    });

    const result = await advanceInterviewSession({
      sessionId: 'session-123',
      userId: 'user-456',
      content: 'Answer to probe 1.',
    });

    expect(result.state.phase).toBe('ASKING');
    expect(result.state.questionIndex).toBe(1);
    expect(result.state.probesCount).toBe(0);
    expect(result.state.currentQuestion.id).toBe('seed-sys-scaling-reads');
    expect(result.interviewerMessage?.content).toContain('scale reads');
    expect(result.interviewerMessage?.conceptId).toBe('scaling-reads');
    // Candidate's answer to Question 1 must be stamped with Question 1's conceptId, NOT Question 2's
    expect(messageCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        role: 'USER',
        conceptId: 'cache-invalidation',
      }),
    });
  });

  it('completes gracefully when questions in seed bank for topic are exhausted', async () => {
    const sessionAllQuestionsAsked = {
      ...activeSessionWithState,
      state: {
        ...activeSessionWithState.state,
        phase: 'PROBING',
        probesCount: 1,
        turnCount: 4,
        // All 4 system-design seed questions have been asked
        askedQuestionIds: [
          'seed-sys-cache-inv',
          'seed-sys-scaling-reads',
          'seed-sys-api-contract-evolution',
          'seed-sys-cache-stampede',
        ],
      },
    };
    sessionFindUniqueMock.mockResolvedValueOnce(sessionAllQuestionsAsked);

    const result = await advanceInterviewSession({
      sessionId: 'session-123',
      userId: 'user-456',
      content: 'Answer to second question probe.',
    });

    // No more questions available -> completes gracefully
    expect(generateMock).not.toHaveBeenCalled();
    expect(result.state.phase).toBe('SCORING');
    expect(result.isCompleted).toBe(true);
    expect(result.interviewerMessage).toBeNull();
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'session-123', status: 'ACTIVE' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        endedAt: expect.any(Date),
      }),
    });
  });

  it('keeps the session retryable on an unusable response, billing spend without persisting the turn', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
    generateMock.mockRejectedValueOnce(
      new ModelResponseError('gemini/gemini-3.8-flash returned no text', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        blockReason: 'SAFETY',
        usage: { tokensIn: 110, tokensOut: 0 },
      }),
    );

    await expect(
      advanceInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
        content: 'Valid candidate answer',
      }),
    ).rejects.toThrowError(ModelResponseError);

    // A FAILED session rejects the next answer with NOT_ACTIVE, stranding the
    // user on a Retry button that cannot work. Bill the spend, keep it ACTIVE.
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: 'session-123', status: 'ACTIVE' },
      data: {
        tokensIn: { increment: 110 },
        tokensOut: { increment: 0 },
        costUsd: { increment: expect.any(Number) },
      },
    });
    expect(sessionUpdateMock).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );
    expect(messageCreateMock).not.toHaveBeenCalled();
  });

  it('resubmitting the same answer after an unusable response succeeds', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
    generateMock.mockRejectedValueOnce(
      new ModelResponseError('gemini/gemini-3.8-flash returned no text', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        blockReason: 'SAFETY',
        usage: { tokensIn: 110, tokensOut: 0 },
      }),
    );

    await expect(
      advanceInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
        content: 'We use write-through caching with Redis.',
      }),
    ).rejects.toThrowError(ModelResponseError);

    sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
    generateMock.mockResolvedValueOnce({
      text: 'What happens during a cache stampede if a hot key expires?',
      usage: { tokensIn: 80, tokensOut: 25 },
    });

    const result = await advanceInterviewSession({
      sessionId: 'session-123',
      userId: 'user-456',
      content: 'We use write-through caching with Redis.',
    });

    expect(result.state.phase).toBe('PROBING');
    expect(result.interviewerMessage?.content).toContain('cache stampede');
  });

  it('does NOT mark session FAILED or persist user message on ModelUnavailableError', async () => {
    sessionFindUniqueMock.mockResolvedValueOnce(activeSessionWithState);
    generateMock.mockRejectedValueOnce(
      new ModelUnavailableError('gemini/gemini-3.8-flash quota exhausted', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        quotaExhausted: true,
        retryAfterSeconds: 30,
      }),
    );

    await expect(
      advanceInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
        content: 'Valid candidate answer',
      }),
    ).rejects.toThrowError(ModelUnavailableError);

    // Session must stay ACTIVE and un-updated so the caller can retry
    expect(sessionUpdateMock).not.toHaveBeenCalled();
    expect(messageCreateMock).not.toHaveBeenCalled();
  });

  it('rejects empty candidate answer', async () => {
    await expect(
      advanceInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
        content: '   ',
      }),
    ).rejects.toThrow(/empty/i);
  });

  describe('endInterviewSession', () => {
    const endableSession = {
      ...activeSessionWithState,
      messages: [
        ...activeSessionWithState.messages,
        {
          id: 'm2',
          role: 'USER',
          content: 'Write-through with a short TTL.',
          conceptId: 'cache-invalidation',
          createdAt: new Date('2026-09-13T07:01:00Z'),
        },
        {
          id: 'm3',
          role: 'ASSISTANT',
          content: 'What breaks during a stampede?',
          conceptId: 'cache-invalidation',
          createdAt: new Date('2026-09-13T07:02:00Z'),
        },
        {
          id: 'm4',
          role: 'USER',
          content: 'Request coalescing on the hot key.',
          conceptId: 'cache-invalidation',
          createdAt: new Date('2026-09-13T07:03:00Z'),
        },
      ],
    };

    it('ends the session as MANUAL_END and marks it COMPLETED', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce(endableSession);

      const result = await endInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
      });

      expect(result.state.phase).toBe('SCORING');
      expect(result.state.isCompleted).toBe(true);
      expect(result.state.completionReason).toBe('MANUAL_END');
      expect(generateMock).not.toHaveBeenCalled();

      expect(sessionUpdateMock).toHaveBeenCalledWith({
        where: { id: 'session-123', status: 'ACTIVE' },
        data: expect.objectContaining({
          status: 'COMPLETED',
          endedAt: expect.any(Date),
        }),
      });
    });

    it('records the substantive answer count for the later Evaluator', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce(endableSession);

      const result = await endInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
      });

      // Two USER messages: the threshold itself is the Evaluator's to apply.
      expect(result.answerCount).toBe(2);
      expect(sessionUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            state: expect.objectContaining({ answerCount: 2 }),
          }),
        }),
      );
    });

    it('maps a lost status-guard race to NOT_ACTIVE rather than a generic fault', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce(endableSession);
      // A concurrent end or turn-cap completion landed between the read and the
      // guarded update, so `where: { status: 'ACTIVE' }` matches no row.
      sessionUpdateMock.mockRejectedValueOnce(
        Object.assign(new Error('Record to update not found.'), {
          code: 'P2025',
        }),
      );

      // Same situation as the pre-read check, so it must reach the client as
      // the same 409 rather than depending on which side of the read it fell.
      await expect(
        endInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
        }),
      ).rejects.toMatchObject({ name: 'SessionError', code: 'NOT_ACTIVE' });
    });

    it('does not disguise an unrelated database fault as NOT_ACTIVE', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce(endableSession);
      sessionUpdateMock.mockRejectedValueOnce(
        Object.assign(new Error('connection terminated'), { code: 'P1001' }),
      );

      await expect(
        endInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
        }),
      ).rejects.toThrow(/connection terminated/);
    });

    it('refuses to end a session that is already over', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        ...endableSession,
        status: 'COMPLETED',
      });

      await expect(
        endInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
        }),
      ).rejects.toThrow(/COMPLETED/);

      expect(sessionUpdateMock).not.toHaveBeenCalled();
    });

    it('refuses to end another user’s session, and a missing one', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce(endableSession);
      await expect(
        endInterviewSession({
          sessionId: 'session-123',
          userId: 'someone-else',
        }),
      ).rejects.toThrow(/Unauthorized/);

      sessionFindUniqueMock.mockResolvedValueOnce(null);
      await expect(
        endInterviewSession({ sessionId: 'missing', userId: 'user-456' }),
      ).rejects.toThrow(/not found/);

      expect(sessionUpdateMock).not.toHaveBeenCalled();
    });
  });

  describe('Question Service Integration & Exposure Tracking', () => {
    it('resolves initial question from database and records exposure immediately at session creation', async () => {
      const dbQuestion = {
        id: 'q-db-123',
        conceptId: 'cache-invalidation',
        kind: 'INTERVIEW',
        prompt: 'Custom database prompt',
        modelAnswer: 'Custom model answer',
        difficulty: 3,
        source: 'generated',
        approved: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      getAvailableQuestionForTopicMock.mockResolvedValueOnce(dbQuestion);
      generateMock.mockResolvedValueOnce({
        text: 'Opening interviewer question',
        usage: { tokensIn: 100, tokensOut: 20 },
      });

      const result = await createInterviewSession({
        userId: 'user-456',
        input: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
        },
      });

      expect(getAvailableQuestionForTopicMock).toHaveBeenCalledWith(
        'system-design',
        expect.objectContaining({
          userId: 'user-456',
          kind: 'INTERVIEW',
        }),
      );

      expect(recordQuestionExposureMock).toHaveBeenCalledWith({
        userId: 'user-456',
        questionId: 'q-db-123',
      });

      const parsedState = parseInterviewState(result.session.state);
      expect(parsedState).not.toBeNull();
      expect(parsedState?.currentQuestion.id).toBe('q-db-123');
      expect(parsedState?.currentQuestion.prompt).toBe(
        'Custom database prompt',
      );
      expect(result.question.id).toBe('q-db-123');
    });

    it('resolves next question from database and records exposure immediately when probe budget is exhausted', async () => {
      const dbNextQuestion = {
        id: 'q-next-789',
        conceptId: 'scaling-reads',
        kind: 'INTERVIEW',
        prompt: 'Next database question',
        modelAnswer: 'Next model answer',
        difficulty: 3,
        source: 'generated',
        approved: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const sessionProbeExhausted = {
        ...activeSessionWithState,
        state: {
          ...activeSessionWithState.state,
          phase: 'PROBING' as const,
          probesCount: 1, // Budget is 1, so 1 probe was already asked
          turnCount: 3,
        },
      };

      sessionFindUniqueMock.mockResolvedValueOnce(sessionProbeExhausted);
      getAvailableQuestionForTopicMock.mockResolvedValueOnce(dbNextQuestion);
      generateMock.mockResolvedValueOnce({
        text: 'Interviewer asks next question',
        usage: { tokensIn: 120, tokensOut: 25 },
      });

      const result = await advanceInterviewSession({
        sessionId: 'session-123',
        userId: 'user-456',
        content: 'Candidate answer with probe budget exhausted',
      });

      expect(getAvailableQuestionForTopicMock).toHaveBeenCalledWith(
        'system-design',
        expect.objectContaining({
          userId: 'user-456',
          kind: 'INTERVIEW',
          excludeQuestionIds: ['seed-sys-cache-inv'],
        }),
      );

      expect(recordQuestionExposureMock).toHaveBeenCalledWith({
        userId: 'user-456',
        questionId: 'q-next-789',
      });

      expect(result.state.currentQuestion.id).toBe('q-next-789');
      expect(result.state.askedQuestionIds).toContain('q-next-789');
    });

    it('does NOT record exposure when model generation fails during advanceInterviewSession', async () => {
      const dbNextQuestion = {
        id: 'q-next-retryable',
        conceptId: 'scaling-reads',
        kind: 'INTERVIEW',
        prompt: 'Next database question',
        modelAnswer: 'Next model answer',
        difficulty: 3,
        source: 'generated',
        approved: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const sessionProbeExhausted = {
        ...activeSessionWithState,
        state: {
          ...activeSessionWithState.state,
          phase: 'PROBING' as const,
          probesCount: 1,
          turnCount: 3,
        },
      };

      sessionFindUniqueMock.mockResolvedValueOnce(sessionProbeExhausted);
      getAvailableQuestionForTopicMock.mockResolvedValueOnce(dbNextQuestion);
      generateMock.mockRejectedValueOnce(
        new ModelUnavailableError('quota exhausted', {
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          status: 429,
          quotaExhausted: true,
        }),
      );

      await expect(
        advanceInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
          content: 'Candidate answer',
        }),
      ).rejects.toThrow('quota exhausted');

      expect(recordQuestionExposureMock).not.toHaveBeenCalled();
    });
  });

  describe('Deep interview question sustainability across all topics (Issue #34)', () => {
    for (const topic of SEED_TOPIC_IDS) {
      it(`sustains a Deep interview for topic "${topic}" without question exhaustion`, async () => {
        const currentSessionResult = await createInterviewSession({
          userId: 'user-456',
          input: {
            topic,
            style: 'startup',
            length: 'deep',
          },
        });

        expect(currentSessionResult.session.config.length).toBe('deep');
        expect(currentSessionResult.session.config.turnCap).toBe(26);
        expect(currentSessionResult.session.config.probeBudget).toBe(3);
        expect(currentSessionResult.session.state?.phase).toBe('ASKING');

        let currentState = currentSessionResult.session.state!;
        const messages: Array<{
          id: string;
          role: string;
          content: string;
          conceptId: string | null;
          createdAt: Date;
        }> = [
          {
            id: 'msg-init',
            role: 'ASSISTANT',
            content: currentSessionResult.message.content,
            conceptId: currentSessionResult.question.conceptId,
            createdAt: new Date(),
          },
        ];

        while (!currentState.isCompleted) {
          const sessionMockData = {
            id: 'session-123',
            userId: 'user-456',
            type: 'INTERVIEW',
            status: 'ACTIVE',
            practice: false,
            config: currentSessionResult.session.config,
            state: currentState,
            messages: [...messages],
          };

          sessionFindUniqueMock.mockResolvedValueOnce(sessionMockData);

          const turnResult = await advanceInterviewSession({
            sessionId: 'session-123',
            userId: 'user-456',
            content: 'Detailed technical response demonstrating key criteria.',
          });

          currentState = turnResult.state;
          messages.push({
            id: `msg-user-${currentState.turnCount}`,
            role: 'USER',
            content: turnResult.userMessage.content,
            conceptId: turnResult.userMessage.conceptId ?? null,
            createdAt: new Date(),
          });

          if (turnResult.interviewerMessage) {
            messages.push({
              id: `msg-interviewer-${currentState.turnCount}`,
              role: 'ASSISTANT',
              content: turnResult.interviewerMessage.content,
              conceptId: turnResult.interviewerMessage.conceptId ?? null,
              createdAt: new Date(),
            });
          }
        }

        expect(currentState.isCompleted).toBe(true);
        expect(currentState.completionReason).toBe('TURN_CAP_REACHED');
        expect(currentState.completionReason).not.toBe('QUESTIONS_EXHAUSTED');
        expect(currentState.turnCount).toBe(26);
        expect(currentState.askedQuestionIds.length).toBe(4);

        const topicSeedIds = SEED_QUESTIONS.filter(
          (q) => q.topicId === topic,
        ).map((q) => q.id);
        for (const askedId of currentState.askedQuestionIds) {
          expect(topicSeedIds).toContain(askedId);
        }
      });
    }
  });

  describe('Baseline interview multi-topic progression', () => {
    it('runs baseline across multiple active topics and finishes with TURN_CAP_REACHED', async () => {
      const activeTopics = ['system-design', 'frontend-internals'];
      const currentSessionResult = await createInterviewSession({
        userId: 'user-456',
        input: {
          baseline: true,
          activeTopics,
        },
      });

      expect(currentSessionResult.session.baseline).toBe(true);
      expect(currentSessionResult.session.config.baseline).toBe(true);
      expect(currentSessionResult.session.config.probeBudget).toBe(1);

      let currentState = currentSessionResult.session.state!;
      const messages: Array<{
        id: string;
        role: string;
        content: string;
        conceptId: string | null;
        createdAt: Date;
      }> = [
        {
          id: 'msg-init',
          role: 'ASSISTANT',
          content: currentSessionResult.message.content,
          conceptId: currentSessionResult.question.conceptId,
          createdAt: new Date(),
        },
      ];

      while (!currentState.isCompleted) {
        const sessionMockData = {
          id: 'session-123',
          userId: 'user-456',
          type: 'INTERVIEW',
          status: 'ACTIVE',
          practice: false,
          baseline: true,
          config: currentSessionResult.session.config,
          state: currentState,
          messages: [...messages],
        };

        sessionFindUniqueMock.mockResolvedValueOnce(sessionMockData);

        const turnResult = await advanceInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
          content: 'Solid technical response addressing requirements.',
        });

        currentState = turnResult.state;
        messages.push({
          id: `msg-user-${currentState.turnCount}`,
          role: 'USER',
          content: turnResult.userMessage.content,
          conceptId: turnResult.userMessage.conceptId ?? null,
          createdAt: new Date(),
        });

        if (turnResult.interviewerMessage) {
          messages.push({
            id: `msg-interviewer-${currentState.turnCount}`,
            role: 'ASSISTANT',
            content: turnResult.interviewerMessage.content,
            conceptId: turnResult.interviewerMessage.conceptId ?? null,
            createdAt: new Date(),
          });
        }
      }

      expect(currentState.isCompleted).toBe(true);
      expect(currentState.completionReason).toBe('TURN_CAP_REACHED');
      // For 2 active topics, target count is 2 questions
      expect(currentState.askedQuestionIds.length).toBe(2);
      // Total 8 turns (4 interviewer messages + 4 candidate responses)
      expect(currentState.turnCount).toBe(8);
    });

    it('runs baseline for single active topic with 2 questions target', async () => {
      const activeTopics = ['system-design'];
      const currentSessionResult = await createInterviewSession({
        userId: 'user-456',
        input: {
          baseline: true,
          activeTopics,
        },
      });

      let currentState = currentSessionResult.session.state!;
      const messages: Array<{
        id: string;
        role: string;
        content: string;
        conceptId: string | null;
        createdAt: Date;
      }> = [
        {
          id: 'msg-init',
          role: 'ASSISTANT',
          content: currentSessionResult.message.content,
          conceptId: currentSessionResult.question.conceptId,
          createdAt: new Date(),
        },
      ];

      while (!currentState.isCompleted) {
        const sessionMockData = {
          id: 'session-123',
          userId: 'user-456',
          type: 'INTERVIEW',
          status: 'ACTIVE',
          practice: false,
          baseline: true,
          config: currentSessionResult.session.config,
          state: currentState,
          messages: [...messages],
        };

        sessionFindUniqueMock.mockResolvedValueOnce(sessionMockData);

        const turnResult = await advanceInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
          content: 'Detailed response.',
        });

        currentState = turnResult.state;
        messages.push({
          id: `msg-user-${currentState.turnCount}`,
          role: 'USER',
          content: turnResult.userMessage.content,
          conceptId: turnResult.userMessage.conceptId ?? null,
          createdAt: new Date(),
        });

        if (turnResult.interviewerMessage) {
          messages.push({
            id: `msg-interviewer-${currentState.turnCount}`,
            role: 'ASSISTANT',
            content: turnResult.interviewerMessage.content,
            conceptId: turnResult.interviewerMessage.conceptId ?? null,
            createdAt: new Date(),
          });
        }
      }

      expect(currentState.isCompleted).toBe(true);
      expect(currentState.completionReason).toBe('TURN_CAP_REACHED');
      // For 1 active topic, target count is 2 questions
      expect(currentState.askedQuestionIds.length).toBe(2);
      expect(currentState.turnCount).toBe(8);
    });

    it('runs baseline across 4 active topics, asking 4 questions over 16 turns', async () => {
      const activeTopics = [
        'system-design',
        'frontend-internals',
        'backend-rest-apis',
        'postgres',
      ];
      const currentSessionResult = await createInterviewSession({
        userId: 'user-456',
        input: {
          baseline: true,
          activeTopics,
        },
      });

      expect(currentSessionResult.session.config.turnCap).toBe(16);

      let currentState = currentSessionResult.session.state!;
      const messages: Array<{
        id: string;
        role: string;
        content: string;
        conceptId: string | null;
        createdAt: Date;
      }> = [
        {
          id: 'msg-init',
          role: 'ASSISTANT',
          content: currentSessionResult.message.content,
          conceptId: currentSessionResult.question.conceptId,
          createdAt: new Date(),
        },
      ];

      while (!currentState.isCompleted) {
        const sessionMockData = {
          id: 'session-123',
          userId: 'user-456',
          type: 'INTERVIEW',
          status: 'ACTIVE',
          practice: false,
          baseline: true,
          config: currentSessionResult.session.config,
          state: currentState,
          messages: [...messages],
        };

        sessionFindUniqueMock.mockResolvedValueOnce(sessionMockData);

        const turnResult = await advanceInterviewSession({
          sessionId: 'session-123',
          userId: 'user-456',
          content: 'Thorough answer covering system trade-offs.',
        });

        currentState = turnResult.state;
        messages.push({
          id: `msg-user-${currentState.turnCount}`,
          role: 'USER',
          content: turnResult.userMessage.content,
          conceptId: turnResult.userMessage.conceptId ?? null,
          createdAt: new Date(),
        });

        if (turnResult.interviewerMessage) {
          messages.push({
            id: `msg-interviewer-${currentState.turnCount}`,
            role: 'ASSISTANT',
            content: turnResult.interviewerMessage.content,
            conceptId: turnResult.interviewerMessage.conceptId ?? null,
            createdAt: new Date(),
          });
        }
      }

      expect(currentState.isCompleted).toBe(true);
      expect(currentState.completionReason).toBe('TURN_CAP_REACHED');
      // For 4 active topics, target count is 4 questions
      expect(currentState.askedQuestionIds.length).toBe(4);
      // 4 questions * 4 turns each = 16 turns
      expect(currentState.turnCount).toBe(16);
    });
  });

  describe('recordTransportLoss', () => {
    it('records transport loss for active voice session', async () => {
      const lostAt = new Date('2026-09-16T12:00:00.000Z');
      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-v1',
        userId: 'user-1',
        status: 'ACTIVE',
        mode: 'VOICE',
      });
      sessionUpdateMock.mockResolvedValueOnce({});

      const result = await recordTransportLoss({
        sessionId: 'sess-v1',
        userId: 'user-1',
        lostAt,
      });

      expect(result.sessionId).toBe('sess-v1');
      expect(result.transportLostAt).toBe(lostAt);
      expect(sessionUpdateMock).toHaveBeenCalledWith({
        where: { id: 'sess-v1' },
        data: { transportLostAt: lostAt },
      });
    });

    it('rejects recording transport loss on non-voice session', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-t1',
        userId: 'user-1',
        status: 'ACTIVE',
        mode: 'TEXT',
      });

      await expect(
        recordTransportLoss({ sessionId: 'sess-t1', userId: 'user-1' }),
      ).rejects.toThrow('Cannot record transport loss for TEXT session');
    });

    it('rejects recording transport loss on non-active session', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-v2',
        userId: 'user-1',
        status: 'COMPLETED',
        mode: 'VOICE',
      });

      await expect(
        recordTransportLoss({ sessionId: 'sess-v2', userId: 'user-1' }),
      ).rejects.toThrow('Cannot record transport loss on COMPLETED session');
    });

    it('rejects recording transport loss by wrong user', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-v3',
        userId: 'owner-user',
        status: 'ACTIVE',
        mode: 'VOICE',
      });

      await expect(
        recordTransportLoss({ sessionId: 'sess-v3', userId: 'attacker' }),
      ).rejects.toThrow('Unauthorized access to session');
    });
  });

  describe('resumeInterviewSession', () => {
    it('resumes abandoned and resumable voice session', async () => {
      const mockState = {
        phase: 'SCORING',
        isCompleted: true,
        completionReason: 'ABANDONED',
        turnCount: 2,
        probesCount: 0,
        questionIndex: 0,
        askedQuestionIds: ['q-1'],
        currentQuestion: {
          id: 'q-1',
          conceptId: 'con-1',
          content: 'Explain indexing',
        },
        config: {
          topic: 'postgres',
          style: 'tough',
          length: 'quick',
          difficulty: 3,
          practice: false,
          probeBudget: 2,
          turnCap: 8,
          baseline: false,
        },
      };

      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-resume-1',
        userId: 'user-1',
        type: 'INTERVIEW',
        status: 'ABANDONED',
        mode: 'VOICE',
        resumable: true,
        config: mockState.config,
        state: mockState,
        messages: [
          {
            id: 'm-1',
            role: 'ASSISTANT',
            content: 'Explain indexing',
            conceptId: 'con-1',
            createdAt: new Date('2026-09-16T12:00:00Z'),
          },
        ],
      });

      sessionUpdateMock.mockResolvedValueOnce({
        id: 'sess-resume-1',
        userId: 'user-1',
        type: 'INTERVIEW',
        status: 'ACTIVE',
        mode: 'VOICE',
        resumable: false,
      });

      const result = await resumeInterviewSession({
        sessionId: 'sess-resume-1',
        userId: 'user-1',
      });

      expect(result.session.status).toBe('ACTIVE');
      expect(result.session.resumable).toBe(false);
      expect(result.session.state.isCompleted).toBe(false);
      expect(result.session.state.phase).toBe('ASKING');
      expect(sessionUpdateMock).toHaveBeenCalledWith({
        where: { id: 'sess-resume-1' },
        data: expect.objectContaining({
          status: 'ACTIVE',
          transportLostAt: null,
          resumable: false,
          endedAt: null,
        }),
      });
    });

    it('rejects resume if session is not abandoned', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-active',
        userId: 'user-1',
        status: 'ACTIVE',
        mode: 'VOICE',
        resumable: false,
        messages: [],
      });

      await expect(
        resumeInterviewSession({ sessionId: 'sess-active', userId: 'user-1' }),
      ).rejects.toThrow('cannot be resumed');
    });

    it('rejects resume if session is not resumable', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-non-res',
        userId: 'user-1',
        status: 'ABANDONED',
        mode: 'TEXT',
        resumable: false,
        messages: [],
      });

      await expect(
        resumeInterviewSession({ sessionId: 'sess-non-res', userId: 'user-1' }),
      ).rejects.toThrow('cannot be resumed');
    });

    it('rejects resume by different user', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        id: 'sess-other',
        userId: 'user-real',
        status: 'ABANDONED',
        mode: 'VOICE',
        resumable: true,
        messages: [],
      });

      await expect(
        resumeInterviewSession({ sessionId: 'sess-other', userId: 'user-imposter' }),
      ).rejects.toThrow('Unauthorized access to session');
    });
  });
});
