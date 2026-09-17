import { beforeEach, describe, expect, it, vi } from 'vitest';

const createInterviewSessionMock = vi.fn();
const getSessionWithConfigMock = vi.fn();
const recordCandidateAnswerMock = vi.fn();
const advanceInterviewSessionMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi
    .fn()
    .mockResolvedValue({ id: 'user-1', email: 'owner@loop.local' }),
}));

class StateMachineError extends Error {
  readonly code: 'INVALID_TRANSITION' | 'LIMIT_EXCEEDED';

  constructor(
    message: string,
    options?: { code?: 'INVALID_TRANSITION' | 'LIMIT_EXCEEDED' },
  ) {
    super(message);
    this.name = 'StateMachineError';
    this.code = options?.code ?? 'INVALID_TRANSITION';
  }
}

const endInterviewSessionMock = vi.fn();

// ! toRoomView is the real implementation, not a stub. It is the allow-list
// ! deciding what may reach the browser, so the forbidden-readout tests below
// ! would assert nothing against a fake. Imported from its own module, which
// ! this factory does not mock.
const { toRoomView, toTurnView } = await vi.importActual<
  typeof import('@/lib/interview/session-view')
>('@/lib/interview/session-view');

vi.mock('@/lib/interview', () => ({
  createInterviewSession: createInterviewSessionMock,
  advanceInterviewSession: advanceInterviewSessionMock,
  endInterviewSession: endInterviewSessionMock,
  getSessionWithConfig: getSessionWithConfigMock,
  recordCandidateAnswer: recordCandidateAnswerMock,
  toRoomView,
  toTurnView,
  StateMachineError,
}));

// ! Named rather than inline so the tests can assert on them: both endings must
// ! queue the evidence, and the end route must not be able to drop it silently.
const enqueueReportJobMock = vi.fn();
const processReportJobMock = vi.fn();

vi.mock('@/lib/evaluator', () => ({
  enqueueReportJob: enqueueReportJobMock,
  processReportJob: processReportJobMock,
}));

const { POST: createSessionPost } = await import('./route');
const { GET: getSession } = await import('./[id]/route');
const { POST: postMessage } = await import('./[id]/messages/route');
const { POST: endSession } = await import('./[id]/end/route');
const { ModelResponseError, ModelUnavailableError } =
  await import('@/lib/model/types');
const { SessionConfigError } = await import('@/lib/session/config');
const { SessionError } = await import('@/lib/session/errors');

beforeEach(() => {
  vi.clearAllMocks();
  enqueueReportJobMock.mockResolvedValue({ id: 'job-1', status: 'PENDING' });
  processReportJobMock.mockResolvedValue({ id: 'job-1', status: 'COMPLETED' });
});

