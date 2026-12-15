import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCurrentUserMock = vi.fn();
const getConceptMock = vi.fn();
const getConceptProficiencyHistoryMock = vi.fn();
const getTopicProficiencyHistoryMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: getCurrentUserMock,
}));

vi.mock('@/lib/curriculum', () => ({
  getConcept: getConceptMock,
}));

vi.mock('@/lib/proficiency', () => ({
  PROFICIENCY_EVENT_SOURCES: [
    'INTERVIEW_REPORT',
    'TUTOR_QUIZ',
    'TUTOR_ARTICULATION',
  ],
  getConceptProficiencyHistory: getConceptProficiencyHistoryMock,
  getTopicProficiencyHistory: getTopicProficiencyHistoryMock,
}));

const { GET } = await import('./route');

describe('GET /api/proficiency/history (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUserMock.mockResolvedValue({ id: 'user-1', email: 'u@test.dev' });
  });

  it('returns 401 when user is unauthenticated', async () => {
    getCurrentUserMock.mockResolvedValueOnce(null);

    const res = await GET(
      new Request(
        'http://localhost/api/proficiency/history?topicId=system-design',
      ),
    );

    expect(res.status).toBe(401);
  });

  it('returns 400 when neither or both conceptId and topicId are provided', async () => {
    const resNeither = await GET(
      new Request('http://localhost/api/proficiency/history'),
    );
    expect(resNeither.status).toBe(400);

    const resBoth = await GET(
      new Request(
        'http://localhost/api/proficiency/history?conceptId=c1&topicId=system-design',
      ),
    );
    expect(resBoth.status).toBe(400);
  });

  it('returns 400 for invalid topicId, boolean flags, sources, or date range', async () => {
    const badTopic = await GET(
      new Request('http://localhost/api/proficiency/history?topicId=bogus'),
    );
    expect(badTopic.status).toBe(400);

    const badBool = await GET(
      new Request(
        'http://localhost/api/proficiency/history?topicId=system-design&includePractice=yes',
      ),
    );
    expect(badBool.status).toBe(400);

    const badSource = await GET(
      new Request(
        'http://localhost/api/proficiency/history?topicId=system-design&sources=FAKE_SOURCE',
      ),
    );
    expect(badSource.status).toBe(400);

    const badDate = await GET(
      new Request(
        'http://localhost/api/proficiency/history?topicId=system-design&since=not-a-date',
      ),
    );
    expect(badDate.status).toBe(400);

    const invertedRange = await GET(
      new Request(
        'http://localhost/api/proficiency/history?topicId=system-design&since=2026-12-10T00:00:00Z&until=2026-12-01T00:00:00Z',
      ),
    );
    expect(invertedRange.status).toBe(400);
  });

  it('returns 404 when conceptId does not exist in curriculum', async () => {
    getConceptMock.mockResolvedValueOnce(null);

    const res = await GET(
      new Request('http://localhost/api/proficiency/history?conceptId=missing'),
    );

    expect(res.status).toBe(404);
  });

  it('returns 200 with concept history using default exclusions', async () => {
    getConceptMock.mockResolvedValueOnce({
      id: 'cache-invalidation',
      topicId: 'system-design',
    });
    const mockHistory = {
      conceptId: 'cache-invalidation',
      points: [],
      excludedCounts: { practice: 1, partial: 0, baseline: 0, source: 0 },
      earliestScore: null,
      latestScore: null,
      netDelta: null,
    };
    getConceptProficiencyHistoryMock.mockResolvedValueOnce(mockHistory);

    const res = await GET(
      new Request(
        'http://localhost/api/proficiency/history?conceptId=cache-invalidation',
      ),
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ kind: 'concept', history: mockHistory });
    expect(getConceptProficiencyHistoryMock).toHaveBeenCalledWith(
      'user-1',
      'cache-invalidation',
      {
        excludePractice: true,
        excludePartial: true,
        excludeBaseline: false,
      },
    );
  });

  it('returns 200 with topic history forwarding opt-in query parameters', async () => {
    const mockTopicHistory = {
      topicId: 'system-design',
      totalConceptCount: 10,
      points: [],
      excludedCounts: { practice: 0, partial: 0, baseline: 1, source: 0 },
      earliestScore: null,
      latestScore: null,
      netDelta: null,
    };
    getTopicProficiencyHistoryMock.mockResolvedValueOnce(mockTopicHistory);

    const res = await GET(
      new Request(
        'http://localhost/api/proficiency/history?topicId=system-design&includePractice=true&includePartial=true&includeBaseline=false&sources=INTERVIEW_REPORT,TUTOR_QUIZ&since=2026-12-01T00:00:00Z&until=2026-12-15T00:00:00Z',
      ),
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ kind: 'topic', history: mockTopicHistory });
    expect(getTopicProficiencyHistoryMock).toHaveBeenCalledWith(
      'user-1',
      'system-design',
      {
        excludePractice: false,
        excludePartial: false,
        excludeBaseline: true,
        sources: ['INTERVIEW_REPORT', 'TUTOR_QUIZ'],
        since: new Date('2026-12-01T00:00:00Z'),
        until: new Date('2026-12-15T00:00:00Z'),
      },
    );
  });

  it('returns 500 with masked error on unexpected failure', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getTopicProficiencyHistoryMock.mockRejectedValueOnce(
      new Error('DB connection string secret'),
    );

    const res = await GET(
      new Request(
        'http://localhost/api/proficiency/history?topicId=system-design',
      ),
    );
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json).toEqual({ error: 'Failed to retrieve proficiency history' });
    consoleSpy.mockRestore();
  });
});
