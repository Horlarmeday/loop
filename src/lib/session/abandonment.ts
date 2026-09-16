/**
 * Abandonment detection logic for interview sessions ([[adr-0010]]).
 *
 * Pure functions — no I/O, no Prisma dependency. All timeout windows and
 * thresholds are named constants, testable and greppable.
 */

/** Voice sessions: 3 minutes from transport loss. */
export const VOICE_ABANDONMENT_WINDOW_MS = 3 * 60 * 1000;

/** Text sessions: 30 minutes from last message. */
export const TEXT_ABANDONMENT_WINDOW_MS = 30 * 60 * 1000;

/** Minimum substantive answers required for partial evaluation. */
export const MIN_SUBSTANTIVE_ANSWERS = 3;

/**
 * Minimum character length for a substantive answer.
 *
 * ! "Substantive" needs a real definition ([[adr-0010]]). A message count alone
 * ! is trivially met by three one-word replies. The character floor catches that
 * ! edge case: roughly one sentence of reasoning, enough to carry signal.
 */
export const MIN_SUBSTANTIVE_LENGTH = 50;

/**
 * Determines whether a single candidate answer qualifies as "substantive."
 *
 * An answer is substantive if:
 * - It triggered a valid state machine transition (ASKING → ANSWERED, or reply
 *   to a PROBING turn) — meaning the interviewer accepted it as an answer, AND
 * - It meets the character-length floor (≥ 50 trimmed characters).
 *
 * When used in fallback mode (counting from raw messages without state machine
 * context), `validTransition` defaults to `true` and only the length check
 * applies.
 */
export function isSubstantiveAnswer(
  content: string,
  validTransition: boolean = true,
): boolean {
  if (!validTransition) {
    return false;
  }
  return content.trim().length >= MIN_SUBSTANTIVE_LENGTH;
}

/**
 * Counts substantive answers in a session.
 *
 * Primary: uses the persisted `answerCount` from the state machine (counts
 * answers that triggered valid transitions). Cross-checks against the
 * character-length floor by counting messages that meet the length threshold.
 *
 * Fallback: if state is null or missing `answerCount`, counts USER messages
 * that meet the length threshold directly.
 */
export function countSubstantiveAnswers(opts: {
  stateAnswerCount?: number | null;
  messages: Array<{ role: string; content: string }>;
}): number {
  const { stateAnswerCount, messages } = opts;

  // Count messages meeting the character-length floor
  const lengthQualified = messages.filter(
    (m) =>
      m.role === 'USER' &&
      m.content.trim().length >= MIN_SUBSTANTIVE_LENGTH,
  ).length;

  if (stateAnswerCount != null) {
    // ! The state machine's answerCount counts valid transitions. The length
    // ! floor is the backup: take the minimum of the two to ensure both the
    // ! transition signal and the content signal agree. A session with 5 valid
    // ! transitions but only 2 long answers has 2 substantive answers.
    return Math.min(stateAnswerCount, lengthQualified);
  }

  // Fallback: no state available, use length-qualified count only
  return lengthQualified;
}

export type SessionMode = 'TEXT' | 'VOICE';

export interface AbandonmentCheckInput {
  status: string;
  mode: SessionMode;
  transportLostAt: Date | null;
  lastMessageAt: Date | null;
  startedAt?: Date | null;
  updatedAt?: Date | null;
}

export interface AbandonmentResult {
  abandoned: boolean;
  resumable: boolean;
}

/**
 * Determines whether a session should be marked abandoned and whether it is
 * resumable.
 *
 * Only ACTIVE sessions can be abandoned. The timeout window depends on mode:
 * - Voice: 3 minutes from `transportLostAt` (transport loss timestamp). If
 *   no transport loss was recorded (e.g. browser crash/ungraceful exit),
 *   falls back to the 30-minute silence window.
 * - Text: 30 minutes from `lastMessageAt` (or `startedAt` / `updatedAt` for 0-message sessions).
 *
 * Resumability: voice sessions are always resumable when abandoned (within the
 * window, walk-aways and drops are indistinguishable — [[adr-0010]] §4).
 * Text sessions are never resumable.
 */
export function isSessionAbandoned(
  session: AbandonmentCheckInput,
  now: Date = new Date(),
): AbandonmentResult {
  const NOT_ABANDONED: AbandonmentResult = {
    abandoned: false,
    resumable: false,
  };

  if (session.status !== 'ACTIVE') {
    return NOT_ABANDONED;
  }

  if (session.mode === 'VOICE') {
    if (session.transportLostAt) {
      const elapsed = now.getTime() - session.transportLostAt.getTime();
      if (elapsed >= VOICE_ABANDONMENT_WINDOW_MS) {
        return { abandoned: true, resumable: true };
      }
      return NOT_ABANDONED;
    }

    // Voice fallback: no transportLostAt recorded (e.g. abrupt crash or ungraceful exit).
    // Measure silence against text window from lastMessageAt or startedAt/updatedAt.
    const voiceRef =
      session.lastMessageAt ?? session.startedAt ?? session.updatedAt;
    if (voiceRef) {
      const elapsed = now.getTime() - voiceRef.getTime();
      if (elapsed >= TEXT_ABANDONMENT_WINDOW_MS) {
        return { abandoned: true, resumable: true };
      }
    }

    return NOT_ABANDONED;
  }

  // Text mode: silence-based detection. Fall back to startedAt / updatedAt for 0-message sessions.
  const textRef =
    session.lastMessageAt ?? session.startedAt ?? session.updatedAt;
  if (!textRef) {
    return NOT_ABANDONED;
  }

  const elapsed = now.getTime() - textRef.getTime();
  if (elapsed >= TEXT_ABANDONMENT_WINDOW_MS) {
    return { abandoned: true, resumable: false };
  }

  return NOT_ABANDONED;
}