describe('POST /api/sessions/[id]/end', () => {
  function endRequest(id = 'session-1') {
    return [
      new Request(`http://localhost/api/sessions/${id}/end`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id }) },
    ] as const;
  }

  it('ends an active session and reports completion', async () => {
    endInterviewSessionMock.mockResolvedValueOnce({
      session: {
        id: 'session-1',
        status: 'COMPLETED',
        endedAt: new Date('2026-09-13T08:00:00Z'),
      },
      state: { phase: 'SCORING', completionReason: 'MANUAL_END' },
      answerCount: 4,
    });

    const [req, ctx] = endRequest();
    const res = await endSession(req, ctx);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('COMPLETED');
    expect(body.isCompleted).toBe(true);
  });

  it('never reveals the completion reason, which would expose the turn cap', async () => {
    endInterviewSessionMock.mockResolvedValueOnce({
      session: { id: 'session-1', status: 'COMPLETED', endedAt: new Date() },
      state: { phase: 'SCORING', completionReason: 'MANUAL_END' },
      answerCount: 4,
    });

    const [req, ctx] = endRequest();
    const body = await (await endSession(req, ctx)).json();

    const serialised = JSON.stringify(body);
    expect(serialised).not.toContain('completionReason');
    expect(serialised).not.toContain('MANUAL_END');
    expect(serialised).not.toContain('turnCap');
    expect(serialised).not.toContain('answerCount');
  });

  it('returns 409 when the session is already over', async () => {
    endInterviewSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_ACTIVE', 'Cannot end a COMPLETED session'),
    );

    const [req, ctx] = endRequest();
    expect((await endSession(req, ctx)).status).toBe(409);
  });

  it('returns 403 for another user’s session and 404 when missing', async () => {
    endInterviewSessionMock.mockRejectedValueOnce(
      new SessionError('FORBIDDEN', 'Unauthorized access to session'),
    );
    const [req1, ctx1] = endRequest();
    expect((await endSession(req1, ctx1)).status).toBe(403);

    endInterviewSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_FOUND', 'Session not found'),
    );
    const [req2, ctx2] = endRequest('missing');
    expect((await endSession(req2, ctx2)).status).toBe(404);
  });

  it('reports the ended session back to the room it asked about', async () => {
    endInterviewSessionMock.mockResolvedValueOnce({
      session: {
        id: 'session-7',
        status: 'COMPLETED',
        endedAt: new Date('2026-09-13T08:30:00Z'),
      },
      state: { phase: 'SCORING', completionReason: 'MANUAL_END' },
      answerCount: 2,
    });

    const [req, ctx] = endRequest('session-7');
    const body = await (await endSession(req, ctx)).json();

    expect(body.sessionId).toBe('session-7');
    expect(body.endedAt).toBe('2026-09-13T08:30:00.000Z');
    expect(endInterviewSessionMock).toHaveBeenCalledWith({
      sessionId: 'session-7',
      userId: 'user-1',
    });
  });

  it('returns 500 with the code when the stored config is stale', async () => {
    endInterviewSessionMock.mockRejectedValueOnce(
      new SessionConfigError('Session config shape is invalid or stale', {
        code: 'STALE_CONFIG',
      }),
    );

    const [req, ctx] = endRequest();
    const res = await endSession(req, ctx);

    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe('STALE_CONFIG');
  });

  it('masks an unhandled fault as a generic 500', async () => {
    endInterviewSessionMock.mockRejectedValueOnce(
      new Error('connection terminated at pg://user:secret_db_pw@internal'),
    );

    const [req, ctx] = endRequest();
    const res = await endSession(req, ctx);

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Failed to end session');
    expect(JSON.stringify(body)).not.toContain('secret_db_pw');
  });

  // The room promises "your report is being prepared" on every ending. Without a
  // job row nothing can ever keep that promise: the sweep scans ReportJob rows
  // only, so no later pass reconstructs one from the Session.
  describe('queueing the report', () => {
    it('enqueues the report job for the ended session', async () => {
      endInterviewSessionMock.mockResolvedValueOnce({
        session: { id: 'session-1', status: 'COMPLETED', endedAt: new Date() },
        state: { phase: 'SCORING', completionReason: 'MANUAL_END' },
        answerCount: 4,
      });

      const [req, ctx] = endRequest();
      expect((await endSession(req, ctx)).status).toBe(200);

      expect(enqueueReportJobMock).toHaveBeenCalledWith('session-1', 'user-1');
    });

    it('does not process the job inline, leaving it to the sweep', async () => {
      // Ending is a single UPDATE. Running an evaluator pass here would trade a
      // fast end for a request that can hang for minutes.
      endInterviewSessionMock.mockResolvedValueOnce({
        session: { id: 'session-1', status: 'COMPLETED', endedAt: new Date() },
        state: { phase: 'SCORING', completionReason: 'MANUAL_END' },
        answerCount: 4,
      });

      const [req, ctx] = endRequest();
      await endSession(req, ctx);

      expect(processReportJobMock).not.toHaveBeenCalled();
    });

    it('still reports the end as done when queueing fails', async () => {
      // The session is already COMPLETED. A 500 here would tell the room the
      // interview "is still running" — false, and un-retryable, since the next
      // attempt 409s. A missing row the sweep can never find is the lesser harm.
      endInterviewSessionMock.mockResolvedValueOnce({
        session: { id: 'session-1', status: 'COMPLETED', endedAt: new Date() },
        state: { phase: 'SCORING', completionReason: 'MANUAL_END' },
        answerCount: 4,
      });
      enqueueReportJobMock.mockRejectedValueOnce(new Error('unique violation'));

      const [req, ctx] = endRequest();
      const res = await endSession(req, ctx);

      expect(res.status).toBe(200);
      expect((await res.json()).isCompleted).toBe(true);
    });

    it('queues nothing when the session could not be ended', async () => {
      endInterviewSessionMock.mockRejectedValueOnce(
        new SessionError('NOT_ACTIVE', 'Cannot end a COMPLETED session'),
      );

      const [req, ctx] = endRequest();
      expect((await endSession(req, ctx)).status).toBe(409);

      expect(enqueueReportJobMock).not.toHaveBeenCalled();
    });
  });
});

