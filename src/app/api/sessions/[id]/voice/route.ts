import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  getSessionWithConfig,
  parseInterviewState,
  getSeedQuestion,
  ensureVoiceSession,
} from '@/lib/interview';
import {
  assembleVoiceInterviewerPrompt,
  type VoiceProvider,
} from '@/lib/voice';
import { SessionConfigError, SessionError } from '@/lib/session';

export const runtime = 'nodejs';

const DEFAULT_ELEVENLABS_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL';

function resolveVoiceProvider(): VoiceProvider {
  const configured = process.env.VOICE_PROVIDER?.trim().toLowerCase();
  if (configured === 'elevenlabs') {
    return 'elevenlabs';
  }
  if (configured === 'gemini') {
    return 'gemini';
  }
  if (
    !process.env.GEMINI_API_KEY?.trim() &&
    process.env.ELEVENLABS_API_KEY?.trim()
  ) {
    return 'elevenlabs';
  }
  return 'gemini';
}

export async function POST(
  _request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  try {
    const session = await getSessionWithConfig(id, user.id);

    if (session.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Session is not active' },
        { status: 409 },
      );
    }

    // Ensure session mode is stamped as VOICE and transport loss cleared
    await ensureVoiceSession({ sessionId: session.id, userId: user.id });

    const state = parseInterviewState(session.state);
    const question =
      state?.currentQuestion ?? getSeedQuestion(session.config.topic);

    const systemPrompt = assembleVoiceInterviewerPrompt({
      config: session.config,
      question,
    });

    const provider = resolveVoiceProvider();
    if (provider === 'elevenlabs') {
      return NextResponse.json({
        sessionId: session.id,
        systemPrompt,
        voice:
          process.env.ELEVENLABS_VOICE_ID?.trim() ||
          DEFAULT_ELEVENLABS_VOICE_ID,
        provider: 'elevenlabs',
        turnUrl: `/api/sessions/${session.id}/messages`,
        ttsUrl: `/api/sessions/${session.id}/voice/tts`,
        ttsAvailable: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
        initialPrompt: question.prompt,
      });
    }

    return NextResponse.json({
      sessionId: session.id,
      systemPrompt,
      voice: 'Puck',
      provider: 'gemini',
      apiKey: process.env.GEMINI_API_KEY,
    });
  } catch (error) {
    if (error instanceof SessionConfigError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 },
      );
    }

    if (error instanceof SessionError) {
      if (error.code === 'NOT_FOUND') {
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      }
      if (error.code === 'FORBIDDEN') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    console.error('Failed to get voice configuration', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
