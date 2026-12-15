import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanguageModel } from '@/lib/model/types';
import { SessionConfigError } from '@/lib/session/config';

const sessionFindUniqueMock = vi.fn();
const sessionUpdateMock = vi.fn();
const reportFindUniqueMock = vi.fn();
const reportCreateMock = vi.fn();
const reportJobUpsertMock = vi.fn();
const userConceptProficiencyFindManyMock = vi.fn();
const userConceptProficiencyUpsertMock = vi.fn();
const proficiencyEventCreateManyMock = vi.fn();
const questionFindManyMock = vi.fn();
const transactionMock = vi.fn();
const getConceptsByTopicMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      findUnique: sessionFindUniqueMock,
      update: sessionUpdateMock,
    },
    report: {
      findUnique: reportFindUniqueMock,
      create: reportCreateMock,
    },
    reportJob: {
      upsert: reportJobUpsertMock,
    },
    userConceptProficiency: {
      findMany: userConceptProficiencyFindManyMock,
      upsert: userConceptProficiencyUpsertMock,
    },
    proficiencyEvent: {
      createMany: proficiencyEventCreateManyMock,
    },
    question: {
      findMany: questionFindManyMock,
    },
    $transaction: transactionMock,
  },
}));

vi.mock('@/lib/curriculum', () => ({
  getConceptsByTopic: getConceptsByTopicMock,
}));

const { evaluateSession } = await import('./evaluator');

