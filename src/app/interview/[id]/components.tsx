'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Banner } from '@/components/ui/banner';
import { Button, Shortcut } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/field';
import { PracticeMarker } from '@/components/ui/practice-marker';
import type { RoomTurn } from '@/lib/interview/session-view';
import { ListeningIndicator } from './listening-indicator';
import type { FailureKind, RoomFailure, RoomPhase } from './use-room';

export function RoomHeader({
  context,
  practice,
  transcriptOpen,
  onToggleTranscript,
  onEnd,
}: {
  context: ReactNode;
  practice: boolean;
  transcriptOpen: boolean;
  onToggleTranscript: () => void;
  onEnd: () => void;
}) {
  return (
    <header className="border-border-subtle flex min-h-16 items-center gap-3 border-b px-5 py-2 sm:gap-6 sm:px-12 lg:px-16">
      <span className="font-semibold tracking-tight">Loop</span>
      {practice ? <PracticeMarker /> : context}
      {/* The way out is present in every non-terminal state (Pass 2 §7f). */}
      <nav
        aria-label="Session actions"
        className="ml-auto flex items-center gap-1"
      >
        <Button
          variant={transcriptOpen ? 'secondary' : 'ghost'}
          aria-expanded={transcriptOpen}
          onClick={onToggleTranscript}
        >
          Transcript <Shortcut>T</Shortcut>
        </Button>
        <Button onClick={onEnd}>End</Button>
      </nav>
    </header>
  );
}

/**
 * The lit question — the one thing on screen with presence. Not a chat bubble,
 * no avatar, no name badge: a voice in a room (Pass 2 §6).
 */
export function Prompt({
  content,
  isFollowUp,
}: {
  content: string;
  isFollowUp: boolean;
}) {
  return (
    // ! Not a live region. Prompt and WaitingIndicator are siblings that Stage
    // ! unmounts and remounts as the phase changes, and a region that does not
    // ! exist when the content changes never announces — assistive tech watches
    // ! regions already in the tree. Room owns one persistent region instead.
    // ! --graphite-*, not --color-*. Tailwind's @theme inline substitutes the
    // ! private names into utilities, so those follow a [data-theme] subtree,
    // ! but the public --color-* properties are emitted on :root only. A hand
    // ! written var(--color-…) here reads the document palette, which rendered
    // ! a white panel with near-white text inside the dark room.
    <section className="border-accent bg-[color-mix(in_srgb,var(--graphite-bg-raised)_82%,var(--graphite-accent-subtle))] border-t p-7 sm:p-10 lg:p-14">
      {isFollowUp ? (
        <span className="text-text-tertiary mb-4 block font-mono text-[10px] leading-4 font-semibold tracking-[0.06em] uppercase">
          Follow-up
        </span>
      ) : null}
      <blockquote className="max-w-[31ch] text-[clamp(1.75rem,4.4vw,3.25rem)] leading-[1.22] font-[520] tracking-[-0.035em]">
        {content}
      </blockquote>
    </section>
  );
}

export function Composer({
  draft,
  disabled,
  onDraftChange,
  onSubmit,
}: {
  draft: string;
  disabled?: boolean;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="mx-auto w-full max-w-[63rem] px-5 pb-6 sm:px-12 sm:pb-10 lg:px-16"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      onKeyDown={(event) => {
        // ⌘↵ / Ctrl+↵ submits from inside the textarea, where Enter is a newline.
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
          event.preventDefault();
          onSubmit();
        }
      }}
    >
      <Field label="Your answer">
        {({ id }) => (
          <Textarea
            id={id}
            name="answer"
            value={draft}
            disabled={disabled}
            onChange={(event) => onDraftChange(event.target.value)}
            className={draft.length > 0 ? 'min-h-[17rem]' : 'min-h-[7.5rem]'}
          />
        )}
      </Field>
      <div className="mt-3 flex items-center">
        <Button
          type="submit"
          variant="primary"
          className="ml-auto"
          disabled={disabled || draft.trim().length === 0}
        >
          Submit <Shortcut>⌘ ↵</Shortcut>
        </Button>
      </div>
    </form>
  );
}

/**
 * System state, never judgement: it says the room is working, not that the
 * interviewer is weighing a weak answer (Pass 2 §7c).
 */
export function WaitingIndicator() {
  return (
    // ! Announced through Room's persistent region, not here — see Prompt.
    <div className="text-text-secondary grid justify-items-center gap-5 text-center text-[13px]">
      <Activity />
      <span>Interviewer is responding</span>
    </div>
  );
}

