import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { getSessionWithConfig } from '@/lib/interview';
import { SessionConfigError, SessionError } from '@/lib/session';

export const runtime = 'nodejs';

const DEFAULT_ELEVENLABS_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL';
const DEFAULT_ELEVENLABS_MODEL_ID = 'eleven_flash_v2_5';
const TTS_TIMEOUT_MS = 15_000;

const ttsBodySchema = z.object({
  text: z.string().trim().min(1, 'Text is required').max(4000),
  voiceId: z.string().trim().min(1).max(128).optional(),
});

export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const { id } = await props.params;
  const user = await getCurrentUser();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 },
    );
  }

  const parsed = ttsBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid TTS payload', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    await getSessionWithConfig(id, user.id);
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
    console.error('Failed to validate session for TTS', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }

  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: 'ElevenLabs TTS is not configured',
        fallbackToBrowserTts: true,
      },
      { status: 503 },
    );
  }

  const voiceId =
    parsed.data.voiceId ||
    process.env.ELEVENLABS_VOICE_ID?.trim() ||
    DEFAULT_ELEVENLABS_VOICE_ID;
  const modelId =
    process.env.ELEVENLABS_MODEL_ID?.trim() || DEFAULT_ELEVENLABS_MODEL_ID;

  try {
    const upstream = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: parsed.data.text,
          model_id: modelId,
        }),
        signal: AbortSignal.any([
          request.signal,
          AbortSignal.timeout(TTS_TIMEOUT_MS),
        ]),
      },
    );

    if (!upstream.ok) {
      if (upstream.status === 429 || upstream.status === 402) {
        return NextResponse.json(
          {
            error: 'ElevenLabs TTS quota exhausted',
            fallbackToBrowserTts: true,
          },
          { status: 429 },
        );
      }

      return NextResponse.json(
        {
          error: 'ElevenLabs TTS unavailable',
          fallbackToBrowserTts: true,
        },
        { status: 503 },
      );
    }

    const audioBytes = await upstream.arrayBuffer();
    return new Response(audioBytes, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return NextResponse.json(
        {
          error: 'ElevenLabs TTS request timed out',
          fallbackToBrowserTts: true,
        },
        { status: 503 },
      );
    }
    console.error('ElevenLabs TTS proxy error', error);
    return NextResponse.json(
      {
        error: 'ElevenLabs TTS unavailable',
        fallbackToBrowserTts: true,
      },
      { status: 503 },
    );
  }
}