describe('GET /api/sessions/[id] — forbidden readouts', () => {
  it('omits every counter the room must not be able to infer', async () => {
    getSessionWithConfigMock.mockResolvedValueOnce({
      id: 'session-1',
      status: 'ACTIVE',
      practice: false,
      startedAt: new Date('2026-09-13T07:00:00Z'),
      endedAt: null,
      config: {
        topic: 'system-design',
        style: 'startup',
        length: 'quick',
        difficulty: 3,
        practice: false,
        probeBudget: 1,
        turnCap: 8,
      },
      state: {
        phase: 'PROBING',
        turnCount: 5,
        probesCount: 1,
        questionIndex: 2,
      },
      messages: [
        {
          id: 'm1',
          role: 'ASSISTANT',
          content: 'Design cache invalidation.',
          conceptId: 'cache-invalidation',
          createdAt: new Date(),
        },
        {
          id: 'm2',
          role: 'USER',
          content: 'Write-through.',
          conceptId: 'cache-invalidation',
          createdAt: new Date(),
        },
      ],
    });

    const res = await getSession(
      new Request('http://localhost/api/sessions/session-1'),
      { params: Promise.resolve({ id: 'session-1' }) },
    );
    const body = await res.json();
    const serialised = JSON.stringify(body);

    // ADR-0005: these must not be visible OR inferable, and a JSON payload is
    // readable in devtools.
    for (const forbidden of [
      'turnCap',
      'probeBudget',
      'turnCount',
      'probesCount',
      'questionIndex',
      'difficulty',
    ]) {
      expect(serialised).not.toContain(forbidden);
    }

    // What the user chose still comes back, plus what the room renders.
    expect(body.context.topic).toBe('system-design');
    expect(body.context.length).toBe('quick');
    expect(body.prompt.content).toBe('Design cache invalidation.');
    expect(body.transcript).toHaveLength(2);
  });
});

describe('POST /api/sessions', () => {
  it('returns 400 on malformed JSON body', async () => {
    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: 'invalid-json{',
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Invalid JSON');
  });

  it('returns 400 when user attempts to supply difficulty (ADR-0009)', async () => {
    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        difficulty: 1, // Forbidden user override
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Invalid session configuration');
  });

  it('returns 400 when user attempts to supply systemDifficulty', async () => {
    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        systemDifficulty: 5,
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Invalid session configuration');
    expect(createInterviewSessionMock).not.toHaveBeenCalled();
  });

  it('creates session and returns opening question with conceptId and token counts', async () => {
    createInterviewSessionMock.mockResolvedValueOnce({
      session: {
        id: 'session-42',
        userId: 'user-1',
        type: 'INTERVIEW',
        status: 'ACTIVE',
        tokensIn: 64,
        tokensOut: 28,
        costUsd: 0.0000264,
        practice: false,
        config: {
          topic: 'system-design',
          style: 'startup',
          length: 'standard',
          difficulty: 3,
          practice: false,
        },
      },
      question: {
        id: 'seed-sys-cache-inv',
        topicId: 'system-design',
        conceptId: 'cache-invalidation',
        prompt: 'Architect cache invalidation across distributed caches.',
        focalPoints: ['Write-through vs write-around'],
      },
      message: {
        id: 'msg-1',
        role: 'ASSISTANT',
        content: 'Walk me through how you would architect cache invalidation.',
        conceptId: 'cache-invalidation',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        tokensIn: 64,
        tokensOut: 28,
      },
    });

    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.sessionId).toBe('session-42');
    expect(body.question.conceptId).toBe('cache-invalidation');
    expect(body.tokensIn).toBe(64);
    expect(body.tokensOut).toBe(28);
    expect(body.config.difficulty).toBe(3);
  });

  it('returns 400 for a topic with no seed question rather than a masked 500', async () => {
    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'quantum-computing',
        style: 'startup',
        length: 'standard',
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(400);
    expect(createInterviewSessionMock).not.toHaveBeenCalled();
  });

  it('surfaces ModelResponseError with 502 without exposing stack traces', async () => {
    createInterviewSessionMock.mockRejectedValueOnce(
      new ModelResponseError(
        'gemini/gemini-3.8-flash returned no text (SAFETY)',
        {
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          blockReason: 'SAFETY',
        },
      ),
    );

    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toContain('SAFETY');
    expect(body.provider).toBe('gemini');
    expect(body.blockReason).toBe('SAFETY');
  });

  it('returns 429 with Retry-After when the provider quota is exhausted', async () => {
    createInterviewSessionMock.mockRejectedValueOnce(
      new ModelUnavailableError('gemini/gemini-3.8-flash quota exhausted', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        status: 429,
        quotaExhausted: true,
        retryAfterSeconds: 42,
      }),
    );

    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    const body = await res.json();
    expect(body.retryAfterSeconds).toBe(42);
  });

  it('returns 503 when the provider is overloaded rather than out of quota', async () => {
    createInterviewSessionMock.mockRejectedValueOnce(
      new ModelUnavailableError(
        'gemini/gemini-3.8-flash is unavailable (HTTP 503)',
        {
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          status: 503,
        },
      ),
    );

    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBeNull();
  });

  it('masks unhandled errors with generic 500', async () => {
    createInterviewSessionMock.mockRejectedValueOnce(
      new Error('database connection pool exhausted: secret_db_pw'),
    );

    const req = new Request('http://localhost/api/sessions', {
      method: 'POST',
      body: JSON.stringify({
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
      }),
      headers: { 'content-type': 'application/json' },
    });

    const res = await createSessionPost(req);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Failed to create interview session');
    expect(JSON.stringify(body)).not.toContain('secret_db_pw');
  });
});

