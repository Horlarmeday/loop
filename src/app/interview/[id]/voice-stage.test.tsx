import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VoiceStage } from './voice-stage';

describe('VoiceStage Component (Tier-1 Tests)', () => {
  it('renders interviewer-speaking state correctly and handles interrupt click', () => {
    const onInterrupt = vi.fn();
    render(
      <VoiceStage state="interviewer-speaking" onInterrupt={onInterrupt} />,
    );

    const section = screen.getByTestId('voice-stage');
    expect(section).toHaveAttribute('aria-label', 'Interviewer is speaking');
    expect(screen.getByText('Interviewer speaking')).toBeInTheDocument();
    expect(
      screen.getByText('Press I or Space to interrupt'),
    ).toBeInTheDocument();

    const interruptBtn = screen.getByRole('button', {
      name: /interrupt interviewer/i,
    });
    expect(interruptBtn).toBeInTheDocument();
    fireEvent.click(interruptBtn);
    expect(onInterrupt).toHaveBeenCalledTimes(1);
  });

  it('renders candidate-speaking state and handles mute and finish answer clicks', () => {
    const onToggleMute = vi.fn();
    const onFinishAnswer = vi.fn();
    render(
      <VoiceStage
        state="candidate-speaking"
        onToggleMute={onToggleMute}
        onFinishAnswer={onFinishAnswer}
      />,
    );

    const section = screen.getByTestId('voice-stage');
    expect(section).toHaveAttribute('aria-label', 'Microphone is listening');
    expect(screen.getByText('Listening')).toBeInTheDocument();
    expect(screen.getByText('Your microphone is active')).toBeInTheDocument();

    const muteBtn = screen.getByRole('switch', { name: /mute microphone/i });
    expect(muteBtn).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(muteBtn);
    expect(onToggleMute).toHaveBeenCalledTimes(1);

    const finishBtn = screen.getByRole('button', { name: /finish answer/i });
    fireEvent.click(finishBtn);
    expect(onFinishAnswer).toHaveBeenCalledTimes(1);
  });

  it('displays "Your microphone remains active" when transcript is open', () => {
    render(<VoiceStage state="candidate-speaking" transcriptOpen={true} />);

    expect(
      screen.getByText('Your microphone remains active'),
    ).toBeInTheDocument();
  });

  it('renders muted state with switch pressed', () => {
    const onToggleMute = vi.fn();
    render(<VoiceStage state="muted" onToggleMute={onToggleMute} />);

    const section = screen.getByTestId('voice-stage');
    expect(section).toHaveAttribute('aria-label', 'Microphone is muted');
    expect(screen.getByText('Microphone muted')).toBeInTheDocument();
    expect(screen.getByText('Press Space or M to unmute')).toBeInTheDocument();

    const unmuteBtn = screen.getByRole('switch', {
      name: /unmute microphone/i,
    });
    expect(unmuteBtn).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(unmuteBtn);
    expect(onToggleMute).toHaveBeenCalledTimes(1);
  });

  it('renders deliberate-pause state as a live status region', () => {
    render(<VoiceStage state="deliberate-pause" />);

    const section = screen.getByTestId('voice-stage');
    expect(section).toHaveAttribute('role', 'status');
    expect(section).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Response received')).toBeInTheDocument();
    expect(screen.getByText('The room is holding')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders interrupted state as a live status region with controls', () => {
    const onToggleMute = vi.fn();
    const onFinishAnswer = vi.fn();
    render(
      <VoiceStage
        state="interrupted"
        onToggleMute={onToggleMute}
        onFinishAnswer={onFinishAnswer}
      />,
    );

    const section = screen.getByTestId('voice-stage');
    expect(section).toHaveAttribute('role', 'status');
    expect(section).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Listening')).toBeInTheDocument();
    expect(
      screen.getByText('Interviewer playback stopped'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: /mute microphone/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /finish answer/i }),
    ).toBeInTheDocument();
  });
});
