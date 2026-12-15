import { describe, expect, it } from 'vitest';
import type { ReportData } from '@/lib/evaluator/types';
import {
  buildInterviewConceptEvidence,
  buildTutorEvidence,
  filterProficiencyEvents,
  parseProficiencyEvidence,
  reconstructConceptHistory,
  reconstructTopicHistory,
  truncateEvidenceNote,
} from './history';
import { MAX_EVIDENCE_NOTE_LENGTH, type ProficiencyEventRecord } from './types';

function makeEvent(
  overrides: Partial<ProficiencyEventRecord> & {
    id: string;
    conceptId: string;
    scoreAfter: number;
  },
): ProficiencyEventRecord {
  return {
    userId: 'user-1',
    sessionId: 'sess-1',
    source: 'INTERVIEW_REPORT',
    scoreBefore: null,
    delta: 0,
    practice: false,
    partial: false,
    baseline: false,
    approved: true,
    evidence: { kind: 'interview_report', items: [] },
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('Proficiency History Pure Logic (Tier-1)', () => {
  describe('evidence helpers', () => {
    it('truncates long notes to MAX_EVIDENCE_NOTE_LENGTH', () => {
      const longNote = `  ${'a'.repeat(MAX_EVIDENCE_NOTE_LENGTH + 40)}  `;
      const result = truncateEvidenceNote(longNote);
      expect(result.length).toBe(MAX_EVIDENCE_NOTE_LENGTH);
      expect(result.endsWith('...')).toBe(true);
    });

    it('parses valid evidence payloads and returns null on malformed payloads', () => {
      expect(
        parseProficiencyEvidence({
          kind: 'tutor_quiz',
          correct: true,
          summary: 'Clean answer',
        }),
      ).toEqual({
        kind: 'tutor_quiz',
        correct: true,
        summary: 'Clean answer',
      });

      expect(parseProficiencyEvidence({ kind: 'unknown' })).toBeNull();
      expect(parseProficiencyEvidence('corrupt')).toBeNull();
      expect(parseProficiencyEvidence(null)).toBeNull();
    });

    it('builds interview evidence combining strengths and gaps for the concept', () => {
      const report: ReportData = {
        overall: 7,
        dimensions: {
          correctness: 7,
          depth: 7,
          tradeoffs: 7,
          communication: 7,
        },
        strengths: [
          { conceptId: 'cache-invalidation', note: 'Solid TTL framing' },
          { conceptId: 'other', note: 'Ignored' },
        ],
        gaps: [
          {
            conceptId: 'cache-invalidation',
            severity: 'low',
            note: 'Missed thundering herd',
          },
        ],
        modelAnswer: 'ans',
      };

      const evidence = buildInterviewConceptEvidence({
        conceptId: 'cache-invalidation',
        report,
        isBaselineNeutral: false,
      });

      expect(evidence).toEqual({
        kind: 'interview_report',
        items: [
          { kind: 'strength', note: 'Solid TTL framing' },
          { kind: 'gap', severity: 'low', note: 'Missed thundering herd' },
        ],
      });
    });

    it('records baseline_neutral when baseline touched concept with no strengths or gaps', () => {
      const report: ReportData = {
        overall: 7,
        dimensions: {
          correctness: 7,
          depth: 7,
          tradeoffs: 7,
          communication: 7,
        },
        strengths: [],
        gaps: [],
        modelAnswer: 'ans',
      };

      expect(
        buildInterviewConceptEvidence({
          conceptId: 'db-indexing',
          report,
          isBaselineNeutral: true,
        }),
      ).toEqual({
        kind: 'interview_report',
        items: [{ kind: 'baseline_neutral' }],
      });
    });

    it('builds tutor quiz and articulation evidence payloads with bounded summaries', () => {
      const quizEv = buildTutorEvidence({
        outcome: { kind: 'quiz', correct: true, firstTry: true },
        summary: 'Accurate first-try answer',
      });
      expect(quizEv).toEqual({
        kind: 'tutor_quiz',
        correct: true,
        firstTry: true,
        summary: 'Accurate first-try answer',
      });

      const artEv = buildTutorEvidence({
        outcome: { kind: 'articulation', verdict: 'GAP' },
        summary: 'x'.repeat(600),
      });
      expect(artEv.kind).toBe('tutor_articulation');
      if (artEv.kind === 'tutor_articulation') {
        expect(artEv.verdict).toBe('GAP');
        expect(artEv.summary?.length).toBe(MAX_EVIDENCE_NOTE_LENGTH);
      }
    });
  });

  describe('filterProficiencyEvents', () => {
    it('excludes practice and partial by default while retaining baseline', () => {
      const events = [
        makeEvent({
          id: 'e2',
          conceptId: 'c1',
          scoreAfter: 65,
          practice: true,
          createdAt: new Date('2026-12-02T10:00:00Z'),
        }),
        makeEvent({
          id: 'e1',
          conceptId: 'c1',
          scoreAfter: 50,
          baseline: true,
          createdAt: new Date('2026-12-01T10:00:00Z'),
        }),
        makeEvent({
          id: 'e3',
          conceptId: 'c1',
          scoreAfter: 60,
          partial: true,
          createdAt: new Date('2026-12-03T10:00:00Z'),
        }),
        makeEvent({
          id: 'e4',
          conceptId: 'c1',
          source: 'TUTOR_QUIZ',
          scoreAfter: 52.5,
          createdAt: new Date('2026-12-04T10:00:00Z'),
        }),
      ];

      const { included, excludedCounts } = filterProficiencyEvents(events);
      expect(included.map((e) => e.id)).toEqual(['e1', 'e4']);
      expect(excludedCounts).toEqual({
        practice: 1,
        partial: 1,
        baseline: 0,
        source: 0,
      });
    });

    it('supports opt-in practice/partial, baseline exclusion, source filter, and date window', () => {
      const events = [
        makeEvent({
          id: 'e0',
          conceptId: 'c1',
          scoreAfter: 45,
          practice: true,
          createdAt: new Date('2026-11-30T10:00:00Z'),
        }),
        makeEvent({
          id: 'e1',
          conceptId: 'c1',
          scoreAfter: 50,
          baseline: true,
          createdAt: new Date('2026-12-01T10:00:00Z'),
        }),
        makeEvent({
          id: 'e2',
          conceptId: 'c1',
          scoreAfter: 60,
          practice: true,
          createdAt: new Date('2026-12-02T10:00:00Z'),
        }),
        makeEvent({
          id: 'e3',
          conceptId: 'c1',
          source: 'TUTOR_ARTICULATION',
          scoreAfter: 62,
          partial: true,
          createdAt: new Date('2026-12-03T10:00:00Z'),
        }),
      ];

      const { included, excludedCounts } = filterProficiencyEvents(events, {
        excludePractice: false,
        excludePartial: false,
        excludeBaseline: true,
        sources: ['INTERVIEW_REPORT'],
        since: new Date('2026-12-01T00:00:00Z'),
        until: new Date('2026-12-04T00:00:00Z'),
      });

      expect(included.map((e) => e.id)).toEqual(['e2']);
      expect(excludedCounts).toEqual({
        practice: 0,
        partial: 0,
        baseline: 1,
        source: 1,
      });
    });
  });

  describe('reconstructConceptHistory', () => {
    it('returns empty history with null aggregates when no events match', () => {
      const res = reconstructConceptHistory({
        conceptId: 'cache-invalidation',
        events: [
          makeEvent({ id: 'e1', conceptId: 'other-concept', scoreAfter: 60 }),
        ],
      });

      expect(res.points).toEqual([]);
      expect(res.earliestScore).toBeNull();
      expect(res.latestScore).toBeNull();
      expect(res.netDelta).toBeNull();
    });

    it('returns netDelta: null for a single event and tracks bidirectional movement across multiple events', () => {
      const single = reconstructConceptHistory({
        conceptId: 'cache-invalidation',
        events: [
          makeEvent({
            id: 'e1',
            conceptId: 'cache-invalidation',
            scoreBefore: null,
            scoreAfter: 60,
            delta: 10,
          }),
        ],
      });

      expect(single.points).toHaveLength(1);
      expect(single.points[0].scoreBefore).toBeNull();
      expect(single.earliestScore).toBe(60);
      expect(single.latestScore).toBe(60);
      expect(single.netDelta).toBeNull();

      const multi = reconstructConceptHistory({
        conceptId: 'cache-invalidation',
        events: [
          makeEvent({
            id: 'e1',
            conceptId: 'cache-invalidation',
            scoreBefore: null,
            scoreAfter: 60,
            delta: 10,
            createdAt: new Date('2026-12-01T10:00:00Z'),
          }),
          makeEvent({
            id: 'e2',
            conceptId: 'cache-invalidation',
            scoreBefore: 60,
            scoreAfter: 48,
            delta: -12,
            createdAt: new Date('2026-12-02T10:00:00Z'),
          }),
          makeEvent({
            id: 'e3',
            conceptId: 'cache-invalidation',
            source: 'TUTOR_ARTICULATION',
            scoreBefore: 48,
            scoreAfter: 50.6,
            delta: 2.6,
            createdAt: new Date('2026-12-03T10:00:00Z'),
          }),
          // Practice event excluded by default
          makeEvent({
            id: 'e4',
            conceptId: 'cache-invalidation',
            scoreBefore: 50.6,
            scoreAfter: 80,
            delta: 29.4,
            practice: true,
            createdAt: new Date('2026-12-04T10:00:00Z'),
          }),
        ],
      });

      expect(multi.points.map((p) => p.scoreAfter)).toEqual([60, 48, 50.6]);
      expect(multi.earliestScore).toBe(60);
      expect(multi.latestScore).toBe(50.6);
      expect(multi.netDelta).toBeCloseTo(-9.4, 5);
      expect(multi.excludedCounts.practice).toBe(1);
    });
  });

  describe('reconstructTopicHistory', () => {
    it('excludes unassessed concepts, carries forward untouched concepts, and groups same-session report events', () => {
      const conceptIds = ['c1', 'c2', 'c3'];
      const events = [
        // Session 1 touches c1 (60) and c2 (40) -> topic avg = (60 + 40)/2 = 50, c3 unassessed
        makeEvent({
          id: 'e1',
          conceptId: 'c1',
          sessionId: 'sess-1',
          scoreBefore: null,
          scoreAfter: 60,
          delta: 10,
          createdAt: new Date('2026-12-01T10:00:00Z'),
        }),
        makeEvent({
          id: 'e2',
          conceptId: 'c2',
          sessionId: 'sess-1',
          scoreBefore: null,
          scoreAfter: 40,
          delta: -10,
          createdAt: new Date('2026-12-01T10:00:00Z'),
        }),
        // Session 2 (practice) touches c3 -> excluded by default!
        makeEvent({
          id: 'e3',
          conceptId: 'c3',
          sessionId: 'sess-practice',
          scoreBefore: null,
          scoreAfter: 90,
          delta: 40,
          practice: true,
          createdAt: new Date('2026-12-02T10:00:00Z'),
        }),
        // Session 3 (tutor quiz) raises c2 to 50 -> c1 carries forward at 60 -> avg = (60 + 50)/2 = 55
        makeEvent({
          id: 'e4',
          conceptId: 'c2',
          sessionId: 'lesson-1',
          source: 'TUTOR_QUIZ',
          scoreBefore: 40,
          scoreAfter: 50,
          delta: 10,
          createdAt: new Date('2026-12-03T10:00:00Z'),
        }),
        // Session 4 assesses c3 at 70 -> avg = (60 + 50 + 70)/3 = 60
        makeEvent({
          id: 'e5',
          conceptId: 'c3',
          sessionId: 'sess-4',
          scoreBefore: null,
          scoreAfter: 70,
          delta: 20,
          createdAt: new Date('2026-12-04T10:00:00Z'),
        }),
      ];

      const history = reconstructTopicHistory({
        topicId: 'system-design',
        conceptIds,
        events,
      });

      expect(history.totalConceptCount).toBe(3);
      expect(history.excludedCounts).toEqual({
        practice: 1,
        partial: 0,
        baseline: 0,
        source: 0,
      });
      expect(history.points).toHaveLength(3);

      expect(history.points[0]).toMatchObject({
        sessionId: 'sess-1',
        score: 50,
        assessedCount: 2,
        totalCount: 3,
        changedConceptIds: ['c1', 'c2'],
      });
      expect(history.points[1]).toMatchObject({
        sessionId: 'lesson-1',
        source: 'TUTOR_QUIZ',
        score: 55,
        assessedCount: 2,
        totalCount: 3,
        changedConceptIds: ['c2'],
      });
      expect(history.points[2]).toMatchObject({
        sessionId: 'sess-4',
        score: 60,
        assessedCount: 3,
        totalCount: 3,
        changedConceptIds: ['c3'],
      });

      expect(history.earliestScore).toBe(50);
      expect(history.latestScore).toBe(60);
      expect(history.netDelta).toBe(10);
    });

    it('carries forward pre-since scores when a since window is applied', () => {
      const history = reconstructTopicHistory({
        topicId: 'system-design',
        conceptIds: ['c1', 'c2'],
        events: [
          makeEvent({
            id: 'e1',
            conceptId: 'c1',
            sessionId: 'sess-pre',
            scoreAfter: 80,
            createdAt: new Date('2026-11-20T10:00:00Z'),
          }),
          makeEvent({
            id: 'e2',
            conceptId: 'c2',
            sessionId: 'sess-in',
            scoreAfter: 60,
            createdAt: new Date('2026-12-05T10:00:00Z'),
          }),
        ],
        filter: {
          since: new Date('2026-12-01T00:00:00Z'),
        },
      });

      expect(history.points).toHaveLength(1);
      expect(history.points[0]).toMatchObject({
        sessionId: 'sess-in',
        score: 70, // (80 carried forward + 60) / 2
        assessedCount: 2,
        totalCount: 2,
        changedConceptIds: ['c2'],
      });
    });

    it('can restrict topic reconstruction to INTERVIEW_REPORT source only', () => {
      const history = reconstructTopicHistory({
        topicId: 'system-design',
        conceptIds: ['c1'],
        events: [
          makeEvent({
            id: 'e1',
            conceptId: 'c1',
            sessionId: 'sess-1',
            scoreAfter: 60,
            createdAt: new Date('2026-12-01T10:00:00Z'),
          }),
          makeEvent({
            id: 'e2',
            conceptId: 'c1',
            sessionId: 'lesson-1',
            source: 'TUTOR_QUIZ',
            scoreAfter: 64,
            createdAt: new Date('2026-12-02T10:00:00Z'),
          }),
        ],
        filter: { sources: ['INTERVIEW_REPORT'] },
      });

      expect(history.points).toHaveLength(1);
      expect(history.points[0].score).toBe(60);
      expect(history.excludedCounts.source).toBe(1);
    });
  });
});
