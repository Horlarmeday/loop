import type { SessionConfig } from '@/lib/session/types';

export type RoomStatus = 'ACTIVE' | 'COMPLETED' | 'EXPIRED';

export interface RoomTurn {
  id: string;
  role: 'INTERVIEWER' | 'YOU';
  content: string;
}

export interface RoomView {
  sessionId: string;
  status: RoomStatus;
  practice: boolean;
  context: { topic: string; style: string; length: string };
  prompt: { id: string; content: string } | null;
  transcript: RoomTurn[];
}

interface SourceMessage {
  id: string;
  role: string;
  content: string;
}

/**
 * Projects a persisted session into what the room may know.
 *
 * ! The counters live one property away from everything here, and anything
 * ! returned reaches the browser — as JSON from the route, or inside the RSC
 * ! payload when handed to a client component, where it is readable in page
 * ! source. turnCap, probeBudget, turnCount, probesCount, questionIndex and
 * ! difficulty must be neither visible nor inferable ([[adr-0005]]), so the
 * ! projection is allow-list shaped: new fields are opted in, never inherited.
 */
export function toRoomView(session: {
  id: string;
  status: string;
  practice: boolean;
  endedAt?: Date | null;
  config: SessionConfig;
  messages: SourceMessage[];
}): RoomView {
  const transcript: RoomTurn[] = session.messages
    .filter((m) => m.role === 'ASSISTANT' || m.role === 'USER')
    .map((m) => ({
      id: m.id,
      role: m.role === 'ASSISTANT' ? 'INTERVIEWER' : 'YOU',
      content: m.content,
    }));

  const prompt = [...transcript]
    .reverse()
    .find((t) => t.role === 'INTERVIEWER');

  return {
    sessionId: session.id,
    status: toRoomStatus(session.status),
    practice: session.practice,
    context: {
      topic: session.config.topic,
      style: session.config.style,
      length: session.config.length,
    },
    prompt: prompt ? { id: prompt.id, content: prompt.content } : null,
    transcript,
  };
}

/**
 * A session that died rather than finishing reads as expired, so the room can
 * tell an interrupted interview from a completed one (Pass 2 §7j). All endings
 * otherwise look identical — the reason is never surfaced.
 */
function toRoomStatus(status: string): RoomStatus {
  if (status === 'ACTIVE') return 'ACTIVE';
  if (status === 'COMPLETED') return 'COMPLETED';
  return 'EXPIRED';
}
