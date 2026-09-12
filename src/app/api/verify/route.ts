import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getModel } from '@/lib/model';
import { ModelResponseError } from '@/lib/model/types';

export const runtime = 'nodejs';

const SYSTEM_PROMPT =
  'You are a senior fullstack interviewer. Ask exactly one opening question. ' +
  'Keep it under two sentences. Do not greet, explain, or add commentary.';

const OPENING_PROMPT =
  'Begin a system design interview about designing a URL shortener.';

const MODEL_TIMEOUT_MS = 30_000;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  const model = getModel('interviewer');

  const session = await prisma.session.create({
    data: { userId: user.id, type: 'INTERVIEW' },
  });

  // ! Hold the timeout signal: AbortSignal.any does not keep it reachable, and
  // ! a collected timeout never fires.
  const timeout = AbortSignal.timeout(MODEL_TIMEOUT_MS);
  const signal = AbortSignal.any([request.signal, timeout]);

  try {
    await prisma.message.create({
      data: {
        sessionId: session.id,
        userId: user.id,
        role: 'USER',
        content: OPENING_PROMPT,
      },
    });

    const text = await model.generate({
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: OPENING_PROMPT }],
      temperature: 0.7,
      signal,
    });

    const usage = model.lastUsage();

    const message = await prisma.message.create({
      data: {
        sessionId: session.id,
        userId: user.id,
        role: 'ASSISTANT',
        content: text,
        provider: model.provider,
        model: model.model,
        tokensIn: usage?.tokensIn ?? null,
        tokensOut: usage?.tokensOut ?? null,
      },
    });

    await prisma.session.update({
      where: { id: session.id },
      data: { status: 'COMPLETED', endedAt: new Date() },
    });

    return NextResponse.json({
      sessionId: session.id,
      messageId: message.id,
      provider: model.provider,
      model: model.model,
      tokensIn: message.tokensIn,
      tokensOut: message.tokensOut,
      content: message.content,
    });
  } catch (error) {
    await prisma.session
      .update({
        where: { id: session.id },
        data: { status: 'FAILED', endedAt: new Date() },
      })
      .catch(() => undefined);

    console.error('verify route failed', error);

    const detail =
      error instanceof ModelResponseError
        ? error.message
        : 'model request failed';

    return NextResponse.json(
      {
        error: detail,
        sessionId: session.id,
        ...(error instanceof ModelResponseError
          ? {
              provider: error.provider,
              model: error.model,
              finishReason: error.finishReason,
              blockReason: error.blockReason,
            }
          : {}),
      },
      { status: 502 },
    );
  }
}
