import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateMock = vi.fn();
const sessionCreateMock = vi.fn();
const sessionUpdateMock = vi.fn();
const sessionFindUniqueMock = vi.fn();
const messageCreateMock = vi.fn();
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
    $transaction: transactionMock,
  },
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

const { createInterviewSession, recordCandidateAnswer, getSessionWithConfig } =
  await import('./service');
const { SessionConfigError } = await import('@/lib/session/config');
const { ModelResponseError } = await import('@/lib/model/types');

beforeEach(() => {
  vi.clearAllMocks();

  sessionCreateMock.mockImplementation(async ({ data }) => ({
    id: 'session-123',
    ...data,
    createdAt: new Date(),
    updatedAt: new Date(),
  }));

  sessionUpdateMock.mockImplementation(async ({ data }) => ({
    id: 'session-123',
    userId: 'user-456',
    type: 'INTERVIEW',
    status: data.status ?? 'ACTIVE',
    tokensIn: data.tokensIn?.increment ?? 50,
    tokensOut: data.tokensOut?.increment ?? 30,
    costUsd: data.costUsd?.increment ?? 0.000025,
    practice: false,
    config: {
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
        config: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
          difficulty: 3,
          practice: false,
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

    // 5. Message write and token accumulation share one transaction, so spend
    //    is never persisted apart from the message that incurred it.
    expect(transactionMock).toHaveBeenCalledTimes(1);
    expect(transactionMock.mock.calls[0][0]).toHaveLength(2);

    expect(result.question.topicId).toBe('system-design');
    expect(result.message.content).toContain('cache invalidation');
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
