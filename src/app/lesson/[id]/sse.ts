import type { GradedTurnPayload, LessonTurnView } from '@/lib/tutor';

export type LessonFailureKind =
  'provider-unavailable' | 'quota-exhausted' | 'unusable-response';

export interface LessonFailure {
  kind: LessonFailureKind;
  retryable: boolean;
}

export function toLessonFailure(status: number): LessonFailure {
  if (status === 429) {
    return { kind: 'quota-exhausted', retryable: false };
  }
  if (status === 502) {
    return { kind: 'unusable-response', retryable: true };
  }
  return { kind: 'provider-unavailable', retryable: true };
}

export class LessonTurnFailed extends Error {
  readonly failure: LessonFailure;

  constructor(failure: LessonFailure) {
    super(failure.kind);
    this.name = 'LessonTurnFailed';
    this.failure = failure;
  }
}

export class LessonSessionOver extends Error {
  constructor() {
    super('lesson-session-over');
    this.name = 'LessonSessionOver';
  }
}

export interface LessonSseHandlers {
  onGrade?: (grade: GradedTurnPayload) => void;
  onDelta?: (text: string) => void;
}

function parseSseFrame(
  rawFrame: string,
): { event: string; data: string } | null {
  const lines = rawFrame.split(/\r?\n/);
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    const colonIndex = line.indexOf(':');
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
    let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      event = value;
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

export async function consumeLessonSseStream(
  stream: ReadableStream<Uint8Array>,
  handlers: LessonSseHandlers = {},
): Promise<LessonTurnView> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completedTurn: LessonTurnView | null = null;

  const processFrame = (rawFrame: string) => {
    const parsed = parseSseFrame(rawFrame);
    if (!parsed) return;

    let payload: unknown;
    try {
      payload = JSON.parse(parsed.data);
    } catch {
      throw new LessonTurnFailed(toLessonFailure(502));
    }

    if (parsed.event === 'grade') {
      handlers.onGrade?.(payload as GradedTurnPayload);
      return;
    }

    if (parsed.event === 'delta') {
      const delta = payload as { text?: unknown };
      if (typeof delta.text === 'string' && delta.text.length > 0) {
        handlers.onDelta?.(delta.text);
      }
      return;
    }

    if (parsed.event === 'done') {
      completedTurn = payload as LessonTurnView;
      return;
    }

    if (parsed.event === 'error') {
      const errPayload = payload as { status?: unknown };
      const status =
        typeof errPayload.status === 'number' ? errPayload.status : 503;
      if (status === 409) {
        throw new LessonSessionOver();
      }
      throw new LessonTurnFailed(toLessonFailure(status));
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        processFrame(frame);
      }
    }

    if (buffer.trim().length > 0) {
      processFrame(buffer);
    }
  } finally {
    reader.releaseLock();
  }

  if (!completedTurn) {
    throw new LessonTurnFailed(toLessonFailure(503));
  }

  return completedTurn;
}

export async function submitLessonTurnStream(opts: {
  sessionId: string;
  content: string;
  signal?: AbortSignal;
  onGrade?: (grade: GradedTurnPayload) => void;
  onDelta?: (text: string) => void;
}): Promise<LessonTurnView> {
  let response: Response;
  try {
    response = await fetch(`/api/lessons/${opts.sessionId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ content: opts.content }),
      signal: opts.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new LessonTurnFailed(toLessonFailure(503));
  }

  if (response.status === 409) {
    throw new LessonSessionOver();
  }

  if (!response.ok) {
    throw new LessonTurnFailed(toLessonFailure(response.status));
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const turn = (await response.json()) as LessonTurnView;
    if (turn.grade) {
      opts.onGrade?.(turn.grade);
    }
    return turn;
  }

  if (!response.body) {
    throw new LessonTurnFailed(toLessonFailure(503));
  }

  try {
    return await consumeLessonSseStream(response.body, {
      onGrade: opts.onGrade,
      onDelta: opts.onDelta,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    if (
      error instanceof LessonTurnFailed ||
      error instanceof LessonSessionOver
    ) {
      throw error;
    }
    throw new LessonTurnFailed(toLessonFailure(503));
  }
}
