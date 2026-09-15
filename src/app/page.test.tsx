import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const sessionFindFirstMock = vi.fn();
const mockUser = {
  id: 'user-1',
  email: 'test@loop.local',
  name: 'Test User',
  activeTopics: ['system-design', 'postgres'],
};

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockImplementation(async () => mockUser),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      findFirst: sessionFindFirstMock,
    },
  },
}));

vi.mock('./start-interview', () => ({
  StartInterview: (props: {
    hasSessions?: boolean;
    hasBaseline?: boolean;
    activeTopics?: string[];
  }) => (
    <div
      data-testid="start-interview-stub"
      data-has-sessions={String(props.hasSessions)}
      data-has-baseline={String(props.hasBaseline)}
      data-active-topics={JSON.stringify(props.activeTopics)}
    />
  ),
}));

const { default: DoorwayPage } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DoorwayPage', () => {
  it('passes hasSessions: false and hasBaseline: false when user has no sessions', async () => {
    sessionFindFirstMock.mockResolvedValue(null);

    const jsx = await DoorwayPage();
    render(jsx);

    const stub = screen.getByTestId('start-interview-stub');
    expect(stub).toHaveAttribute('data-has-sessions', 'false');
    expect(stub).toHaveAttribute('data-has-baseline', 'false');
    expect(stub).toHaveAttribute(
      'data-active-topics',
      JSON.stringify(['system-design', 'postgres']),
    );
  });

  it('passes hasBaseline: true when user has completed baseline session', async () => {
    sessionFindFirstMock
      .mockResolvedValueOnce({ id: 'sess-1' }) // firstSession
      .mockResolvedValueOnce({ id: 'sess-baseline' }); // baselineSession

    const jsx = await DoorwayPage();
    render(jsx);

    const stub = screen.getByTestId('start-interview-stub');
    expect(stub).toHaveAttribute('data-has-sessions', 'true');
    expect(stub).toHaveAttribute('data-has-baseline', 'true');
  });

  it('passes hasSessions: true and hasBaseline: false when user has sessions but no completed baseline', async () => {
    sessionFindFirstMock
      .mockResolvedValueOnce({ id: 'sess-1' }) // firstSession
      .mockResolvedValueOnce(null); // baselineSession

    const jsx = await DoorwayPage();
    render(jsx);

    const stub = screen.getByTestId('start-interview-stub');
    expect(stub).toHaveAttribute('data-has-sessions', 'true');
    expect(stub).toHaveAttribute('data-has-baseline', 'false');
  });
});
