import { describe, expect, it, vi } from 'vitest';
import { assembleVoiceInterviewerPrompt } from './persona';
import {
  createVoiceSession,
  ElevenLabsVoiceSession,
  GeminiLiveVoiceSession,
} from './index';
import type { SessionConfig } from '@/lib/session';
import type { SeedQuestion } from '@/lib/interview/questions';

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    live = {
      connect: vi.fn(),
    };
  },
  Modality: { AUDIO: 'AUDIO' },
}));

vi.mock('@/lib/model', () => ({
  getModel: vi.fn(),
}));

describe('Voice Module Facade & Persona Wiring (Tier-1 Unit Tests)', () => {
  it('creates a GeminiLiveVoiceSession by default', () => {
    const session = createVoiceSession();
    expect(session).toBeInstanceOf(GeminiLiveVoiceSession);
  });

  it('creates a GeminiLiveVoiceSession when provider is explicitly gemini', () => {
    const session = createVoiceSession({ provider: 'gemini' });
    expect(session).toBeInstanceOf(GeminiLiveVoiceSession);
  });

  it('creates an ElevenLabsVoiceSession when provider is elevenlabs', () => {
    const session = createVoiceSession({ provider: 'elevenlabs' });
    expect(session).toBeInstanceOf(ElevenLabsVoiceSession);
  });

  it('creates an auto delegating session that resolves based on connect config.provider', async () => {
    const autoSession = createVoiceSession({ provider: 'auto' });
    const connectSpy = vi
      .spyOn(ElevenLabsVoiceSession.prototype, 'connect')
      .mockResolvedValue(undefined);
    const closeSpy = vi
      .spyOn(ElevenLabsVoiceSession.prototype, 'close')
      .mockResolvedValue(undefined);

    try {
      await autoSession.connect({
        systemPrompt: 'Sys',
        provider: 'elevenlabs',
        onEvent: vi.fn(),
      });
      expect(connectSpy).toHaveBeenCalledTimes(1);
      await autoSession.close();
      expect(closeSpy).toHaveBeenCalledTimes(1);
    } finally {
      connectSpy.mockRestore();
      closeSpy.mockRestore();
    }
  });

  it('throws on unsupported voice provider', () => {
    expect(() =>
      // @ts-expect-error Testing runtime invalid provider
      createVoiceSession({ provider: 'unknown-provider' }),
    ).toThrowError('Unsupported voice provider: "unknown-provider"');
  });

  it('wires the interviewer persona unchanged from Issue #5', () => {
    const config: SessionConfig = {
      topic: 'postgres',
      length: 'standard',
      difficulty: 3,
      style: 'big tech',
      practice: false,
      baseline: false,
      probeBudget: 2,
      turnCap: 16,
    };

    const question: SeedQuestion = {
      id: 'q-postgres-isolation',
      topicId: 'postgres',
      conceptId: 'mvcc',
      prompt:
        'Explain how MVCC provides snapshot isolation without read locks.',
      modelAnswer:
        'Postgres uses tuple header fields xmin and xmax to track visibility.',
      focalPoints: ['Snapshot visibility rules', 'xmin and xmax vacuuming'],
    };

    const prompt = assembleVoiceInterviewerPrompt({ config, question });

    // Assert that the persona and all critical interviewer rules are present
    expect(prompt).toContain(
      'You are a senior fullstack engineering interviewer conducting a realistic mock interview.',
    );
    expect(prompt).toContain('Style: Big Tech');
    expect(prompt).toContain('Target Topic: postgres');
    expect(prompt).toContain('Target Concept: mvcc');
    expect(prompt).toContain('System Difficulty: 3 of 5');
    expect(prompt).toContain(
      'Ask exactly one question at a time, then stop and wait for the candidate response.',
    );
    expect(prompt).toContain(
      'Never confirm or deny correctness during the session. Never teach. Never hint.',
    );
    expect(prompt).toContain(
      'Candidate questions: If the candidate asks a question (e.g. "is it write-through or write-behind?", or asks for clarification/hints), NEVER answer it. Acknowledge and redirect: "I\'d like to hear your thinking on that."',
    );
    expect(prompt).toContain(
      'Seed Prompt: "Explain how MVCC provides snapshot isolation without read locks."',
    );
    expect(prompt).toContain('Model Answer & Key Technical Criteria:');
  });
});