describe('GET /api/sessions/[id]', () => {
  it('returns 200 with session details', async () => {
    getSessionWithConfigMock.mockResolvedValueOnce({
      id: 'session-42',
      status: 'ACTIVE',
      config: {
        topic: 'system-design',
        style: 'startup',
        length: 'standard',
        difficulty: 3,
        practice: false,
      },
      messages: [],
    });

    const res = await getSession(
      new Request('http://localhost/api/sessions/session-42'),
      {
        params: Promise.resolve({ id: 'session-42' }),
      },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sessionId).toBe('session-42');
    expect(body.status).toBe('ACTIVE');
    expect(body.context.topic).toBe('system-design');
  });

  it('maps a typed NOT_FOUND to 404 rather than matching message prose', async () => {
    getSessionWithConfigMock.mockRejectedValueOnce(
      new SessionError('NOT_FOUND', "Session 'nope' not found"),
    );

    const res = await getSession(
      new Request('http://localhost/api/sessions/nope'),
      { params: Promise.resolve({ id: 'nope' }) },
    );

    expect(res.status).toBe(404);
  });

  it('maps a typed FORBIDDEN to 403', async () => {
    getSessionWithConfigMock.mockRejectedValueOnce(
      new SessionError('FORBIDDEN', 'Unauthorized access to session'),
    );

    const res = await getSession(
      new Request('http://localhost/api/sessions/session-42'),
      { params: Promise.resolve({ id: 'session-42' }) },
    );

    expect(res.status).toBe(403);
  });

  it('does not turn an unrelated error mentioning "not found" into a 404', async () => {
    getSessionWithConfigMock.mockRejectedValueOnce(
      new Error('relation "Concept" not found'),
    );

    const res = await getSession(
      new Request('http://localhost/api/sessions/session-42'),
      { params: Promise.resolve({ id: 'session-42' }) },
    );

    expect(res.status).toBe(500);
  });

  it('returns 500 if session config in DB is stale or invalid', async () => {
    getSessionWithConfigMock.mockRejectedValueOnce(
      new SessionConfigError('Session config shape is invalid or stale', {
        code: 'STALE_CONFIG',
      }),
    );

    const res = await getSession(
      new Request('http://localhost/api/sessions/session-42'),
      {
        params: Promise.resolve({ id: 'session-42' }),
      },
    );

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.code).toBe('STALE_CONFIG');
  });
});

