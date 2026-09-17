import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveRoom } from './live-room';
import type { RoomView } from '@/lib/interview/session-view';
import type { VoiceSession } from '@/lib/voice';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const mockVoiceSession = {
  connect: vi.fn().mockResolvedValue(undefined),
  sendAudio: vi.fn(),
  sendText: vi.fn(),
  interrupt: vi.fn(),
  close: vi.fn().mockResolvedValue(undefined),
  getMetrics: vi.fn().mockReturnValue({
    turnLatenciesMs: [],
    p50LatencyMs: null,
    turnCount: 0,
    degradedToText: false,
  }),
};

vi.mock('@/lib/voice', () => ({
  createVoiceSession: vi.fn().mockImplementation(() => mockVoiceSession),
}));

const view: RoomView = {
  sessionId: 'session-1',
  status: 'ACTIVE',
  practice: false,
  context: { topic: 'system-design', style: 'startup', length: 'quick' },
  prompt: {
    id: 'm1',
    content: 'Design cache invalidation across distributed caches.',
    isFollowUp: false,
  },
  transcript: [
    {
      id: 'm1',
      role: 'INTERVIEWER',
      content: 'Design cache invalidation across distributed caches.',
    },
  ],
};

function jsonResponse(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockVoiceSession.close.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ! Through LiveRoom rather than Room: Room's own tests inject the error object
// ! directly, which would keep passing even if the status were mapped wrongly
// ! here. This is the seam that turns an HTTP status into the room's behaviour.
describe('LiveRoom — mapping HTTP status onto the room', () => {
  it('treats a 409 from the turn route as the interview being over', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse(409, { error: 'Session is not accepting answers' }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<LiveRoom initialMode="text" view={view} />);

    await userEvent.type(screen.getByLabelText('Your answer'), 'An answer.');
    await userEvent.click(screen.getByRole('button', { name: /Submit/ }));

    await waitFor(() =>
      expect(
        screen.getByText('This interview is complete.'),
      ).toBeInTheDocument(),
    );

    // Never the retryable provider banner the 503 fallback used to produce.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/temporarily unavailable/i);
    const messageCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/messages'),
    );
    expect(messageCalls).toHaveLength(1);
  });

  it('still shows a retryable banner when the provider is genuinely down', async () => {
    // The 409 handling must not swallow the failures it sits next to.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(503)));

    render(<LiveRoom initialMode="text" view={view} />);

    await userEvent.type(screen.getByLabelText('Your answer'), 'An answer.');
    await userEvent.click(screen.getByRole('button', { name: /Submit/ }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(
      screen.queryByText('This interview is complete.'),
    ).not.toBeInTheDocument();
  });

  it('treats a 409 from the end route as the end having already happened', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(409)));

    render(<LiveRoom initialMode="text" view={view} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    await waitFor(() =>
      expect(
        screen.getByText('This interview is complete.'),
      ).toBeInTheDocument(),
    );
    expect(document.body.textContent).not.toMatch(/still running/i);
  });

  it('keeps the room live when the end fails for any other reason', async () => {
    // A 500 is not evidence the session ended, so the room must stay running.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(500)));

    render(<LiveRoom initialMode="text" view={view} />);

    await userEvent.click(screen.getByRole('button', { name: 'End' }));
    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /could not be ended\. It is still running/i,
      ),
    );
    expect(
      screen.queryByText('This interview is complete.'),
    ).not.toBeInTheDocument();
  });

  // TerminalState has always rendered this button behind an optional onLeave
  // that nothing passed, so every ending was a dead end.
  it('offers a way out of a finished interview', async () => {
    render(<LiveRoom view={{ ...view, status: 'COMPLETED' }} />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Return to Loop' }),
    );

    expect(push).toHaveBeenCalledWith('/');
  });

  it('navigates to report when report is ready and user clicks View report', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('/report')) {
          return Promise.resolve(jsonResponse(200, { status: 'COMPLETED' }));
        }
        return Promise.resolve(jsonResponse(200));
      }),
    );

    render(<LiveRoom view={{ ...view, status: 'COMPLETED' }} />);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /View report →/i }),
      ).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole('button', { name: /View report →/i }),
    );

    expect(push).toHaveBeenCalledWith('/interview/session-1/report');
  });

  it('displays failure message and stops polling when report job fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('/report')) {
          return Promise.resolve(jsonResponse(200, { status: 'FAILED' }));
        }
        return Promise.resolve(jsonResponse(200));
      }),
    );

    render(<LiveRoom view={{ ...view, status: 'COMPLETED' }} />);

    await waitFor(() => {
      expect(
        screen.getByText('Evaluation could not be completed.'),
      ).toBeInTheDocument();
    });

    expect(
      screen.queryByRole('button', { name: /View report →/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Return to Loop' }),
    ).toBeInTheDocument();
  });

  it('offers the same way out of a session that ended unexpectedly', async () => {
    render(<LiveRoom view={{ ...view, status: 'FAILED' }} />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Return to Loop' }),
    );

    expect(push).toHaveBeenCalledWith('/');
  });

  describe('LiveRoom Voice Integration', () => {
    it('initializes in voice mode by default, queries voice route, and connects voice session', async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/voice')) {
          return Promise.resolve(
            jsonResponse(200, {
              sessionId: 'session-1',
              systemPrompt: 'You are an interviewer',
              voice: 'Puck',
              apiKey: 'test-key',
            }),
          );
        }
        return Promise.resolve(jsonResponse(200, {}));
      });
      vi.stubGlobal('fetch', fetchMock);

      const { unmount } = render(
        <LiveRoom
          view={view}
          injectedVoiceSession={mockVoiceSession as unknown as VoiceSession}
        />,
      );

      expect(screen.getByTestId('voice-stage')).toBeInTheDocument();
      expect(screen.getByTestId('listening-indicator')).toBeInTheDocument();

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/sessions/session-1/voice',
          expect.objectContaining({ method: 'POST' }),
        );
        expect(mockVoiceSession.connect).toHaveBeenCalledWith(
          expect.objectContaining({
            sessionId: 'session-1',
            systemPrompt: 'You are an interviewer',
            voice: 'Puck',
            apiKey: 'test-key',
          }),
        );
      });

      unmount();
      expect(mockVoiceSession.close).toHaveBeenCalled();
    });
  });
});
