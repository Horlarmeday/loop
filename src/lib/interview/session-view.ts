import { parseInterviewState } from './machine';
import type { SessionConfig } from '@/lib/session/types';

export type RoomStatus = 'ACTIVE' | 'COMPLETED' | 'FAILED' | 'EXPIRED';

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
  prompt: { id: string; content: string; isFollowUp: boolean } | null;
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
  state?: unknown;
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
    prompt: prompt
      ? {
          id: prompt.id,
          content: prompt.content,
          isFollowUp: isFollowUpPrompt(session.state),
        }
      : null,
    transcript,
  };
}

export interface TurnView {
  prompt: { content: string; isFollowUp: boolean } | null;
  isCompleted: boolean;
}

/**
 * Projects a completed turn into what the room may know.
 *
 * ! The same allow-list discipline as toRoomView, on the path that had none.
 * ! The turn response carried `phase` verbatim — the very value isFollowUp
 * ! exists to reduce to a boolean — plus running token counts and cost, which
 * ! are a spend readout the room has no business showing ([[adr-0005]]).
 */
export function toTurnView(result: {
  state: { phase: string };
  isCompleted: boolean;
  interviewerMessage: { content: string } | null;
}): TurnView {
  return {
    prompt: result.interviewerMessage
      ? {
          content: result.interviewerMessage.content,
          isFollowUp: result.state.phase === 'PROBING',
        }
      : null,
    isCompleted: result.isCompleted,
  };
}

/**
 * Whether the live prompt is a follow-up rather than a new question, so the
 * marker survives a reload.
 *
 * ! A boolean, derived server-side, and never the count it came from. probesCount
 * ! would tell the user how many probes a question has left and turnCount how far
 * ! through the session they are — both forbidden ([[adr-0005]]). "This is a
 * ! follow-up" carries no pace information: the user can already see that from
 * ! the question in front of them.
 */
function isFollowUpPrompt(rawState: unknown): boolean {
  return parseInterviewState(rawState)?.phase === 'PROBING';
}

/**
 * A session that died rather than finishing reads as FAILED, so the room can
 * tell an interrupted interview from a completed one (Pass 2 §7j). All endings
 * otherwise look identical — the reason is never surfaced.
 *
 * ! FAILED is not folded into EXPIRED. SessionStatus is ACTIVE | COMPLETED |
 * ! FAILED and there is no idle-timeout mechanism, so every session reaching
 * ! the non-active branch today died mid-turn. Mapping it to EXPIRED made the
 * ! room tell the user their session "closed after 30 minutes of silence" —
 * ! false in all three clauses, and it blamed the user for a fault the system
 * ! hit. EXPIRED stays reserved for a real expiry mechanism.
 */
function toRoomStatus(status: string): RoomStatus {
  if (status === 'ACTIVE') return 'ACTIVE';
  if (status === 'COMPLETED') return 'COMPLETED';
  if (status === 'ABANDONED') return 'EXPIRED';
  return 'FAILED';
}