describe('POST /api/sessions/[id]/messages', () => {
  it('returns 400 on empty content', async () => {
    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: '   ' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(400);
  });

  it('maps a typed NOT_ACTIVE to 409 without echoing raw exception text', async () => {
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new SessionError(
        'NOT_ACTIVE',
        'Cannot record answer on FAILED session at pg://internal',
      ),
    );

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain('pg://internal');
  });

  it('advances interview turn, returns candidate message and interviewer probe with 201', async () => {
    advanceInterviewSessionMock.mockResolvedValueOnce({
      session: {
        id: 'session-42',
        tokensIn: 130,
        tokensOut: 50,
        costUsd: 0.000045,
      },
      userMessage: {
        id: 'msg-user-1',
        role: 'USER',
        content: 'I would use write-through cache.',
        createdAt: new Date(),
      },
      interviewerMessage: {
        id: 'msg-probe-1',
        role: 'ASSISTANT',
        content: 'How do you handle multi-region stampedes?',
        conceptId: 'cache-invalidation',
        tokensIn: 80,
        tokensOut: 20,
        createdAt: new Date(),
      },
      state: {
        phase: 'PROBING',
        turnCount: 3,
        probesCount: 1,
      },
      isCompleted: false,
    });

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'I would use write-through cache.' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.prompt).toEqual({
      content: 'How do you handle multi-region stampedes?',
      isFollowUp: true,
    });
    expect(body.isCompleted).toBe(false);

    // The turn response used to ship the phase verbatim — the value isFollowUp
    // exists to reduce to a boolean — plus the running spend ([[adr-0005]]).
    const serialised = JSON.stringify(body);
    for (const forbidden of [
      'phase',
      'PROBING',
      'turnCount',
      'probesCount',
      'tokensIn',
      'tokensOut',
      'costUsd',
      'conceptId',
    ]) {
      expect(serialised).not.toContain(forbidden);
    }
  });

  it('maps StateMachineError to 400 without echoing raw exception text', async () => {
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new StateMachineError(
        'Probe budget of 1 exceeded for question seed-sys-cache-inv at pg://internal',
        { code: 'LIMIT_EXCEEDED' },
      ),
    );

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'Candidate answer' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Turn or probe limit exceeded for this question');
    expect(JSON.stringify(body)).not.toContain('pg://internal');
  });

  it('returns completion state when interview completes', async () => {
    advanceInterviewSessionMock.mockResolvedValueOnce({
      session: {
        id: 'session-42',
        tokensIn: 200,
        tokensOut: 80,
        costUsd: 0.00007,
      },
      userMessage: {
        id: 'msg-user-final',
        role: 'USER',
        content: 'Final answer.',
        createdAt: new Date(),
      },
      interviewerMessage: null,
      state: {
        phase: 'SCORING',
        turnCount: 8,
      },
      isCompleted: true,
    });

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'Final answer.' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.isCompleted).toBe(true);
    expect(body.prompt).toBeNull();

    // All endings look identical: SCORING would name why the interview
    // stopped, which retroactively reveals the turn cap (Pass 2 §7g).
    expect(JSON.stringify(body)).not.toContain('SCORING');
  });

  // The turn's writes commit inside advanceInterviewSession. Failing the request
  // after that discards a turn the database accepted, and the room's retryable
  // banner then invites the user to resubmit an answer that is already persisted.
  it('still returns the completed turn when queueing the report fails', async () => {
    advanceInterviewSessionMock.mockResolvedValueOnce({
      session: { id: 'session-42', tokensIn: 200, tokensOut: 80, costUsd: 0.0 },
      userMessage: {
        id: 'msg-user-final',
        role: 'USER',
        content: 'Final answer.',
        createdAt: new Date(),
      },
      interviewerMessage: null,
      state: { phase: 'SCORING', turnCount: 8 },
      isCompleted: true,
    });
    enqueueReportJobMock.mockRejectedValueOnce(new Error('unique violation'));

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'Final answer.' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.isCompleted).toBe(true);
    // Still the projection, not the raw result, on the failure path too.
    expect(JSON.stringify(body)).not.toContain('SCORING');
    expect(JSON.stringify(body)).not.toContain('turnCount');
  });

  it('queues nothing while the interview is still running', async () => {
    advanceInterviewSessionMock.mockResolvedValueOnce({
      session: { id: 'session-42', tokensIn: 200, tokensOut: 80, costUsd: 0.0 },
      userMessage: {
        id: 'msg-user-1',
        role: 'USER',
        content: 'An answer.',
        createdAt: new Date(),
      },
      interviewerMessage: {
        id: 'msg-int-1',
        role: 'ASSISTANT',
        content: 'And how would you invalidate it?',
        conceptId: 'cache-invalidation',
        tokensIn: 10,
        tokensOut: 20,
        createdAt: new Date(),
      },
      state: { phase: 'PROBING', turnCount: 3 },
      isCompleted: false,
    });

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    await postMessage(req, { params: Promise.resolve({ id: 'session-42' }) });

    expect(enqueueReportJobMock).not.toHaveBeenCalled();
    expect(processReportJobMock).not.toHaveBeenCalled();
  });

  it('surfaces 502 on ModelResponseError during turn advancement', async () => {
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new ModelResponseError('Unusable model response', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
      }),
    );

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'Candidate answer' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(502);
  });

  it('returns 400 on malformed JSON without reaching the service', async () => {
    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: 'invalid-json{',
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Invalid JSON');
    expect(advanceInterviewSessionMock).not.toHaveBeenCalled();
  });

  it('maps a service-raised EMPTY_CONTENT to 400', async () => {
    // Distinct from the schema rejecting blank content above: the service
    // re-trims and can raise this on its own, and the route maps it separately.
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new SessionError('EMPTY_CONTENT', 'Answer content cannot be empty'),
    );

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    const res = await postMessage(req, {
      params: Promise.resolve({ id: 'session-42' }),
    });

    expect(res.status).toBe(400);
  });

  it('maps NOT_FOUND to 404 and FORBIDDEN to 403', async () => {
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new SessionError('NOT_FOUND', "Session 'nope' not found"),
    );
    const missing = await postMessage(
      new Request('http://localhost/api/sessions/nope/messages', {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      }),
      { params: Promise.resolve({ id: 'nope' }) },
    );
    expect(missing.status).toBe(404);

    advanceInterviewSessionMock.mockRejectedValueOnce(
      new SessionError('FORBIDDEN', 'Unauthorized access to session'),
    );
    const forbidden = await postMessage(
      new Request('http://localhost/api/sessions/session-42/messages', {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      }),
      { params: Promise.resolve({ id: 'session-42' }) },
    );
    expect(forbidden.status).toBe(403);
  });

  it('returns 429 with Retry-After when the quota is exhausted', async () => {
    // The room splits these two by retryability: 429 locks the composer, 503
    // offers Retry. Collapsing them here would strand the user on a Retry that
    // can only fail, or hide a recoverable one behind a dead button.
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new ModelUnavailableError('quota exhausted', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        status: 429,
        quotaExhausted: true,
        retryAfterSeconds: 30,
      }),
    );

    const res = await postMessage(
      new Request('http://localhost/api/sessions/session-42/messages', {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      }),
      { params: Promise.resolve({ id: 'session-42' }) },
    );

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect((await res.json()).retryAfterSeconds).toBe(30);
  });

  it('returns 503 when the provider is overloaded rather than out of quota', async () => {
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new ModelUnavailableError('provider unavailable', {
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        status: 503,
      }),
    );

    const res = await postMessage(
      new Request('http://localhost/api/sessions/session-42/messages', {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      }),
      { params: Promise.resolve({ id: 'session-42' }) },
    );

    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBeNull();
  });

  it('masks an unhandled fault as a generic 500', async () => {
    advanceInterviewSessionMock.mockRejectedValueOnce(
      new Error('connection terminated at pg://user:secret_db_pw@internal'),
    );

    const res = await postMessage(
      new Request('http://localhost/api/sessions/session-42/messages', {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      }),
      { params: Promise.resolve({ id: 'session-42' }) },
    );

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Failed to record answer');
    expect(JSON.stringify(body)).not.toContain('secret_db_pw');
  });

  it('forwards the request signal so a closed tab aborts the model call', async () => {
    advanceInterviewSessionMock.mockResolvedValueOnce({
      session: { id: 'session-42' },
      userMessage: {
        id: 'u1',
        role: 'USER',
        content: 'a',
        createdAt: new Date(),
      },
      interviewerMessage: null,
      state: { phase: 'SCORING' },
      isCompleted: true,
    });

    const req = new Request(
      'http://localhost/api/sessions/session-42/messages',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'An answer.' }),
        headers: { 'content-type': 'application/json' },
      },
    );

    await postMessage(req, { params: Promise.resolve({ id: 'session-42' }) });

    expect(advanceInterviewSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-42',
        userId: 'user-1',
        content: 'An answer.',
        signal: req.signal,
      }),
    );
  });
});
