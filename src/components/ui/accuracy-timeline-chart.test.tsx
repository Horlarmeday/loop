import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AccuracyTimelineChart } from './accuracy-timeline-chart';
import type { PredictionAccuracySummary } from '@/lib/outcomes/types';

function makeSummary(
  overrides: Partial<PredictionAccuracySummary> = {},
): PredictionAccuracySummary {
  return {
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
    ...overrides,
  };
}

describe('AccuracyTimelineChart', () => {
  it('renders empty state when n = 0', () => {
    render(<AccuracyTimelineChart accuracy={makeSummary()} />);

    expect(
      screen.getByText('No real interview outcomes recorded yet (n = 0).'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('never renders a percentage hit rate when n = 1', () => {
    render(
      <AccuracyTimelineChart
        accuracy={makeSummary({
          sampleSize: 1,
          sampleState: 'single',
          matches: 1,
          hitRatePercent: null,
          timeline: [
            {
              outcomeId: 'o1',
              index: 1,
              date: new Date('2026-09-10T00:00:00Z'),
              topicIds: ['system-design'],
              standingVerdict: 'PASS',
              passed: true,
              matched: true,
              errorKind: 'match',
              cumulativeTotal: 1,
              cumulativeMatches: 1,
              cumulativeAccuracyPercent: null,
            },
          ],
        })}
      />,
    );

    expect(
      screen.getByText(/A single outcome is not a hit rate/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('renders dashed small-sample SVG chart when 2 <= n < 5', () => {
    render(
      <AccuracyTimelineChart
        accuracy={makeSummary({
          sampleSize: 3,
          sampleState: 'small_sample',
          matches: 2,
          mismatches: 1,
          falsePasses: 1,
          hitRatePercent: 67,
          timeline: [
            {
              outcomeId: 'o1',
              index: 1,
              date: new Date('2026-09-01T00:00:00Z'),
              topicIds: ['system-design'],
              standingVerdict: 'PASS',
              passed: true,
              matched: true,
              errorKind: 'match',
              cumulativeTotal: 1,
              cumulativeMatches: 1,
              cumulativeAccuracyPercent: null,
            },
            {
              outcomeId: 'o2',
              index: 2,
              date: new Date('2026-09-05T00:00:00Z'),
              topicIds: ['postgres'],
              standingVerdict: 'PASS',
              passed: false,
              matched: false,
              errorKind: 'false_pass',
              cumulativeTotal: 2,
              cumulativeMatches: 1,
              cumulativeAccuracyPercent: 50,
            },
            {
              outcomeId: 'o3',
              index: 3,
              date: new Date('2026-09-10T00:00:00Z'),
              topicIds: ['nodejs'],
              standingVerdict: 'NOT_READY',
              passed: false,
              matched: true,
              errorKind: 'match',
              cumulativeTotal: 3,
              cumulativeMatches: 2,
              cumulativeAccuracyPercent: 67,
            },
          ],
        })}
      />,
    );

    const svg = screen.getByRole('img', {
      name: /Prediction accuracy over 3 real interview outcomes: 67%/i,
    });
    expect(svg).toBeInTheDocument();
    expect(
      screen.getByText(/Small sample across n = 3 real outcomes/i),
    ).toBeInTheDocument();
  });

  it('renders solid calibrated SVG chart when n >= 5', () => {
    const timeline = Array.from({ length: 5 }, (_, i) => ({
      outcomeId: `o${i + 1}`,
      index: i + 1,
      date: new Date(`2026-09-0${i + 1}T00:00:00Z`),
      topicIds: ['system-design'],
      standingVerdict: 'PASS' as const,
      passed: true,
      matched: true,
      errorKind: 'match' as const,
      cumulativeTotal: i + 1,
      cumulativeMatches: i + 1,
      cumulativeAccuracyPercent: i === 0 ? null : 100,
    }));

    render(
      <AccuracyTimelineChart
        accuracy={makeSummary({
          sampleSize: 5,
          sampleState: 'calibrated',
          matches: 5,
          hitRatePercent: 100,
          timeline,
        })}
      />,
    );

    expect(
      screen.getByText(/Calibrated across n = 5 real outcomes \(5 matched\)/i),
    ).toBeInTheDocument();
  });
});
