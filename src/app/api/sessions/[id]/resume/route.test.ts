import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionError } from '@/lib/session';

const resumeInterviewSessionMock = vi.fn();
const getCurrentUserMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: getCurrentUserMock,
}));

vi.mock('@/lib/interview', () => ({
  resumeInterviewSession: resumeInterviewSessionMock,
}));

const { POST } = await import('./route');

describe('POST /api/sessions/[id]/resume (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUserMock.mockResolvedValue({ id: 'user-1' });
  });

  it('resumes an abandoned and resumable session successfully', async () => {
    resumeInterviewSessionMock.mockResolvedValue({
      session: {
        id: 'sess-1',
        userId: 'user-1',
        type: 'INTERVIEW',
        status: 'ACTIVE',
        mode: 'VOICE',
        resumable: false,
        config: { topic: 'system-design', style: 'standard', length: 'quick' },
        state: {
          phase: 'ASKING',
          isCompleted: false,
          currentQuestion: {
            id: 'q-1',
            conceptId: 'c-1',
            prompt: 'Design a cache',
          },
        },
      },
      messages: [
        {
          id: 'm-1',
          role: 'ASSISTANT',
          content: 'Welcome',
          conceptId: 'c-1',
          createdAt: new Date(),
        },
      ],
    });

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isResumed).toBe(true);
    expect(body.status).toBe('ACTIVE');
    expect(body.sessionId).toBe('sess-1');
    expect(body.currentQuestion).toEqual({
      id: 'q-1',
      conceptId: 'c-1',
      prompt: 'Design a cache',
    });
    expect(body.messages[0].role).toBe('INTERVIEWER');
    expect(resumeInterviewSessionMock).toHaveBeenCalledWith({
      sessionId: 'sess-1',
      userId: 'user-1',
    });
  });

  it('returns 404 when session does not exist', async () => {
    resumeInterviewSessionMock.mockRejectedValue(
      new SessionError('NOT_FOUND', "Session 'sess-missing' not found"),
    );

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-missing' }),
    });

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('Session not found');
  });

  it('returns 403 when session belongs to another user', async () => {
    resumeInterviewSessionMock.mockRejectedValue(
      new SessionError('FORBIDDEN', 'Unauthorized access to session'),
    );

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-other' }),
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Forbidden');
  });

  it('returns 409 when session is not resumable', async () => {
    resumeInterviewSessionMock.mockRejectedValue(
      new SessionError(
        'NOT_RESUMABLE',
        "Session 'sess-non-resumable' cannot be resumed (status: COMPLETED, resumable: false)",
      ),
    );

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-non-resumable' }),
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('Session cannot be resumed');
  });
});
