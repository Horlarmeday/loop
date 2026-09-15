import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUserActiveTopics = vi.fn();
const setUserActiveTopics = vi.fn();

class MockActiveTopicsError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'ActiveTopicsError';
    this.code = code;
  }
}

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
}));

vi.mock('@/lib/curriculum', () => ({
  ActiveTopicsError: MockActiveTopicsError,
  getUserActiveTopics,
  setUserActiveTopics,
}));

const { GET, PUT } = await import('./route');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('/api/user/topics', () => {
  describe('GET', () => {
    it('returns the user active topics', async () => {
      getUserActiveTopics.mockResolvedValueOnce(['system-design', 'postgres']);

      const response = await GET();
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data).toEqual({ activeTopics: ['system-design', 'postgres'] });
      expect(getUserActiveTopics).toHaveBeenCalledWith('user-1');
    });

    it('handles service errors gracefully', async () => {
      getUserActiveTopics.mockRejectedValueOnce(new Error('DB failure'));

      const response = await GET();
      expect(response.status).toBe(500);
      const data = await response.json();
      expect(data).toEqual({ error: 'Failed to retrieve active topics' });
    });
  });

  describe('PUT', () => {
    it('updates active topics successfully', async () => {
      setUserActiveTopics.mockResolvedValueOnce(['system-design', 'postgres']);

      const request = new Request('http://localhost/api/user/topics', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeTopics: ['system-design', 'postgres'] }),
      });

      const response = await PUT(request);
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data).toEqual({ activeTopics: ['system-design', 'postgres'] });
      expect(setUserActiveTopics).toHaveBeenCalledWith('user-1', [
        'system-design',
        'postgres',
      ]);
    });

    it('rejects malformed JSON with 400', async () => {
      const request = new Request('http://localhost/api/user/topics', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json',
      });

      const response = await PUT(request);
      expect(response.status).toBe(400);
      const data = await response.json();
      expect(data.error).toBe('Invalid JSON request body');
    });

    it('rejects invalid body schema with 400', async () => {
      const request = new Request('http://localhost/api/user/topics', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wrongKey: [] }),
      });

      const response = await PUT(request);
      expect(response.status).toBe(400);
      const data = await response.json();
      expect(data.error).toBe('Invalid request body');
    });

    it('returns 400 when service throws ActiveTopicsError', async () => {
      setUserActiveTopics.mockRejectedValueOnce(
        new MockActiveTopicsError('Invalid topic IDs', 'INVALID_TOPICS'),
      );

      const request = new Request('http://localhost/api/user/topics', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeTopics: ['unknown-topic'] }),
      });

      const response = await PUT(request);
      expect(response.status).toBe(400);
      const data = await response.json();
      expect(data.error).toContain('Invalid topic IDs');
    });
  });
});
