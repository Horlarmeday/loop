export type SessionErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'NOT_ACTIVE'
  | 'NOT_RESUMABLE'
  | 'INVALID_MODE'
  | 'EMPTY_CONTENT'
  | 'UNKNOWN_TOPIC';

/**
 * Service-layer failures carry a code so route handlers map status from the
 * code rather than by matching on message prose.
 */
export class SessionError extends Error {
  readonly code: SessionErrorCode;

  constructor(code: SessionErrorCode, message: string) {
    super(message);
    this.name = 'SessionError';
    this.code = code;
  }
}
