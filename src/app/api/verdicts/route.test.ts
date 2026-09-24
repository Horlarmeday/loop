import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCurrentUserMock = vi.fn();
const getTopicVerdictMock = vi.fn();
const getUserVerdictsMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => getCurrentUserMock(),
}));

vi.mock('@/lib/verdict', () => ({
  getTopicVerdict: (...args: unknown[]) => getTopicVerdictMock(...args),
  getUserVerdicts: (...args: unknown[]) => getUserVerdictsMock(...args),
}));

const { GET } = await import('./route');

describe('GET /api/verdicts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUserMock.mockResolvedValue({ id: 'user-1' });
  });

  it('returns all user verdicts when no topic is specified', async () => {
    const mockVerdicts = [
      {
        topicId: 'system-design',
        status: 'PASS',
        namedBar: { title: 'Senior system design loop at a big tech company' },
      },
    ];
    getUserVerdictsMock.mockResolvedValue(mockVerdicts);

    const request = new Request('http://localhost/api/verdicts');
    const response = await GET(request);

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ verdicts: mockVerdicts });
    expect(getUserVerdictsMock).toHaveBeenCalledWith('user-1');
  });

  it('returns single topic verdict when valid topic query param is passed', async () => {
    const mockVerdict = {
      topicId: 'system-design',
      status: 'PASS',
      namedBar: { title: 'Senior system design loop at a big tech company' },
    };
    getTopicVerdictMock.mockResolvedValue(mockVerdict);

    const request = new Request(
      'http://localhost/api/verdicts?topic=system-design',
    );
    const response = await GET(request);

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ verdict: mockVerdict });
    expect(getTopicVerdictMock).toHaveBeenCalledWith('user-1', 'system-design');
  });

  it('returns 400 when invalid topic param is provided', async () => {
    const request = new Request(
      'http://localhost/api/verdicts?topic=nonexistent',
    );
    const response = await GET(request);

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toContain('Invalid topic id');
  });

  it('returns 401 when unauthenticated', async () => {
    getCurrentUserMock.mockResolvedValue(null);

    const request = new Request('http://localhost/api/verdicts');
    const response = await GET(request);

    expect(response.status).toBe(401);
  });

  it('returns 500 on unexpected service errors without leaking details', async () => {
    getUserVerdictsMock.mockRejectedValue(
      new Error('Internal database failure'),
    );

    const request = new Request('http://localhost/api/verdicts');
    const response = await GET(request);

    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json).toEqual({ error: 'Failed to retrieve readiness verdicts' });
  });
});
