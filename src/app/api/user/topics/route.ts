import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  ActiveTopicsError,
  getUserActiveTopics,
  setUserActiveTopics,
} from '@/lib/curriculum';
import { z } from 'zod';

export const runtime = 'nodejs';

const updateTopicsSchema = z
  .object({
    activeTopics: z.array(z.string()),
  })
  .strict();

export async function GET() {
  try {
    const user = await getCurrentUser();
    const activeTopics = await getUserActiveTopics(user.id);
    return NextResponse.json({ activeTopics });
  } catch (error) {
    console.error('Failed to get user active topics', error);
    return NextResponse.json(
      { error: 'Failed to retrieve active topics' },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 },
    );
  }

  const parseResult = updateTopicsSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: 'Invalid request body', issues: parseResult.error.issues },
      { status: 400 },
    );
  }

  try {
    const user = await getCurrentUser();
    const activeTopics = await setUserActiveTopics(
      user.id,
      parseResult.data.activeTopics,
    );
    return NextResponse.json({ activeTopics });
  } catch (error) {
    if (error instanceof ActiveTopicsError && error.code === 'INVALID_TOPICS') {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error('Failed to update user active topics', error);
    return NextResponse.json(
      { error: 'Failed to update active topics' },
      { status: 500 },
    );
  }
}
