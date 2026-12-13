import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CriteriaChecklist } from './criteria-checklist';
import type { VerdictEvidence } from '@/lib/verdict/types';

describe('CriteriaChecklist', () => {
  it('marks all 5 criteria as PASS when senior bar is met', () => {
    const evidence: VerdictEvidence = {
      assessedCount: 8,
      totalCount: 10,
      coveragePercent: 80,
      topicScore: 81.5,
      measuredSessionCount: 3,
      averageSessionScore: 7.8,
      failingConcepts: [],
      lowestDimension: { name: 'tradeoffs', averageScore: 7.2 },
      recentScoreDelta: 0.6,
      isRegression: false,
    };

    render(<CriteriaChecklist evidence={evidence} />);

    expect(screen.getAllByLabelText('Met')).toHaveLength(5);
    expect(screen.getByText(/80% \(8\/10\)/)).toBeInTheDocument();
    expect(screen.getByText(/0 below 70\.0/)).toBeInTheDocument();
    expect(screen.getByText(/81\.5 \/ 100/)).toBeInTheDocument();
    expect(screen.getByText(/3 sessions · avg 7\.8 \/ 10/)).toBeInTheDocument();
    expect(screen.getByText(/\+0\.6/)).toBeInTheDocument();
  });

  it('renders unmeasured indicators rather than zero when no evidence exists', () => {
    const evidence: VerdictEvidence = {
      assessedCount: 0,
      totalCount: 12,
      coveragePercent: 0,
      topicScore: null,
      measuredSessionCount: 0,
      averageSessionScore: null,
      failingConcepts: [],
      lowestDimension: null,
      recentScoreDelta: null,
      isRegression: false,
    };

    render(<CriteriaChecklist evidence={evidence} />);

    expect(screen.getAllByLabelText('Unmeasured')).toHaveLength(5);
    expect(screen.getAllByText(/Not yet measured/)).toHaveLength(4);
    expect(screen.getByText(/0% \(0\/12\)/)).toBeInTheDocument();
  });

  it('marks failing concepts, low dimension average, and regression as HOLD', () => {
    const evidence: VerdictEvidence = {
      assessedCount: 8,
      totalCount: 10,
      coveragePercent: 80,
      topicScore: 72.0,
      measuredSessionCount: 2,
      averageSessionScore: 7.1,
      failingConcepts: [
        { id: 'cache-invalidation', title: 'Cache invalidation', score: 42 },
        { id: 'consensus-raft', title: 'Consensus & Raft', score: 55 },
      ],
      lowestDimension: { name: 'tradeoffs', averageScore: 6.4 },
      recentScoreDelta: -0.8,
      isRegression: true,
    };

    render(<CriteriaChecklist evidence={evidence} />);

    expect(screen.getAllByLabelText('Met')).toHaveLength(1);
    expect(screen.getAllByLabelText('Unmet')).toHaveLength(4);
    expect(screen.getByText(/2 below 70\.0/)).toBeInTheDocument();
    expect(screen.getByText(/72\.0 \/ 100/)).toBeInTheDocument();
    expect(
      screen.getByText(/2 sessions · avg 7\.1 \/ 10 \(tradeoffs 6\.4\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/-0\.8/)).toBeInTheDocument();
  });
});
