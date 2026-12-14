'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { MAX_FEEDBACK_NOTE_LENGTH } from '@/lib/report/feedback-schema';

export interface ReportFeedbackProps {
  sessionId: string;
  initialVerdict: boolean | null;
  initialNote: string | null;
}

export function ReportFeedback({
  sessionId,
  initialVerdict,
  initialNote,
}: ReportFeedbackProps) {
  const [verdict, setVerdict] = useState<boolean | null>(initialVerdict);
  const [savedNote, setSavedNote] = useState<string>(initialNote ?? '');
  const [noteDraft, setNoteDraft] = useState<string>(initialNote ?? '');
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  async function persistFeedback(
    nextVerdict: boolean | null,
    nextNote: string | null,
    successLabel: string,
  ) {
    const seq = ++requestSeqRef.current;
    const prevVerdict = verdict;
    const prevSavedNote = savedNote;
    const prevDraft = noteDraft;

    setError(null);
    setSaving(true);
    setStatusMessage('Saving…');
    setVerdict(nextVerdict);
    if (nextVerdict === null) {
      setNoteDraft('');
      setSavedNote('');
    }

    try {
      const response = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/report/feedback`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            verdict: nextVerdict,
            note: nextVerdict === null ? null : nextNote,
          }),
        },
      );

      const payload = await response.json().catch(() => null);
      if (seq !== requestSeqRef.current) {
        return;
      }

      if (!response.ok || !payload?.feedback) {
        const message =
          payload && typeof payload.error === 'string'
            ? payload.error
            : 'Unable to save report feedback.';
        setVerdict(prevVerdict);
        setSavedNote(prevSavedNote);
        setNoteDraft(prevDraft);
        setStatusMessage('');
        setError(message);
        return;
      }

      const persistedVerdict: boolean | null =
        typeof payload.feedback.verdict === 'boolean'
          ? payload.feedback.verdict
          : null;
      const persistedNote: string =
        typeof payload.feedback.note === 'string' ? payload.feedback.note : '';

      setVerdict(persistedVerdict);
      setSavedNote(persistedNote);
      setNoteDraft(persistedNote);
      setStatusMessage(successLabel);
    } catch {
      if (seq !== requestSeqRef.current) {
        return;
      }
      setVerdict(prevVerdict);
      setSavedNote(prevSavedNote);
      setNoteDraft(prevDraft);
      setStatusMessage('');
      setError('Network error while saving report feedback.');
    } finally {
      if (seq === requestSeqRef.current) {
        setSaving(false);
      }
    }
  }

  function handleThumbClick(target: boolean) {
    const trimmedDraft = noteDraft.trim();
    const hasExistingNote =
      savedNote.trim().length > 0 || trimmedDraft.length > 0;

    if (verdict === target) {
      if (hasExistingNote) {
        return;
      }
      void persistFeedback(null, null, 'Cleared');
      return;
    }

    const noteToSend = trimmedDraft.length > 0 ? trimmedDraft : null;
    void persistFeedback(target, noteToSend, 'Recorded');
  }

  function handleSaveNote() {
    if (verdict === null) return;
    const trimmedDraft = noteDraft.trim();
    if (trimmedDraft === savedNote) return;
    void persistFeedback(
      verdict,
      trimmedDraft.length > 0 ? trimmedDraft : null,
      'Note saved',
    );
  }

  function handleClear() {
    void persistFeedback(null, null, 'Cleared');
  }

  function handleNoteKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      handleSaveNote();
    }
  }

  const trimmedDraft = noteDraft.trim();
  const isNoteDirty = trimmedDraft !== savedNote;

  return (
    <section
      aria-labelledby="feedback-heading"
      className="border-border-default mb-12 border-y py-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <span
            id="feedback-heading"
            className="text-text-tertiary mb-1 block font-mono text-[10px] leading-4 font-semibold tracking-wider uppercase"
          >
            Evaluator judgement
          </span>
          <p className="text-text-secondary m-0 text-[13px] leading-snug">
            Did this report accurately evaluate your answers?
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={verdict === true}
            onClick={() => handleThumbClick(true)}
            className={[
              'inline-flex min-h-11 items-center gap-2 rounded-[var(--radius)] border px-3.5 py-2 text-[13px] font-semibold transition-colors',
              'focus-visible:outline-focus focus-visible:outline-2 focus-visible:outline-offset-2',
              verdict === true
                ? 'border-accent bg-accent-subtle text-accent'
                : 'border-border-default bg-background-raised text-text-secondary hover:border-border-strong hover:text-text-primary',
            ].join(' ')}
          >
            <ThumbUpIcon />
            <span>Agree</span>
          </button>

          <button
            type="button"
            aria-pressed={verdict === false}
            onClick={() => handleThumbClick(false)}
            className={[
              'inline-flex min-h-11 items-center gap-2 rounded-[var(--radius)] border px-3.5 py-2 text-[13px] font-semibold transition-colors',
              'focus-visible:outline-focus focus-visible:outline-2 focus-visible:outline-offset-2',
              verdict === false
                ? 'border-danger/50 bg-danger-subtle text-danger'
                : 'border-border-default bg-background-raised text-text-secondary hover:border-border-strong hover:text-text-primary',
            ].join(' ')}
          >
            <ThumbDownIcon />
            <span>Disagree</span>
          </button>
        </div>
      </div>

      {verdict === null && (
        <div className="mt-3 flex items-center justify-between gap-4">
          <span
            aria-live="polite"
            className="text-text-tertiary font-mono text-[11px]"
          >
            {statusMessage}
          </span>
          <Link
            href="/feedback"
            className="text-text-tertiary hover:text-text-primary font-mono text-[11px] font-semibold no-underline transition-colors"
          >
            View feedback set →
          </Link>
        </div>
      )}

      {verdict !== null && (
        <div className="border-border-subtle mt-4 border-t pt-4">
          <Field label="Note (optional)">
            {({ id }) => (
              <Textarea
                id={id}
                rows={2}
                maxLength={MAX_FEEDBACK_NOTE_LENGTH}
                value={noteDraft}
                onChange={(e) => {
                  setError(null);
                  setStatusMessage('');
                  setNoteDraft(e.target.value);
                }}
                onKeyDown={handleNoteKeyDown}
                placeholder={
                  verdict === false
                    ? 'What did the evaluator miss or misjudge?'
                    : 'Optional note for future rubric tuning'
                }
                className="text-[13px] p-3"
              />
            )}
          </Field>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="compact"
                disabled={!isNoteDirty || saving}
                onClick={handleSaveNote}
              >
                Save note
              </Button>
              <Button
                variant="ghost"
                size="compact"
                disabled={saving}
                onClick={handleClear}
              >
                Clear
              </Button>
              <span
                aria-live="polite"
                className="text-text-tertiary ml-1 font-mono text-[11px]"
              >
                {statusMessage}
              </span>
            </div>

            <Link
              href="/feedback"
              className="text-text-tertiary hover:text-text-primary font-mono text-[11px] font-semibold no-underline transition-colors"
            >
              View feedback set →
            </Link>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border-danger/30 bg-danger-subtle text-danger mt-3 rounded-[var(--radius)] border px-3 py-2 text-xs font-medium"
        >
          {error}
        </div>
      )}
    </section>
  );
}

function ThumbUpIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5.5 7.5V13.5H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h2.5Z" />
      <path d="M5.5 7.5 7.7 2.8A1.2 1.2 0 0 1 8.8 2a1.4 1.4 0 0 1 1.4 1.4V6h2.4a1.3 1.3 0 0 1 1.3 1.5l-.8 4.6a1.5 1.5 0 0 1-1.5 1.4H5.5" />
    </svg>
  );
}

function ThumbDownIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5.5 8.5V2.5H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5Z" />
      <path d="M5.5 8.5 7.7 13.2A1.2 1.2 0 0 0 8.8 14a1.4 1.4 0 0 0 1.4-1.4V10h2.4a1.3 1.3 0 0 0 1.3-1.5l-.8-4.6a1.5 1.5 0 0 0-1.5-1.4H5.5" />
    </svg>
  );
}
