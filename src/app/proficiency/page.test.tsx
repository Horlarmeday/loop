import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ProficiencyMapData } from '@/lib/dashboard/types';

const mockUser = {
  id: 'user-1',
  email: 'test@loop.local',
  name: 'Test User',
  activeTopics: ['system-design', 'backend-rest-apis'],
};

const getProficiencyMapDataMock = vi.fn();

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockImplementation(async () => mockUser),
}));

vi.mock('@/lib/dashboard', () => ({
  getProficiencyMapData: (...args: unknown[]) =>
    getProficiencyMapDataMock(...args),
}));

const { default: ProficiencyPage } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ProficiencyPage', () => {
  it('renders mostly unmeasured state with correct lede and concept tracks', async () => {
    const mockData: ProficiencyMapData = {
      topics: [
        {
          topicId: 'system-design',
          topicTitle: 'System design',
          measuredCount: 1,
          totalCount: 3,
          concepts: [
            {
              id: 'capacity-estimation',
              title: 'Capacity estimation',
              score: 61,
              assessed: true,
              trackPercent: 61,
              formattedScore: '6.1',
            },
            {
              id: 'requirements-framing',
              title: 'Requirements framing',
              score: null,
              assessed: false,
              trackPercent: 0,
              formattedScore: '—',
            },
            {
              id: 'api-boundaries',
              title: 'API boundaries',
              score: null,
              assessed: false,
              trackPercent: 0,
              formattedScore: '—',
            },
          ],
        },
      ],
      totalMeasured: 1,
      totalConcepts: 61,
    };

    getProficiencyMapDataMock.mockResolvedValue(mockData);

    const jsx = await ProficiencyPage();
    render(jsx);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '1 of 61 concepts measured',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Unmeasured concepts are unknown, not zero/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/',
    );

    // Topic group header
    expect(screen.getByText('System design')).toBeInTheDocument();
    expect(screen.getByText('1 / 3 measured')).toBeInTheDocument();

    // Measured concept
    expect(screen.getByText('Capacity estimation')).toBeInTheDocument();
    expect(screen.getByText('6.1')).toBeInTheDocument();

    // First unmeasured concept has sr-only text
    expect(screen.getByText('Requirements framing')).toBeInTheDocument();
    expect(screen.getByText('API boundaries')).toBeInTheDocument();
    expect(screen.getAllByText('Not yet measured')).toHaveLength(2);
  });

  it('renders well measured state with settled lede copy', async () => {
    const mockData: ProficiencyMapData = {
      topics: [
        {
          topicId: 'system-design',
          topicTitle: 'System design',
          measuredCount: 10,
          totalCount: 12,
          concepts: [],
        },
      ],
      totalMeasured: 52,
      totalConcepts: 61,
    };

    getProficiencyMapDataMock.mockResolvedValue(mockData);

    const jsx = await ProficiencyPage();
    render(jsx);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '52 of 61 concepts measured',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Magnitude is comparable within each topic/),
    ).toBeInTheDocument();
  });

  it('renders error banner when loading proficiency data fails', async () => {
    getProficiencyMapDataMock.mockRejectedValue(new Error('DB failure'));

    const jsx = await ProficiencyPage();
    render(jsx);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Proficiency map data is unavailable.'),
    ).toBeInTheDocument();
  });
});
