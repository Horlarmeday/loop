import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCurrentUserMock = vi.fn();
const getPredictionAccuracyDataMock = vi.fn();
const recordRealInterviewOutcomeMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => getCurrentUserMock(),
}));

vi.mock('@/lib/outcomes', async () => {
  const { recordOutcomeInputSchema } = await vi.importActual<
    typeof import('@/lib/outcomes/schema')
  >('@/lib/outcomes/schema');
  return {
    recordOutcomeInputSchema,
    getPredictionAccuracyData: (...args: unknown[]) =>
      getPredictionAccuracyDataMock(...args),
    recordRealInterviewOutcome: (...args: unknown[]) =>
      recordRealInterviewOutcomeMock(...args),
  };
});

const { GET, POST } = await import('./route');

describe('/api/outcomes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentUserMock.mockResolvedValue({ id: 'user-1' });
  });

  describe('GET /api/outcomes', () => {
    it('returns outcomes and accuracy summary for authenticated user', async () => {
      const payload = {
        outcomes: [],
        accuracy: {
          sampleSize: 0,
          sampleState: 'empty',
          calibrationThreshold: 5,
          matches: 0,
          mismatches: 0,
          falsePasses: 0,
          falseNotReadies: 0,
          hitRatePercent: null,
          timeline: [],
          byTopic: [],
        },
      };
      getPredictionAccuracyDataMock.mockResolvedValue(payload);

      const response = await GET();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(payload);
      expect(getPredictionAccuracyDataMock).toHaveBeenCalledWith('user-1');
    });

    it('returns 401 when unauthenticated', async () => {
      getCurrentUserMock.mockResolvedValue(null);
      const response = await GET();
      expect(response.status).toBe(401);
    });

    it('returns 500 with masked error on failure', async () => {
      getPredictionAccuracyDataMock.mockRejectedValue(
        new Error('Postgres password invalid'),
      );
      const response = await GET();
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        error: 'Failed to load real interview outcomes',
      });
    });
  });

  describe('POST /api/outcomes', () => {
    it('validates input, strips client-supplied verdict fields, records outcome, and returns 201', async () => {
      const savedOutcome = {
        id: 'out-1',
        userId: 'user-1',
        topicIds: ['system-design'],
        date: '2026-09-18T00:00:00.000Z',
        passed: false,
        standingVerdict: 'NOT_READY',
        topicVerdicts: {},
        notes: 'Missed scaling math',
      };
      recordRealInterviewOutcomeMock.mockResolvedValue(savedOutcome);
      getPredictionAccuracyDataMock.mockResolvedValue({
        outcomes: [savedOutcome],
        accuracy: {
          sampleSize: 1,
          sampleState: 'single',
          calibrationThreshold: 5,
          matches: 1,
          mismatches: 0,
          falsePasses: 0,
          falseNotReadies: 0,
          hitRatePercent: null,
          timeline: [],
          byTopic: [],
        },
      });

      const request = new Request('http://localhost/api/outcomes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicIds: ['system-design'],
          date: '2026-09-18',
          passed: false,
          notes: 'Missed scaling math',
          standingVerdict: 'PASS', // attempt to spoof
        }),
      });

      const response = await POST(request);
      expect(response.status).toBe(201);
      const json = await response.json();
      expect(json.outcome.standingVerdict).toBe('NOT_READY');

      const serviceCall = recordRealInterviewOutcomeMock.mock.calls[0][0];
      expect(serviceCall.userId).toBe('user-1');
      expect('standingVerdict' in serviceCall.input).toBe(false);
    });

    it('returns 400 on malformed JSON', async () => {
      const request = new Request('http://localhost/api/outcomes', {
        method: 'POST',
        body: '{invalid-json',
      });
      const response = await POST(request);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Invalid JSON request body',
      });
    });

    it('returns 400 when topicIds is empty, topic is unknown, or date is invalid/future', async () => {
      const emptyReq = new Request('http://localhost/api/outcomes', {
        method: 'POST',
        body: JSON.stringify({
          topicIds: [],
          date: '2026-09-18',
          passed: true,
        }),
      });
      expect((await POST(emptyReq)).status).toBe(400);

      const invalidTopicReq = new Request('http://localhost/api/outcomes', {
        method: 'POST',
        body: JSON.stringify({
          topicIds: ['unknown-topic'],
          date: '2026-09-18',
          passed: true,
        }),
      });
      expect((await POST(invalidTopicReq)).status).toBe(400);

      const futureDate = new Date(Date.now() + 3 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const futureReq = new Request('http://localhost/api/outcomes', {
        method: 'POST',
        body: JSON.stringify({
          topicIds: ['postgres'],
          date: futureDate,
          passed: false,
        }),
      });
      expect((await POST(futureReq)).status).toBe(400);
    });

    it('returns 401 when unauthenticated and 500 masked on unexpected failure', async () => {
      getCurrentUserMock.mockResolvedValue(null);
      const unauthReq = new Request('http://localhost/api/outcomes', {
        method: 'POST',
        body: JSON.stringify({
          topicIds: ['postgres'],
          date: '2026-09-18',
          passed: true,
        }),
      });
      expect((await POST(unauthReq)).status).toBe(401);

      getCurrentUserMock.mockResolvedValue({ id: 'user-1' });
      recordRealInterviewOutcomeMock.mockRejectedValue(
        new Error('Connection refused'),
      );
      const failReq = new Request('http://localhost/api/outcomes', {
        method: 'POST',
        body: JSON.stringify({
          topicIds: ['postgres'],
          date: '2026-09-18',
          passed: true,
        }),
      });
      const failRes = await POST(failReq);
      expect(failRes.status).toBe(500);
      expect(await failRes.json()).toEqual({
        error: 'Failed to record real interview outcome',
      });
    });
  });
});