describe('Evaluator Service (Tier-1)', () => {
  const mockConcepts = [
    {
      id: 'cache-invalidation',
      title: 'Cache Invalidation',
      summary: 'TTL and invalidation',
    },
    { id: 'db-indexing', title: 'DB Indexing', summary: 'B-tree vs Hash' },
  ];

  const mockSession = {
    id: 'sess-123',
    userId: 'user-456',
    status: 'COMPLETED',
    practice: false,
    config: {
      topic: 'system-design',
      style: 'big tech',
      length: 'quick',
      difficulty: 3,
      practice: false,
      probeBudget: 1,
      turnCap: 8,
    },
    messages: [
      { id: 'm1', role: 'ASSISTANT', content: 'Explain cache invalidation.' },
      { id: 'm2', role: 'USER', content: 'We can use TTLs or write-through.' },
    ],
  };

  const validReportJson = JSON.stringify({
    dimensions: {
      correctness: 8,
      depth: 7,
      tradeoffs: 8,
      communication: 9,
    },
    strengths: [
      {
        conceptId: 'cache-invalidation',
        note: 'Accurately articulated write-through cache',
      },
    ],
    gaps: [
      {
        conceptId: 'db-indexing',
        severity: 'medium',
        note: 'Did not address write degradation',
      },
    ],
    modelAnswer: 'A senior answer begins with consistency tradeoffs...',
    overall: 8,
  });

  function createMockModel(
    responses: { text: string; tokensIn?: number; tokensOut?: number }[],
  ): LanguageModel {
    let callIndex = 0;
    return {
      provider: 'anthropic',
      model: 'claude-opus-5',
      generate: vi.fn().mockImplementation(async () => {
        const res = responses[callIndex++] ?? responses[responses.length - 1];
        return {
          text: res.text,
          usage: {
            tokensIn: res.tokensIn ?? 500,
            tokensOut: res.tokensOut ?? 200,
          },
        };
      }),
      stream: vi.fn().mockImplementation(async function* () {
        yield 'not implemented';
        return { tokensIn: 0, tokensOut: 0 };
      }),
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    reportFindUniqueMock.mockResolvedValue(null);
    questionFindManyMock.mockResolvedValue([]);
    sessionFindUniqueMock.mockResolvedValue(mockSession);
    getConceptsByTopicMock.mockResolvedValue(mockConcepts);
    transactionMock.mockImplementation(async (ops: unknown[]) =>
      Promise.all(ops),
    );
    reportCreateMock.mockImplementation(
      async ({ data }: { data: unknown }) => ({
        id: 'rep-1',
        ...(data as object),
      }),
    );
    reportJobUpsertMock.mockImplementation(
      async ({ create }: { create: unknown }) => ({
        id: 'job-1',
        ...(create as object),
      }),
    );
    userConceptProficiencyFindManyMock.mockResolvedValue([]);
    userConceptProficiencyUpsertMock.mockImplementation(
      async ({ create }: { create: unknown }) => ({
        id: 'prof-1',
        ...(create as object),
      }),
    );
    proficiencyEventCreateManyMock.mockResolvedValue({ count: 0 });
    sessionUpdateMock.mockResolvedValue({ id: 'sess-123' });
  });

  it('evaluates a completed session on the first pass and persists report', async () => {
    const mockModel = createMockModel([
      { text: validReportJson, tokensIn: 1000, tokensOut: 300 },
    ]);

    const result = await evaluateSession({
      sessionId: 'sess-123',
      modelOverride: mockModel,
    });

    expect(result.attempts).toBe(1);
    expect(result.report.overall).toBe(8);
    expect(result.report.dimensions.correctness).toBe(8);
    expect(result.report.strengths).toHaveLength(1);
    expect(result.report.strengths[0].conceptId).toBe('cache-invalidation');
    expect(result.report.gaps).toHaveLength(1);
    expect(result.report.gaps[0].conceptId).toBe('db-indexing');
    expect(result.tokensIn).toBe(1000);
    expect(result.tokensOut).toBe(300);

    // Verify DB persistence
    expect(reportCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sessionId: 'sess-123',
          userId: 'user-456',
          overall: 8,
          modelAnswer: expect.stringContaining('senior answer'),
        }),
      }),
    );
    expect(reportJobUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sessionId: 'sess-123' },
        create: expect.objectContaining({ status: 'COMPLETED', attempts: 1 }),
      }),
    );
    expect(sessionUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sess-123' },
        data: expect.objectContaining({
          tokensIn: { increment: 1000 },
          tokensOut: { increment: 300 },
        }),
      }),
    );

    // Verify proficiency write-through for strength (50 -> 60) and gap (50 -> 45)
    expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_conceptId: {
            userId: 'user-456',
            conceptId: 'cache-invalidation',
          },
        },
        create: expect.objectContaining({
          userId: 'user-456',
          conceptId: 'cache-invalidation',
          score: 60,
          assessed: true,
        }),
      }),
    );
    expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_conceptId: { userId: 'user-456', conceptId: 'db-indexing' },
        },
        create: expect.objectContaining({
          userId: 'user-456',
          conceptId: 'db-indexing',
          score: 45,
          assessed: true,
        }),
      }),
    );

    expect(proficiencyEventCreateManyMock).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          userId: 'user-456',
          conceptId: 'cache-invalidation',
          sessionId: 'sess-123',
          source: 'INTERVIEW_REPORT',
          scoreBefore: null,
          scoreAfter: 60,
          delta: 10,
          practice: false,
          partial: false,
          baseline: false,
          approved: true,
          evidence: {
            kind: 'interview_report',
            items: [
              {
                kind: 'strength',
                note: 'Accurately articulated write-through cache',
              },
            ],
          },
        }),
        expect.objectContaining({
          userId: 'user-456',
          conceptId: 'db-indexing',
          sessionId: 'sess-123',
          source: 'INTERVIEW_REPORT',
          scoreBefore: null,
          scoreAfter: 45,
          delta: -5,
          practice: false,
          partial: false,
          baseline: false,
          approved: true,
          evidence: {
            kind: 'interview_report',
            items: [
              {
                kind: 'gap',
                severity: 'medium',
                note: 'Did not address write degradation',
              },
            ],
          },
        }),
      ]),
    });
  });

  it('recovers on turn 2 when turn 1 produces invalid schema', async () => {
    const invalidJson = JSON.stringify({
      dimensions: { correctness: 15 }, // invalid score > 10
      strengths: [],
      gaps: [],
      modelAnswer: 'ans',
      overall: 8,
    });

    const mockModel = createMockModel([
      { text: invalidJson, tokensIn: 800, tokensOut: 50 },
      { text: validReportJson, tokensIn: 1100, tokensOut: 300 },
    ]);

    const result = await evaluateSession({
      sessionId: 'sess-123',
      modelOverride: mockModel,
    });

    expect(mockModel.generate).toHaveBeenCalledTimes(2);
    expect(result.attempts).toBe(2);
    expect(result.report.overall).toBe(8);
    expect(result.tokensIn).toBe(1900); // 800 + 1100
    expect(result.tokensOut).toBe(350); // 50 + 300

    expect(reportJobUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'COMPLETED', attempts: 2 }),
      }),
    );
  });

  it('marks ReportJob FAILED and preserves session messages when retry fails', async () => {
    const brokenJson1 = '{"bad": "json"';
    const brokenJson2 = '{"still": "broken"';

    const mockModel = createMockModel([
      { text: brokenJson1, tokensIn: 500, tokensOut: 20 },
      { text: brokenJson2, tokensIn: 600, tokensOut: 20 },
    ]);

    await expect(
      evaluateSession({
        sessionId: 'sess-123',
        modelOverride: mockModel,
      }),
    ).rejects.toThrow(/Evaluator failed after 1 retry/);

    expect(mockModel.generate).toHaveBeenCalledTimes(2);

    // Verify ReportJob is marked FAILED with recorded error
    expect(reportJobUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sessionId: 'sess-123' },
        create: expect.objectContaining({
          status: 'FAILED',
          attempts: 2,
          lastError: expect.stringContaining('Attempt 1'),
        }),
      }),
    );

    // Transcript is preserved (no message delete calls)
    expect(reportCreateMock).not.toHaveBeenCalled();
    // Billed tokens accumulated
    expect(sessionUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sess-123' },
        data: expect.objectContaining({
          tokensIn: { increment: 1100 },
          tokensOut: { increment: 40 },
        }),
      }),
    );
  });

  it('drops and logs a hallucinated conceptId on retry and persists valid report', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Turn 1 fails on strict schema because of hallucinated concept ID
    const turn1Hallucination = JSON.stringify({
      ...JSON.parse(validReportJson),
      strengths: [{ conceptId: 'caching-strategies', note: 'Hallucinated' }],
    });

    // Turn 2 still contains the hallucinated ID along with a valid ID
    const turn2WithHallucination = JSON.stringify({
      ...JSON.parse(validReportJson),
      strengths: [
        { conceptId: 'cache-invalidation', note: 'Valid note' },
        { conceptId: 'caching-strategies', note: 'Still hallucinated' },
      ],
    });

    const mockModel = createMockModel([
      { text: turn1Hallucination, tokensIn: 600, tokensOut: 100 },
      { text: turn2WithHallucination, tokensIn: 800, tokensOut: 150 },
    ]);

    const result = await evaluateSession({
      sessionId: 'sess-123',
      modelOverride: mockModel,
    });

    expect(result.attempts).toBe(2);
    expect(result.droppedStrengths).toHaveLength(1);
    expect(result.droppedStrengths[0].conceptId).toBe('caching-strategies');
    expect(result.report.strengths).toEqual([
      { conceptId: 'cache-invalidation', note: 'Valid note' },
    ]);

    // Structured warning logged
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Dropping hallucinated conceptId in strengths: "caching-strategies"',
      ),
    );

    // Valid report was still persisted
    expect(reportCreateMock).toHaveBeenCalled();
    expect(reportJobUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'COMPLETED' }),
      }),
    );

    warnSpy.mockRestore();
  });

  it('is idempotent: returns existing report if already evaluated', async () => {
    reportFindUniqueMock.mockResolvedValue({
      id: 'existing-rep',
      sessionId: 'sess-123',
      overall: 9,
      dimensions: { correctness: 9, depth: 9, tradeoffs: 9, communication: 9 },
      strengths: [],
      gaps: [],
      modelAnswer: 'existing answer',
      tokensIn: 500,
      tokensOut: 100,
      costUsd: 0.05,
    });

    const mockModel = createMockModel([{ text: validReportJson }]);

    const result = await evaluateSession({
      sessionId: 'sess-123',
      modelOverride: mockModel,
    });

    expect(result.report.overall).toBe(9);
    expect(mockModel.generate).not.toHaveBeenCalled();
    expect(reportCreateMock).not.toHaveBeenCalled();
    expect(userConceptProficiencyUpsertMock).not.toHaveBeenCalled();
  });

  it('throws when session transcript is empty', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      ...mockSession,
      messages: [],
    });

    const mockModel = createMockModel([{ text: validReportJson }]);

    await expect(
      evaluateSession({
        sessionId: 'sess-123',
        modelOverride: mockModel,
      }),
    ).rejects.toThrow(/empty transcript/);
  });

  it('rejects evaluating an ACTIVE session', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      ...mockSession,
      status: 'ACTIVE',
    });

    const mockModel = createMockModel([{ text: validReportJson }]);

    await expect(
      evaluateSession({
        sessionId: 'sess-123',
        modelOverride: mockModel,
      }),
    ).rejects.toThrow(/Cannot evaluate active session/);
  });

  // The partial flag decides whether a session's evidence reaches the Readiness
  // Verdict ([[adr-0010]] §1), and the three endings below are indistinguishable
  // by `status` alone — SessionStatus has no ABANDONED member to separate them.
  describe('partial flag', () => {
    function stateWith(completionReason: string) {
      return {
        phase: 'SCORING',
        config: mockSession.config,
        currentQuestion: {
          id: 'seed-sys-cache-inv',
          topicId: 'system-design',
          conceptId: 'cache-invalidation',
          prompt: 'Explain cache invalidation.',
          focalPoints: ['TTL'],
        },
        questionIndex: 0,
        probesCount: 0,
        turnCount: 4,
        askedQuestionIds: ['seed-sys-cache-inv'],
        isCompleted: true,
        completionReason,
        answerCount: 2,
      };
    }

    async function partialFlagFor(session: object) {
      sessionFindUniqueMock.mockResolvedValue(session);
      await evaluateSession({
        sessionId: 'sess-123',
        modelOverride: createMockModel([{ text: validReportJson }]),
      });

      return reportCreateMock.mock.calls.at(-1)?.[0]?.data?.partial;
    }

    it('flags a manual end partial, though its status is COMPLETED', async () => {
      // The case status alone cannot see: the user walked away after two
      // answers, and the end route writes COMPLETED because there is no
      // ABANDONED to write. Scored as full evidence, this reaches the verdict.
      expect(
        await partialFlagFor({
          ...mockSession,
          status: 'COMPLETED',
          state: stateWith('MANUAL_END'),
        }),
      ).toBe(true);
    });

    it('flags a session that died mid-turn partial', async () => {
      expect(await partialFlagFor({ ...mockSession, status: 'FAILED' })).toBe(
        true,
      );
    });

    it('flags an ABANDONED session partial', async () => {
      expect(
        await partialFlagFor({
          ...mockSession,
          status: 'ABANDONED',
          state: stateWith('ABANDONED'),
        }),
      ).toBe(true);
    });

    it('leaves an interview that ran to the cap whole', async () => {
      // The negative that keeps the change honest: a real completion must not
      // be excluded from the verdict as though the user had abandoned it.
      expect(
        await partialFlagFor({
          ...mockSession,
          status: 'COMPLETED',
          state: stateWith('TURN_CAP_REACHED'),
        }),
      ).toBe(false);
    });

    it('leaves a completion carrying no readable state whole', async () => {
      // Rows written before answerCount/state existed parse to null. They must
      // read as the ordinary completions they are, not silently become partial.
      expect(
        await partialFlagFor({
          ...mockSession,
          status: 'COMPLETED',
          state: null,
        }),
      ).toBe(false);
    });
  });

  describe('Question Approval & Half-Weight Scoring (ADR-0001, ADR-0002)', () => {
    it('applies half-weight proficiency deltas when an unapproved question was asked', async () => {
      const sessionWithUnapproved = {
        ...mockSession,
        state: {
          phase: 'SCORING' as const,
          config: mockSession.config,
          currentQuestion: {
            id: 'q-unapproved',
            topicId: 'system-design',
            conceptId: 'cache-invalidation',
            prompt: 'Prompt',
            focalPoints: [],
          },
          questionIndex: 0,
          probesCount: 0,
          turnCount: 2,
          askedQuestionIds: ['q-unapproved'],
          isCompleted: true,
        },
      };

      sessionFindUniqueMock.mockResolvedValueOnce(sessionWithUnapproved);
      questionFindManyMock.mockResolvedValueOnce([
        { id: 'q-unapproved', approved: false },
      ]);

      const singleStrengthReport = JSON.stringify({
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [
          {
            conceptId: 'cache-invalidation',
            note: 'Demonstrated deep mastery',
          },
        ],
        gaps: [],
        modelAnswer: 'Model answer',
        overall: 8,
      });

      const model = createMockModel([{ text: singleStrengthReport }]);

      await evaluateSession({
        sessionId: 'sess-123',
        modelOverride: model,
      });

      // For unassessed concept (base 50), interview strength with k = 0.20:
      // Half weight: 50 + (100 - 50) * 0.10 = 55.0
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            conceptId: 'cache-invalidation',
            score: 55,
          }),
        }),
      );
    });

    it('applies full-weight proficiency deltas when all asked questions were approved', async () => {
      const sessionWithApproved = {
        ...mockSession,
        state: {
          phase: 'SCORING' as const,
          config: mockSession.config,
          currentQuestion: {
            id: 'q-approved',
            topicId: 'system-design',
            conceptId: 'cache-invalidation',
            prompt: 'Prompt',
            focalPoints: [],
          },
          questionIndex: 0,
          probesCount: 0,
          turnCount: 2,
          askedQuestionIds: ['q-approved'],
          isCompleted: true,
        },
      };

      sessionFindUniqueMock.mockResolvedValueOnce(sessionWithApproved);
      questionFindManyMock.mockResolvedValueOnce([
        { id: 'q-approved', approved: true },
      ]);

      const singleStrengthReport = JSON.stringify({
        dimensions: {
          correctness: 8,
          depth: 8,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [
          {
            conceptId: 'cache-invalidation',
            note: 'Demonstrated deep mastery',
          },
        ],
        gaps: [],
        modelAnswer: 'Model answer',
        overall: 8,
      });

      const model = createMockModel([{ text: singleStrengthReport }]);

      await evaluateSession({
        sessionId: 'sess-123',
        modelOverride: model,
      });

      // Full weight: 50 + (100 - 50) * 0.20 = 60.0
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            conceptId: 'cache-invalidation',
            score: 60,
          }),
        }),
      );
    });

    it('evaluates baseline session across active topics and activates neutral concepts', async () => {
      const baselineConceptsSys = [
        {
          id: 'c-sys-1',
          title: 'Cache Invalidation',
          summary: 'TTL and write-through',
        },
      ];
      const baselineConceptsFe = [
        {
          id: 'c-fe-1',
          title: 'Virtual DOM Diffing',
          summary: 'Reconciliation',
        },
        {
          id: 'c-fe-2',
          title: 'Event Loop in Browser',
          summary: 'Microtasks and Macrotasks',
        },
      ];

      getConceptsByTopicMock.mockImplementation(async (topicId: string) => {
        if (topicId === 'system-design') return baselineConceptsSys;
        if (topicId === 'frontend-internals') return baselineConceptsFe;
        return [];
      });

      const baselineSession = {
        ...mockSession,
        baseline: true,
        config: {
          ...mockSession.config,
          baseline: true,
          activeTopics: ['system-design', 'frontend-internals'],
        },
        messages: [
          {
            id: 'm1',
            role: 'ASSISTANT',
            content: 'Explain cache invalidation.',
            conceptId: 'c-sys-1',
          },
          {
            id: 'm2',
            role: 'USER',
            content: 'Write-through with Redis is effective.',
            conceptId: 'c-sys-1',
          },
          {
            id: 'm3',
            role: 'ASSISTANT',
            content: 'How does virtual DOM diffing work?',
            conceptId: 'c-fe-1',
          },
          {
            id: 'm4',
            role: 'USER',
            content: 'It compares fiber nodes and patches the real DOM.',
            conceptId: 'c-fe-1',
          },
        ],
        state: {
          phase: 'SCORING' as const,
          config: {
            ...mockSession.config,
            baseline: true,
            activeTopics: ['system-design', 'frontend-internals'],
          },
          currentQuestion: {
            id: 'q2',
            topicId: 'frontend-internals',
            conceptId: 'c-fe-1',
            prompt: 'How does virtual DOM diffing work?',
            focalPoints: [],
          },
          questionIndex: 1,
          probesCount: 0,
          turnCount: 4,
          askedQuestionIds: ['q1', 'q2'],
          isCompleted: true,
          completionReason: 'TURN_CAP_REACHED',
        },
      };

      sessionFindUniqueMock.mockResolvedValueOnce(baselineSession);
      questionFindManyMock.mockResolvedValueOnce([
        { id: 'q1', conceptId: 'c-sys-1', approved: true },
        { id: 'q2', conceptId: 'c-fe-1', approved: true },
      ]);

      // Report provides strength for c-sys-1, but is neutral on c-fe-1
      const reportJson = JSON.stringify({
        dimensions: {
          correctness: 8,
          depth: 7,
          tradeoffs: 8,
          communication: 8,
        },
        strengths: [
          {
            conceptId: 'c-sys-1',
            note: 'Good understanding of caching.',
          },
        ],
        gaps: [],
        modelAnswer: 'Senior model answer covering both topics.',
        overall: 8,
      });

      const model = createMockModel([{ text: reportJson }]);

      await evaluateSession({
        sessionId: 'sess-123',
        modelOverride: model,
      });

      // Concepts from both active topics were loaded
      expect(getConceptsByTopicMock).toHaveBeenCalledWith('system-design');
      expect(getConceptsByTopicMock).toHaveBeenCalledWith('frontend-internals');

      // c-sys-1 has strength: 50 -> 60
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_conceptId: { userId: 'user-456', conceptId: 'c-sys-1' },
          },
          create: expect.objectContaining({
            conceptId: 'c-sys-1',
            score: 60,
            assessed: true,
          }),
        }),
      );

      // c-fe-1 was asked and neutral: activated at 50.0 with assessed: true
      expect(userConceptProficiencyUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_conceptId: { userId: 'user-456', conceptId: 'c-fe-1' },
          },
          create: expect.objectContaining({
            conceptId: 'c-fe-1',
            score: 50,
            assessed: true,
          }),
        }),
      );

      // c-fe-2 was never asked: must NOT be upserted (remains unassessed)
      expect(userConceptProficiencyUpsertMock).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_conceptId: { userId: 'user-456', conceptId: 'c-fe-2' },
          },
        }),
      );

      // Baseline ProficiencyEvents record baseline: true and neutral evidence for c-fe-1
      expect(proficiencyEventCreateManyMock).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            conceptId: 'c-sys-1',
            sessionId: 'sess-123',
            baseline: true,
            scoreBefore: null,
            scoreAfter: 60,
            delta: 10,
          }),
          expect.objectContaining({
            conceptId: 'c-fe-1',
            sessionId: 'sess-123',
            baseline: true,
            scoreBefore: null,
            scoreAfter: 50,
            delta: 0,
            evidence: {
              kind: 'interview_report',
              items: [{ kind: 'baseline_neutral' }],
            },
          }),
        ]),
      });
    });

    it('marks ProficiencyEvents with practice: true and partial: true when session is practice or partial', async () => {
      sessionFindUniqueMock.mockResolvedValueOnce({
        ...mockSession,
        status: 'ABANDONED',
        practice: true,
      });

      const model = createMockModel([{ text: validReportJson }]);
      await evaluateSession({ sessionId: 'sess-123', modelOverride: model });

      expect(proficiencyEventCreateManyMock).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            sessionId: 'sess-123',
            practice: true,
            partial: true,
            baseline: false,
          }),
        ]),
      });
    });

    it('throws SessionConfigError when baseline session lacks activeTopics', async () => {
      const invalidBaselineSession = {
        ...mockSession,
        baseline: true,
        config: {
          ...mockSession.config,
          baseline: false,
          activeTopics: undefined,
        },
      };

      sessionFindUniqueMock.mockResolvedValueOnce(invalidBaselineSession);

      await expect(
        evaluateSession({
          sessionId: 'sess-123',
          modelOverride: createMockModel([{ text: validReportJson }]),
        }),
      ).rejects.toThrow(SessionConfigError);
    });
  });
});
