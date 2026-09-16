import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionError } from '@/lib/session';

const recordTransportLossMock = vi.fn();
const getCurrentUserMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: getCurrentUserMock,
}));

vi.mock('@/lib/interview', () => ({
  recordTransportLoss: recordTransportLossMock,
}));

const { POST } = await import('./route');

describe('POST /api/sessions/[id]/voice/disconnect (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUserMock.mockResolvedValue({ id: 'user-1' });
  });

  it('records transport loss successfully for an active voice session', async () => {
    const lostAt = new Date();
    recordTransportLossMock.mockResolvedValue({
      sessionId: 'sess-1',
      transportLostAt: lostAt,
    });

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-1' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.sessionId).toBe('sess-1');
    expect(recordTransportLossMock).toHaveBeenCalledWith({
      sessionId: 'sess-1',
      userId: 'user-1',
    });
  });

  it('returns 404 when session is not found', async () => {
    recordTransportLossMock.mockRejectedValue(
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
    recordTransportLossMock.mockRejectedValue(
      new SessionError('FORBIDDEN', 'Unauthorized access to session'),
    );

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-other' }),
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Forbidden');
  });

  it('returns 400 when session mode is not VOICE', async () => {
    recordTransportLossMock.mockRejectedValue(
      new SessionError('INVALID_MODE', 'Cannot record transport loss for TEXT session'),
    );

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-text' }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Session is not a voice session');
  });

  it('returns 409 when session is not ACTIVE', async () => {
    recordTransportLossMock.mockRejectedValue(
      new SessionError('NOT_ACTIVE', 'Cannot record transport loss on COMPLETED session'),
    );

    const res = await POST(new Request('http://localhost', { method: 'POST' }), {
      params: Promise.resolve({ id: 'sess-done' }),
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('Session is not active');
  });
});
