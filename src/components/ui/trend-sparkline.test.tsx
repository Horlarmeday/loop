import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TrendSparkline } from './trend-sparkline';
import type { TrendSeriesItem } from '@/lib/dashboard/types';

describe('TrendSparkline', () => {
  it('renders pre-data state when 0 sessions exist', () => {
    const trend: TrendSeriesItem = {
      topicId: 'overall',
      topicTitle: 'Interview trend',
      sessionCount: 0,
      practiceCount: 0,
      partialCount: 0,
      state: 'empty',
      points: [],
      ariaLabel: 'No measured sessions recorded yet.',
    };

    render(<TrendSparkline trend={trend} />);
    expect(
      screen.getByText('Trend appears after two measured sessions'),
    ).toBeInTheDocument();
    expect(screen.getByText(/0 measured sessions/)).toBeInTheDocument();
  });

  it('renders single-point state when 1 session exists', () => {
    const trend: TrendSeriesItem = {
      topicId: 'system-design',
      topicTitle: 'System design',
      sessionCount: 1,
      practiceCount: 1,
      partialCount: 0,
      state: 'single',
      points: [{ sessionId: 's1', score: 6.2, x: 160, y: 36 }],
      singlePointScore: 6.2,
      ariaLabel:
        'One measured System design session scored 6.2. A trend cannot be calculated yet.',
    };

    render(<TrendSparkline trend={trend} />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('aria-label', trend.ariaLabel);
    expect(screen.getByText(/1 practice, not counted/)).toBeInTheDocument();
  });

  it('renders series SVG sparkline with regression styling', () => {
    const trend: TrendSeriesItem = {
      topicId: 'nodejs',
      topicTitle: 'Node.js',
      sessionCount: 7,
      practiceCount: 1,
      partialCount: 0,
      state: 'series',
      points: [
        { sessionId: 's1', score: 7.4, x: 8, y: 18 },
        { sessionId: 's2', score: 6.6, x: 312, y: 44 },
      ],
      svgPath: 'M 8 18 312 44',
      delta: 0.8,
      isRegression: true,
      deltaLabel: 'Across 7 sessions',
      ariaLabel:
        'Node.js overall score declined from 7.4 to 6.6 across seven measured sessions.',
    };

    render(<TrendSparkline trend={trend} />);
    const svg = screen.getByRole('img');
    expect(svg).toHaveAttribute('aria-label', trend.ariaLabel);
    expect(screen.getByText('0.8')).toBeInTheDocument();
    expect(screen.getByText('Across 7 sessions')).toBeInTheDocument();
  });

  it('renders downward arrow with negative delta styling for downward movement within variance', () => {
    const trend: TrendSeriesItem = {
      topicId: 'system-design',
      topicTitle: 'System design',
      sessionCount: 2,
      practiceCount: 0,
      partialCount: 0,
      state: 'series',
      points: [
        { sessionId: 's1', score: 6.3, x: 8, y: 30 },
        { sessionId: 's2', score: 6.0, x: 312, y: 36 },
      ],
      svgPath: 'M 8 30 312 36',
      delta: 0.3,
      direction: 'down',
      isRegression: false,
      deltaLabel: 'Within evaluator variance',
      ariaLabel:
        'System design overall score declined from 6.3 to 6.0 across 2 measured sessions; the 0.3 movement is within evaluator variance.',
    };

    render(<TrendSparkline trend={trend} />);
    const deltaEl = screen.getByText('0.3');
    expect(deltaEl).toBeInTheDocument();
    expect(deltaEl.className).toContain('before:text-negative-delta');
  });

  it('renders upward arrow for positive trend direction', () => {
    const trend: TrendSeriesItem = {
      topicId: 'system-design',
      topicTitle: 'System design',
      sessionCount: 2,
      practiceCount: 0,
      partialCount: 0,
      state: 'series',
      points: [
        { sessionId: 's1', score: 6.0, x: 8, y: 36 },
        { sessionId: 's2', score: 6.3, x: 312, y: 30 },
      ],
      svgPath: 'M 8 36 312 30',
      delta: 0.3,
      direction: 'up',
      isRegression: false,
      deltaLabel: 'Within evaluator variance',
      ariaLabel:
        'System design overall score increased from 6.0 to 6.3 across 2 measured sessions; the 0.3 movement is within evaluator variance.',
    };

    render(<TrendSparkline trend={trend} />);
    const deltaEl = screen.getByText('0.3');
    expect(deltaEl).toBeInTheDocument();
    expect(deltaEl.className).toContain('before:text-series-1');
  });
});
