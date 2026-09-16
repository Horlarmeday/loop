import type { ReactElement } from 'react';
import { Button, Shortcut } from '@/components/ui/button';
import { ListeningIndicator } from './listening-indicator';

export type VoiceStageState =
  | 'interviewer-speaking'
  | 'candidate-speaking'
  | 'deliberate-pause'
  | 'interrupted'
  | 'muted';

export interface VoiceStageProps {
  state: VoiceStageState;
  transcriptOpen?: boolean;
  onInterrupt?: () => void;
  onToggleMute?: () => void;
  onFinishAnswer?: () => void;
  className?: string;
}

export function VoiceStage({
  state,
  transcriptOpen = false,
  onInterrupt,
  onToggleMute,
  onFinishAnswer,
  className = '',
}: VoiceStageProps): ReactElement {
  const containerClasses = ['voice-stage', className].filter(Boolean).join(' ');

  if (state === 'interviewer-speaking') {
    return (
      <section
        className={containerClasses}
        aria-label="Interviewer is speaking"
        data-testid="voice-stage"
      >
        <ListeningIndicator state="playing" />
        <div className="voice-label">
          <strong>Interviewer speaking</strong>
          <span>Press I or Space to interrupt</span>
        </div>
        <div className="voice-controls">
          <Button
            variant="secondary"
            type="button"
            aria-label="Interrupt interviewer"
            onClick={onInterrupt}
          >
            Interrupt <Shortcut>I</Shortcut>
          </Button>
        </div>
      </section>
    );
  }

  if (state === 'candidate-speaking') {
    return (
      <section
        className={containerClasses}
        aria-label="Microphone is listening"
        data-testid="voice-stage"
      >
        <ListeningIndicator state="listening" />
        <div className="voice-label">
          <strong>Listening</strong>
          <span>
            {transcriptOpen
              ? 'Your microphone remains active'
              : 'Your microphone is active'}
          </span>
        </div>
        <div className="voice-controls">
          <Button
            variant="secondary"
            type="button"
            role="switch"
            aria-checked={false}
            aria-label="Mute microphone"
            onClick={onToggleMute}
          >
            Mute <Shortcut>M</Shortcut>
          </Button>
          <Button type="button" onClick={onFinishAnswer}>
            Finish answer
          </Button>
        </div>
      </section>
    );
  }

  if (state === 'muted') {
    return (
      <section
        className={containerClasses}
        aria-label="Microphone is muted"
        data-testid="voice-stage"
      >
        <ListeningIndicator state="muted" />
        <div className="voice-label">
          <strong>Microphone muted</strong>
          <span>Press Space or M to unmute</span>
        </div>
        <div className="voice-controls">
          <Button
            variant="primary"
            type="button"
            role="switch"
            aria-checked={true}
            aria-label="Unmute microphone"
            onClick={onToggleMute}
          >
            Unmute <Shortcut>M</Shortcut>
          </Button>
        </div>
      </section>
    );
  }

  if (state === 'deliberate-pause') {
    return (
      <section
        className={containerClasses}
        role="status"
        aria-live="polite"
        data-testid="voice-stage"
      >
        <ListeningIndicator state="holding" />
        <div className="voice-label">
          <strong>Response received</strong>
          <span>The room is holding</span>
        </div>
      </section>
    );
  }

  // 'interrupted'
  return (
    <section
      className={containerClasses}
      role="status"
      aria-live="polite"
      data-testid="voice-stage"
    >
      <ListeningIndicator state="interrupting" />
      <div className="voice-label">
        <strong>Listening</strong>
        <span>Interviewer playback stopped</span>
      </div>
      <div className="voice-controls">
        <Button
          variant="secondary"
          type="button"
          role="switch"
          aria-checked={false}
          aria-label="Mute microphone"
          onClick={onToggleMute}
        >
          Mute <Shortcut>M</Shortcut>
        </Button>
        <Button type="button" onClick={onFinishAnswer}>
          Finish answer
        </Button>
      </div>
    </section>
  );
}
