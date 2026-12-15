import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const replaceMock = vi.fn();
const routerMock = { replace: replaceMock };

vi.mock('next/navigation', () => ({
  useRouter: () => routerMock,
}));

const getConceptMock = vi.fn();
vi.mock('@/lib/curriculum', () => ({
  getConcept: (...args: unknown[]) => getConceptMock(...args),
}));

const { default: LessonEntryPage } = await import('./page');
const { LessonLauncher } = await import('./lesson-launcher');

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LessonEntryPage (/lesson)', () => {
  it('validates concept read-only and renders auto-launch state for a valid concept', async () => {
    getConceptMock.mockResolvedValueOnce({
      id: 'capacity-estimation',
      topicId: 'system-design',
      title: 'Capacity estimation',
      summary: 'Sizing bandwidth and storage.',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ sessionId: 'lesson-99' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const jsx = await LessonEntryPage({
      searchParams: Promise.resolve({
        concept: 'capacity-estimation',
        topic: 'system-design',
      }),
    });

    render(jsx);

    expect(
      screen.getByText('Preparing drill on Capacity estimation'),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/lesson/lesson-99');
    });
  });

  it('renders an honest error banner when concept query param is unknown', async () => {
    getConceptMock.mockResolvedValueOnce(null);

    const jsx = await LessonEntryPage({
      searchParams: Promise.resolve({ concept: 'nonexistent-concept' }),
    });

    render(jsx);

    expect(screen.getByText('Concept not found.')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'View proficiency map' }),
    ).toHaveAttribute('href', '/proficiency');
    expect(
      screen.getByRole('link', { name: 'Return to dashboard' }),
    ).toHaveAttribute('href', '/');
  });

  it('renders the 6-topic picker when no search params are provided and starts a topic lesson', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ sessionId: 'lesson-topic-1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const jsx = await LessonEntryPage({});
    render(jsx);

    expect(
      screen.getByRole('heading', { name: 'Choose a topic to drill' }),
    ).toBeInTheDocument();
    expect(screen.getByText('System design')).toBeInTheDocument();
    expect(screen.getByText('Postgres')).toBeInTheDocument();

    const startButtons = screen.getAllByRole('button', {
      name: 'Start lesson →',
    });
    expect(startButtons).toHaveLength(6);

    await user.click(startButtons[0]);

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/lesson/lesson-topic-1');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/lessons',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ topicId: 'system-design' }),
      }),
    );
  });
});

describe('LessonLauncher resilience', () => {
  it('deduplicates concurrent StrictMode double-mounts into a single POST /api/lessons', async () => {
    let resolveFetch: ((res: Response) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StrictMode>
        <LessonLauncher
          autoStart={{
            conceptId: 'cache-invalidation',
            conceptTitle: 'Cache invalidation',
            topicId: 'system-design',
            topicTitle: 'System design',
          }}
        />
      </StrictMode>,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch?.(
      new Response(JSON.stringify({ sessionId: 'lesson-strict-1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/lesson/lesson-strict-1');
    });
  });

  it('offers Retry on 503 failure and disables Retry on 429 quota exhaustion', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Down' }), { status: 503 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Quota' }), { status: 429 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <LessonLauncher
        autoStart={{
          topicId: 'nodejs',
          topicTitle: 'Node.js',
        }}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByText('The lesson could not be created.'),
      ).toBeInTheDocument();
    });

    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    expect(retryBtn).toBeEnabled();
    await user.click(retryBtn);

    await waitFor(() => {
      expect(
        screen.getByText('The lesson cannot start yet.'),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
  });
});