function Activity() {
  return (
    <span
      aria-hidden="true"
      className="flex w-32 items-center justify-center gap-[5px]"
    >
      {[0, -0.25, -0.5, -0.75, -0.5, -0.25, 0].map((delay, index) => (
        <i
          key={index}
          className="bg-accent ease-instrument block h-0.5 w-3.5 motion-safe:animate-[room-pulse_1.4s_infinite_alternate] motion-reduce:opacity-70"
          style={{ animationDelay: `${delay}s` }}
        />
      ))}
    </span>
  );
}

/**
 * A reference beside the live question, not the room's new centre of gravity.
 * The prompt and composer stay reachable while it is open (Pass 2 §4).
 */
export function TranscriptPanel({
  turns,
  onClose,
}: {
  turns: RoomTurn[];
  onClose: () => void;
}) {
  return (
    <aside
      aria-label="Interview transcript reference"
      className="border-border-default max-h-[min(56vh,32.5rem)] overflow-y-auto border-l"
    >
      <header className="border-border-subtle bg-background-base sticky top-0 flex items-center gap-3 border-b pb-3.5 pl-4 sm:pl-6">
        <div>
          <strong className="block text-[13px]">Transcript</strong>
          <span className="text-text-tertiary block text-[11px]">
            Reference
          </span>
        </div>
        <Button
          className="ml-auto"
          onClick={onClose}
          aria-label="Close transcript"
        >
          Close <Shortcut>Esc</Shortcut>
        </Button>
      </header>
      <dl className="m-0 pl-4 sm:pl-6">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className="border-border-subtle border-b py-4.5 last:border-b-0"
          >
            <dt className="text-text-tertiary mb-1.5 font-mono text-[10px] leading-[14px] font-semibold tracking-wide uppercase">
              {turn.role === 'INTERVIEWER' ? 'Interviewer' : 'You'}
            </dt>
            <dd className="text-text-secondary m-0 text-[15px] leading-[1.7]">
              {turn.content}
            </dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

export function EndSessionDialog({
  open,
  pending = false,
  failed = false,
  onDismiss,
  onConfirm,
}: {
  open: boolean;
  pending?: boolean;
  failed?: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onDismiss={onDismiss}
      title="End this session?"
      description={
        failed ? (
          // ! Never the server's message verbatim. The user needs to know the
          // ! interview is still running and their answers are intact.
          <span role="alert" className="text-danger">
            This session could not be ended. It is still running — try again, or
            keep working.
          </span>
        ) : (
          'This interview will be evaluated as partial and excluded from the readiness verdict.'
        )
      }
      actions={
        <>
          {/* Dismiss stays live while the end is in flight: a hung request
              must never trap the user in the dialog. */}
          <Button variant="secondary" data-autofocus onClick={onDismiss}>
            Keep working
          </Button>
          <Button variant="danger" disabled={pending} onClick={onConfirm}>
            {pending ? 'Ending…' : failed ? 'Try again' : 'End session'}
          </Button>
        </>
      }
    />
  );
}

// ! "Still here", never "saved". A failed turn is not persisted — the service
// ! rethrows before writing the candidate message — so the answer lives only in
// ! this tab. Telling the user it was saved invited them to leave and lose it,
// ! which the quota copy made worst by naming a wait of unknown length.
const FAILURE_COPY: Record<FailureKind, { title: string; detail: string }> = {
  'provider-unavailable': {
    title: 'The interviewer is temporarily unavailable.',
    detail: 'Your answer is still here. Retry now, or end this session.',
  },
  'quota-exhausted': {
    title: 'The interviewer cannot continue yet.',
    detail:
      'Your answer is still here, but only while this tab stays open. Retry once the usage limit resets.',
  },
  'unusable-response': {
    title: 'The interviewer did not produce a usable response.',
    detail: 'Your answer is still here. Retry to continue from here.',
  },
};

/**
 * A banner over a room that still has its question and its answer — never a
 * replacement screen, and never an echo of raw provider error text.
 */
export function FailureBanner({
  failure,
  onRetry,
  onEnd,
}: {
  failure: RoomFailure;
  onRetry: () => void;
  onEnd: () => void;
}) {
  const copy = FAILURE_COPY[failure.kind];

  return (
    <Banner
      title={copy.title}
      detail={copy.detail}
      actions={
        <>
          {failure.retryable ? (
            <Button variant="primary" onClick={onRetry}>
              Retry
            </Button>
          ) : (
            <Button variant="secondary" disabled>
              Retry later
            </Button>
          )}
          <Button variant="danger" onClick={onEnd}>
            End session
          </Button>
        </>
      }
    />
  );
}

/**
 * All endings look identical. No reason is given, because naming "we're out of
 * time" retroactively reveals the turn cap the user must never pace against
 * (Pass 2 §7g). Expiry is the one exception: it is a different event, not a
 * different ending, and must not read as a finished interview (§7j).
 */
export function TerminalState({
  phase,
  sessionId,
  onLeave,
  onViewReport,
  isVoice = false,
}: {
  phase: Extract<RoomPhase, 'complete' | 'failed' | 'expired'>;
  sessionId?: string;
  onLeave?: () => void;
  onViewReport?: () => void;
  isVoice?: boolean;
}) {
  if (phase === 'failed') {
    return (
      <section
        role="status"
        className="border-border-strong mx-auto w-full max-w-[40rem] border-t py-6"
      >
        <h1 className="text-[clamp(2rem,5vw,3rem)] leading-[1.18] font-[560] tracking-[-0.035em]">
          This session ended unexpectedly.
        </h1>
        {/* ! No cause is named. The fault was the system's, and the turn cap
            ! must stay invisible either way (Pass 2 §7g). */}
        <p className="text-text-secondary mt-3.5 text-lg leading-relaxed">
          The interview stopped before it finished and cannot be resumed. If you
          answered enough, it may still be evaluated as partial.
        </p>
        {onLeave ? (
          <div className="mt-7">
            <Button variant="primary" onClick={onLeave}>
              Return to Loop
            </Button>
          </div>
        ) : null}
      </section>
    );
  }

  if (phase === 'expired') {
    return (
      <section
        role="status"
        className="border-border-strong mx-auto w-full max-w-[40rem] border-t py-6"
      >
        <h1 className="text-[clamp(2rem,5vw,3rem)] leading-[1.18] font-[560] tracking-[-0.035em]">
          This session has expired.
        </h1>
        <p className="text-text-secondary mt-3.5 text-lg leading-relaxed">
          The room closed after 30 minutes of silence and cannot be resumed. If
          you answered enough, the interview may still be evaluated as partial.
        </p>
        {onLeave ? (
          <div className="mt-7">
            <Button variant="primary" onClick={onLeave}>
              Return to Loop
            </Button>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <CompletedTerminal
      sessionId={sessionId}
      isVoice={isVoice}
      onLeave={onLeave}
      onViewReport={onViewReport}
    />
  );
}

function CompletedTerminal({
  sessionId,
  isVoice,
  onLeave,
  onViewReport,
}: {
  sessionId?: string;
  isVoice: boolean;
  onLeave?: () => void;
  onViewReport?: () => void;
}) {
  const [reportReady, setReportReady] = useState(false);
  const [reportFailed, setReportFailed] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    let timeoutId: NodeJS.Timeout;
    let mounted = true;
    let pollCount = 0;
    const MAX_POLLS = 40;
    const controller = new AbortController();

    async function checkStatus() {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/report`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'COMPLETED') {
            if (mounted) setReportReady(true);
            return;
          }
          if (data.status === 'FAILED') {
            if (mounted) setReportFailed(true);
            return;
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        // Continue polling on transient fetch failure
      }

      pollCount++;
      if (pollCount >= MAX_POLLS) {
        if (mounted) setReportFailed(true);
        return;
      }

      if (mounted) {
        timeoutId = setTimeout(checkStatus, 3000);
      }
    }

    void checkStatus();
    return () => {
      mounted = false;
      controller.abort();
      clearTimeout(timeoutId);
    };
  }, [sessionId]);

  return (
    <section
      role="status"
      aria-live="polite"
      className="mx-auto w-full max-w-[40rem] text-center"
    >
      <h1 className="text-[clamp(2rem,5vw,3rem)] leading-[1.18] font-[560] tracking-[-0.035em]">
        This interview is complete.
      </h1>
      <p className="text-text-secondary mt-3.5 text-lg leading-relaxed">
        {reportReady
          ? 'Your report is ready to review.'
          : reportFailed
            ? 'Evaluation could not be completed.'
            : 'Your report is being prepared.'}
      </p>
      <div className="mt-8 flex justify-center">
        {reportReady ? (
          <span
            aria-hidden="true"
            className="border-accent text-accent grid size-8 place-items-center rounded border font-mono text-sm font-bold"
          >
            ✓
          </span>
        ) : reportFailed ? (
          <span
            aria-hidden="true"
            className="border-border-default text-text-tertiary grid size-8 place-items-center rounded border font-mono text-sm font-bold"
          >
            —
          </span>
        ) : isVoice ? (
          <ListeningIndicator state="holding" />
        ) : (
          <Activity />
        )}
      </div>

      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {reportReady && onViewReport ? (
          <Button variant="primary" onClick={onViewReport}>
            View report →
          </Button>
        ) : null}
        {onLeave ? (
          <Button
            variant={reportReady && onViewReport ? 'secondary' : 'primary'}
            onClick={onLeave}
          >
            Return to Loop
          </Button>
        ) : null}
      </div>
    </section>
  );
}
