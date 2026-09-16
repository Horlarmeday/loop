import { assembleInterviewerPrompt } from '@/lib/interview/prompt';
import type { SeedQuestion } from '@/lib/interview/questions';
import type { SessionConfig } from '@/lib/session';

export interface AssembleVoiceInterviewerPromptParams {
  config: SessionConfig;
  question: SeedQuestion;
}

/**
 * Derives the VoiceSession system prompt from the canonical interviewer prompt assembler ([[adr-0007]]).
 * Ensures the interviewer persona from Issue #5 runs over the voice seam completely unchanged:
 * - Direct, concise, realistic tone without filler.
 * - Zero mid-session hints or correctness confirmation.
 * - Immediate redirect for candidate questions ("I'd like to hear your thinking on that").
 * - Target topic, concept, and system difficulty guidance.
 */
export function assembleVoiceInterviewerPrompt(
  params: AssembleVoiceInterviewerPromptParams,
): string {
  const { system } = assembleInterviewerPrompt({
    config: params.config,
    question: params.question,
    transcript: [],
  });
  return system;
}
