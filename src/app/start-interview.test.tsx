import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartInterview } from './start-interview';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

/** Anything implying difficulty, performance, or the shape of the session. */
const FORBIDDEN = [
  /\bdifficulty\b/i,
  /\bhard mode\b/i,
  /\blevel\b/i,
  /\bscore\b/i,
  /\bverdict\b(?!.*Excluded)/i,
  /\bstreak\b/i,
  /\bproficiency\b/i,
  /\bready to\b/i,
  /you've got this/i,
  /\d+\s*(min|minutes|questions)/i,
  /\bturn\s*\d/i,
  /\bsession id\b/i,
  /\btokens?\b/i,
  /\bcost\b(?!.*unchanged)/i,
];

function expectNothingForbidden() {
  const text = document.body.textContent ?? '';
  for (const pattern of FORBIDDEN) {
    expect(text).not.toMatch(pattern);
  }
  expect(document.querySelector('progress')).toBeNull();
  expect(document.querySelector('meter')).toBeNull();
  expect(document.querySelector('[role="progressbar"]')).toBeNull();
  expect(document.querySelector('input[type="range"]')).toBeNull();
}

function created(sessionId = 'session-1') {
  return {
    ok: true,
    status: 201,
    json: async () => ({ sessionId }),
  } as Response;
}

function failed(status: number, body: unknown = {}) {
  return {
    ok: false,
    status,
    json: async () => body,
  } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  push.mockClear();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function body() {
  return JSON.parse(fetchMock.mock.calls[0][1].body as string);
}

describe('StartInterview', () => {
  it('offers topic, style, length and practice — and nothing about difficulty', () => {
    render(<StartInterview hasSessions />);

    expect(screen.getByRole('group', { name: 'Topic' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Style' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Length' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();

    // Assert the screen rendered before asserting what is absent — "nothing
    // forbidden appears" is vacuously true of a blank page.
    expect(
      screen.getByRole('radio', { name: /System design/ }),
    ).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('is answerable in one keypress, and posts ids rather than labels', async () => {
    fetchMock.mockResolvedValue(created());
    render(<StartInterview hasSessions />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Start interview' }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(body()).toEqual({
      topic: 'system-design',
      style: 'big tech',
      length: 'standard',
      practice: false,
    });
  });

  // The schema is .strict(): a stray key is a 400, and difficulty is the one
  // key whose presence would contradict [[adr-0009]].
  it('never sends a difficulty key', async () => {
    fetchMock.mockResolvedValue(created());
    render(<StartInterview hasSessions />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Start interview' }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(Object.keys(body()).sort()).toEqual([
      'length',
      'practice',
      'style',
      'topic',
    ]);
  });

  it('sends the choices the user actually made', async () => {
    fetchMock.mockResolvedValue(created());
    render(<StartInterview hasSessions />);

    await userEvent.click(screen.getByRole('radio', { name: /Postgres/ }));
    await userEvent.click(screen.getByRole('radio', { name: /Tough/ }));
    await userEvent.click(screen.getByRole('radio', { name: /Deep/ }));
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(
      screen.getByRole('button', { name: 'Start interview' }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(body()).toEqual({
      topic: 'postgres',
      style: 'tough',
      length: 'deep',
      practice: true,
    });
  });

  it('lands in the room on success', async () => {
    fetchMock.mockResolvedValue(created('abc123'));
    render(<StartInterview hasSessions />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Start interview' }),
    );

    await waitFor(() => expect(push).toHaveBeenCalledWith('/interview/abc123'));
  });

  it('keeps every selection when creation fails, and offers a retry', async () => {
    fetchMock.mockResolvedValue(failed(503));
    render(<StartInterview hasSessions />);

    await userEvent.click(screen.getByRole('radio', { name: /Node\.js/ }));
    await userEvent.click(screen.getByRole('radio', { name: /Startup/ }));
    await userEvent.click(screen.getByRole('radio', { name: /Quick/ }));
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(
      screen.getByRole('button', { name: 'Start interview' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not be created/i,
    );
    expect(push).not.toHaveBeenCalled();

    // The four choices are the thing the user would hate to lose.
    expect(screen.getByRole('radio', { name: /Node\.js/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Startup/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Quick/ })).toBeChecked();
    expect(screen.getByRole('checkbox')).toBeChecked();

    fetchMock.mockResolvedValue(created('after-retry'));
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/interview/after-retry'),
    );
    expect(body()).toEqual({
      topic: 'nodejs',
      style: 'startup',
      length: 'quick',
      practice: true,
    });
  });

  it('says an exhausted quota cannot start yet, without echoing the server', async () => {
    fetchMock.mockResolvedValue(
      failed(429, { error: 'Model quota exhausted, retry later' }),
    );
    render(<StartInterview hasSessions />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Start interview' }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/cannot start yet/i);
    expect(alert).toHaveTextContent(/usage limit resets/i);
  });

  it('never renders raw error text from the server', async () => {
    fetchMock.mockResolvedValue(
      failed(500, {
        error: 'PrismaClientKnownRequestError: connect ECONNREFUSED 5432',
      }),
    );
    render(<StartInterview hasSessions />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Start interview' }),
    );

    await screen.findByRole('alert');
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/Prisma/);
    expect(text).not.toMatch(/ECONNREFUSED/);
    expect(text).not.toMatch(/5432/);
  });

  it('does not create a second session while one is in flight', async () => {
    fetchMock.mockImplementation(
      () => new Promise(() => {}) as Promise<Response>,
    );
    render(<StartInterview hasSessions />);

    const button = screen.getByRole('button', { name: 'Start interview' });
    await userEvent.click(button);

    expect(
      await screen.findByRole('button', { name: /Starting interview/ }),
    ).toBeDisabled();
    await userEvent.keyboard('{Enter}');

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('names the practice cost, and associates it with the control', () => {
    render(<StartInterview hasSessions />);

    const checkbox = screen.getByRole('checkbox');
    const describedBy = checkbox.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)).toHaveTextContent(
      'Excluded from the Readiness Verdict',
    );
  });

  it('pairs every control with a label', () => {
    render(<StartInterview hasSessions />);

    for (const control of screen.getAllByRole('radio')) {
      expect(control).toHaveAccessibleName();
    }
    expect(screen.getByRole('checkbox')).toHaveAccessibleName();
  });

  it('says so on the very first run, without encouragement', () => {
    render(<StartInterview hasSessions={false} />);

    expect(screen.getByText('No interviews yet.')).toBeInTheDocument();
    expectNothingForbidden();
  });

  it('says nothing about history once an interview exists', () => {
    render(<StartInterview hasSessions />);

    expect(screen.queryByText('No interviews yet.')).not.toBeInTheDocument();
  });
});
