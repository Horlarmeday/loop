import { beforeEach, describe, expect, it, vi } from 'vitest';

const userFindUniqueMock = vi.fn();
const sessionFindFirstMock = vi.fn();
const sessionFindManyMock = vi.fn();
const userConceptProficiencyFindManyMock = vi.fn();
const realInterviewOutcomeFindManyMock = vi.fn();
const getConceptsByTopicMock = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      findUnique: userFindUniqueMock,
    },
    session: {
      findFirst: sessionFindFirstMock,
      findMany: sessionFindManyMock,
    },
    userConceptProficiency: {
      findMany: userConceptProficiencyFindManyMock,
    },
    realInterviewOutcome: {
      findMany: realInterviewOutcomeFindManyMock,
    },
  },
}));

vi.mock('@/lib/curriculum', () => ({
  getConceptsByTopic: getConceptsByTopicMock,
}));

const { getTopicVerdict, getUserVerdicts } = await import('./service');

describe('Verdict Service (Tier-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    realInterviewOutcomeFindManyMock.mockResolvedValue([]);
  });

  describe('getTopicVerdict', () => {
    it('returns PASS when all criteria are met and excludes practice/partial sessions', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Horizontal Scaling', topicId: 'system-design' },
        { id: 'c2', title: 'Load Balancing', topicId: 'system-design' },
        { id: 'c3', title: 'Sharding', topicId: 'system-design' },
      ]);

      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 80, assessed: true },
        { conceptId: 'c2', score: 85, assessed: true },
        { conceptId: 'c3', score: 75, assessed: true },
      ]);

      sessionFindManyMock.mockResolvedValue([
        // Valid measured session 1
        {
          id: 'sess-1',
          status: 'COMPLETED',
          practice: false,
          baseline: false,
          startedAt: new Date('2026-09-01T10:00:00Z'),
          config: { topic: 'system-design' },
          report: {
            dimensions: {
              correctness: 8,
              depth: 8,
              tradeoffs: 8,
              communication: 8,
            },
            partial: false,
          },
        },
        // Practice session (should be excluded!)
        {
          id: 'sess-practice',
          status: 'COMPLETED',
          practice: true,
          baseline: false,
          startedAt: new Date('2026-09-02T10:00:00Z'),
          config: { topic: 'system-design' },
          report: {
            dimensions: {
              correctness: 9,
              depth: 9,
              tradeoffs: 9,
              communication: 9,
            },
            partial: false,
          },
        },
        // Partial session (should be excluded!)
        {
          id: 'sess-partial',
          status: 'COMPLETED',
          practice: false,
          baseline: false,
          startedAt: new Date('2026-09-02T12:00:00Z'),
          config: { topic: 'system-design' },
          report: {
            dimensions: {
              correctness: 6,
              depth: 6,
              tradeoffs: 6,
              communication: 6,
            },
            partial: true,
          },
        },
        // Valid measured session 2
        {
          id: 'sess-2',
          status: 'COMPLETED',
          practice: false,
          baseline: false,
          startedAt: new Date('2026-09-03T10:00:00Z'),
          config: { topic: 'system-design' },
          report: {
            dimensions: {
              correctness: 8,
              depth: 8,
              tradeoffs: 8,
              communication: 8,
            },
            partial: false,
          },
        },
      ]);

      const verdict = await getTopicVerdict('user-1', 'system-design');

      expect(verdict.topicId).toBe('system-design');
      expect(verdict.namedBar.title).toBe(
        'Senior system design loop at a big tech company',
      );
      expect(verdict.status).toBe('PASS');
      expect(verdict.blockingReason).toBeNull();
      expect(verdict.evidence.measuredSessionCount).toBe(2); // excluded practice and partial
      expect(verdict.calibration.status).toBe('uncalibrated');
      expect(verdict.calibration.label).toBe(
        'Uncalibrated · based on 0 real outcomes',
      );
    });

    it('returns NOT_READY with named failing concept when a concept is below 70.0', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Horizontal Scaling', topicId: 'system-design' },
        { id: 'c2', title: 'Sharding', topicId: 'system-design' },
      ]);

      userConceptProficiencyFindManyMock.mockResolvedValue([
        { conceptId: 'c1', score: 85, assessed: true },
        { conceptId: 'c2', score: 62, assessed: true },
      ]);

      sessionFindManyMock.mockResolvedValue([
        {
          id: 'sess-1',
          status: 'COMPLETED',
          practice: false,
          baseline: false,
          startedAt: new Date('2026-09-01T10:00:00Z'),
          config: { topic: 'system-design' },
          report: {
            dimensions: {
              correctness: 8,
              depth: 8,
              tradeoffs: 8,
              communication: 8,
            },
            partial: false,
          },
        },
        {
          id: 'sess-2',
          status: 'COMPLETED',
          practice: false,
          baseline: false,
          startedAt: new Date('2026-09-03T10:00:00Z'),
          config: { topic: 'system-design' },
          report: {
            dimensions: {
              correctness: 8,
              depth: 8,
              tradeoffs: 8,
              communication: 8,
            },
            partial: false,
          },
        },
      ]);

      const verdict = await getTopicVerdict('user-1', 'system-design');

      expect(verdict.status).toBe('NOT_READY');
      expect(verdict.blockingReason).toBe(
        '1 concept below senior standard: Sharding (62.0).',
      );
      expect(verdict.evidence.failingConcepts).toHaveLength(1);
    });

    it('uses stored real outcomes and per-topic snapshot verdicts for calibration and accuracy', async () => {
      getConceptsByTopicMock.mockResolvedValue([
        { id: 'c1', title: 'Horizontal Scaling', topicId: 'system-design' },
      ]);
      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      sessionFindManyMock.mockResolvedValue([]);

      realInterviewOutcomeFindManyMock.mockResolvedValue(
        Array.from({ length: 5 }, (_, i) => ({
          id: `out-${i + 1}`,
          userId: 'user-1',
          topicIds: ['system-design', 'postgres'],
          date: new Date(`2026-09-0${i + 1}T00:00:00Z`),
          passed: i < 4,
          standingVerdict: 'NOT_READY', // multi-topic combined was NOT_READY
          topicVerdicts: {
            'system-design': {
              status: 'PASS', // frozen PASS for system-design
              blockingReason: null,
              namedBarTitle: 'Senior system design loop at a big tech company',
              evaluatedAt: `2026-09-0${i + 1}T00:00:00Z`,
            },
            postgres: {
              status: 'NOT_READY',
              blockingReason: 'Coverage low',
              namedBarTitle: 'Senior postgres loop',
              evaluatedAt: `2026-09-0${i + 1}T00:00:00Z`,
            },
          },
          notes: null,
          createdAt: new Date(`2026-09-0${i + 1}T12:00:00Z`),
          updatedAt: new Date(`2026-09-0${i + 1}T12:00:00Z`),
        })),
      );

      const sdVerdict = await getTopicVerdict('user-1', 'system-design');
      expect(sdVerdict.calibration.status).toBe('calibrated');
      expect(sdVerdict.calibration.sampleSize).toBe(5);
      expect(sdVerdict.calibration.accuracyPercent).toBe(80); // 4/5 passed when system-design was PASS
    });
  });

  describe('getUserVerdicts', () => {
    it('scopes verdicts to user active topics when baseline is completed', async () => {
      userFindUniqueMock.mockResolvedValue({
        id: 'user-1',
        activeTopics: ['system-design', 'postgres'],
      });
      sessionFindFirstMock.mockResolvedValue({
        id: 'baseline-sess',
      });
      getConceptsByTopicMock.mockResolvedValue([]);
      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      sessionFindManyMock.mockResolvedValue([]);

      const verdicts = await getUserVerdicts('user-1');

      expect(verdicts).toHaveLength(2);
      expect(verdicts.map((v) => v.topicId)).toEqual([
        'system-design',
        'postgres',
      ]);
    });

    it('scopes verdicts to all topics when baseline is not completed', async () => {
      userFindUniqueMock.mockResolvedValue({
        id: 'user-1',
        activeTopics: [],
      });
      sessionFindFirstMock.mockResolvedValue(null);
      getConceptsByTopicMock.mockResolvedValue([]);
      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      sessionFindManyMock.mockResolvedValue([]);

      const verdicts = await getUserVerdicts('user-1');

      expect(verdicts).toHaveLength(6);
    });

    it('falls back to all topics when activeTopics contains only invalid topic IDs', async () => {
      userFindUniqueMock.mockResolvedValue({
        id: 'user-1',
        activeTopics: ['unknown-topic', 'stale-topic'],
      });
      sessionFindFirstMock.mockResolvedValue({
        id: 'baseline-sess',
      });
      getConceptsByTopicMock.mockResolvedValue([]);
      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      sessionFindManyMock.mockResolvedValue([]);

      const verdicts = await getUserVerdicts('user-1');

      expect(verdicts).toHaveLength(6);
    });

    it('executes a single session findMany query across all in-scope topics', async () => {
      userFindUniqueMock.mockResolvedValue({
        id: 'user-1',
        activeTopics: ['system-design', 'postgres'],
      });
      sessionFindFirstMock.mockResolvedValue({
        id: 'baseline-sess',
      });
      getConceptsByTopicMock.mockResolvedValue([]);
      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      sessionFindManyMock.mockResolvedValue([]);

      await getUserVerdicts('user-1');

      // 1 session.findMany and 1 realInterviewOutcome.findMany call in getUserVerdicts
      expect(sessionFindManyMock).toHaveBeenCalledTimes(1);
      expect(realInterviewOutcomeFindManyMock).toHaveBeenCalledTimes(1);
    });

    it('evaluates all TOPIC_IDS when includeAllTopics option is true', async () => {
      userFindUniqueMock.mockResolvedValue({
        id: 'user-1',
        activeTopics: ['system-design'],
      });
      sessionFindFirstMock.mockResolvedValue({
        id: 'baseline-sess',
      });
      getConceptsByTopicMock.mockResolvedValue([]);
      userConceptProficiencyFindManyMock.mockResolvedValue([]);
      sessionFindManyMock.mockResolvedValue([]);

      const verdicts = await getUserVerdicts('user-1', undefined, {
        includeAllTopics: true,
      });

      expect(verdicts).toHaveLength(6);
    });
  });
});
