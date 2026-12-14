import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReportFeedback } from './report-feedback';

const FORBIDDEN_WORDS = [
  /\bgreat job\b/i,
  /\bcongratulations\b/i,
  /\bwell done\b/i,
  /\bawesome\b/i,
  /\bcelebrat/i,
  /\bthank/i,
  /!/,
];

function expectNothingForbidden() {
  const text = document.body.textContent ?? '';
  for (const pattern of FORBIDDEN_WORDS) {
    expect(text).not.toMatch(pattern);
  }
}

describe('ReportFeedback', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('hides note box initially when unrated and persists Disagree in one click', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        feedback: {
          reportId: 'rep-1',
          sessionId: 'sess-1',
          verdict: false,
          note: null,
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ReportFeedback
        sessionId="sess-1"
        initialVerdict={null}
        initialNote={null}
      />,
    );

    expect(
      screen.queryByLabelText(/Note \(optional\)/i),
    ).not.toBeInTheDocument();
    const agreeBtn = screen.getByRole('button', { name: 'Agree' });
    const disagreeBtn = screen.getByRole('button', { name: 'Disagree' });
    expect(agreeBtn).toHaveAttribute('aria-pressed', 'false');
    expect(disagreeBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(disagreeBtn);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/sessions/sess-1/report/feedback',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ verdict: false, note: null }),
      }),
    );

    await waitFor(() => {
      expect(disagreeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByLabelText(/Note \(optional\)/i)).toBeInTheDocument();
      expect(screen.getByText('Recorded')).toBeInTheDocument();
    });

    expectNothingForbidden();
  });

  it('saves an optional note via Save note button and Ctrl+Enter', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          feedback: {
            reportId: 'rep-1',
            sessionId: 'sess-1',
            verdict: false,
            note: 'I explained replication lag in turn 2.',
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          feedback: {
            reportId: 'rep-1',
            sessionId: 'sess-1',
            verdict: false,
            note: 'I explained replication lag and failover.',
          },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ReportFeedback
        sessionId="sess-1"
        initialVerdict={false}
        initialNote={null}
      />,
    );

    const textarea = screen.getByLabelText(/Note \(optional\)/i);
    await user.type(textarea, 'I explained replication lag in turn 2.');
    await user.click(screen.getByRole('button', { name: 'Save note' }));

    await waitFor(() => {
      expect(screen.getByText('Note saved')).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/sessions/sess-1/report/feedback',
      expect.objectContaining({
        body: JSON.stringify({
          verdict: false,
          note: 'I explained replication lag in turn 2.',
        }),
      }),
    );

    await user.clear(textarea);
    await user.type(
      textarea,
      'I explained replication lag and failover.{Control>}{Enter}{/Control}',
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/sessions/sess-1/report/feedback',
      expect.objectContaining({
        body: JSON.stringify({
          verdict: false,
          note: 'I explained replication lag and failover.',
        }),
      }),
    );
  });

  it('preserves drafted note when switching from Disagree to Agree', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        feedback: {
          reportId: 'rep-1',
          sessionId: 'sess-1',
          verdict: true,
          note: 'Actually accurate on tradeoffs',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ReportFeedback
        sessionId="sess-1"
        initialVerdict={false}
        initialNote="Actually accurate on tradeoffs"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Agree' }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/sessions/sess-1/report/feedback',
      expect.objectContaining({
        body: JSON.stringify({
          verdict: true,
          note: 'Actually accurate on tradeoffs',
        }),
      }),
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Agree' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByLabelText(/Note \(optional\)/i)).toHaveValue(
        'Actually accurate on tradeoffs',
      );
    });
  });

  it('does not silently wipe an existing note when clicking the active thumb, but clears via Clear button', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        feedback: {
          reportId: 'rep-1',
          sessionId: 'sess-1',
          verdict: null,
          note: null,
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ReportFeedback
        sessionId="sess-1"
        initialVerdict={false}
        initialNote="Important context"
      />,
    );

    // Clicking active Disagree with an existing note should not clear
    await user.click(screen.getByRole('button', { name: 'Disagree' }));
    expect(fetchMock).not.toHaveBeenCalled();

    // Clicking Clear explicitly clears verdict and note
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/sessions/sess-1/report/feedback',
      expect.objectContaining({
        body: JSON.stringify({ verdict: null, note: null }),
      }),
    );

    await waitFor(() => {
      expect(
        screen.queryByLabelText(/Note \(optional\)/i),
      ).not.toBeInTheDocument();
      expect(screen.getByText('Cleared')).toBeInTheDocument();
    });
  });

  it('toggles active thumb off when note is empty', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        feedback: {
          reportId: 'rep-1',
          sessionId: 'sess-1',
          verdict: null,
          note: null,
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ReportFeedback
        sessionId="sess-1"
        initialVerdict={true}
        initialNote={null}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Agree' }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/sessions/sess-1/report/feedback',
      expect.objectContaining({
        body: JSON.stringify({ verdict: null, note: null }),
      }),
    );
  });

  it('reverts optimistic verdict and renders error alert on failure', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Report not found for this session' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ReportFeedback
        sessionId="sess-1"
        initialVerdict={null}
        initialNote={null}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Disagree' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Report not found for this session',
      );
      expect(screen.getByRole('button', { name: 'Disagree' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });
    expectNothingForbidden();
  });
});
