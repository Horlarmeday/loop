import { prisma } from '@/lib/db';
import type { User } from '@prisma/client';

const STUB_EMAIL = process.env.LOOP_USER_EMAIL ?? 'owner@loop.local';
const STUB_NAME = 'Loop Owner';

export async function getCurrentUser(): Promise<User> {
  return prisma.user.upsert({
    where: { email: STUB_EMAIL },
    update: {},
    create: { email: STUB_EMAIL, name: STUB_NAME },
  });
}
