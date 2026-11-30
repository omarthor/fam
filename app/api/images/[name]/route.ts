import fs from 'node:fs/promises';
import { cookies } from 'next/headers';
import { getDb } from '@/lib/db.mjs';
import { SESSION_COOKIE, userForSession } from '@/lib/auth.mjs';
import { imagePath, CONTENT_TYPES } from '@/lib/images.mjs';

export const dynamic = 'force-dynamic';

// Recipe images are only for logged-in family members.
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!userForSession(getDb(), token)) return new Response('Unauthorized', { status: 401 });
  const { name } = await params;
  const file = imagePath(name);
  if (!file) return new Response('Not found', { status: 404 });
  try {
    const body = await fs.readFile(file);
    const ext = name.split('.').pop() as keyof typeof CONTENT_TYPES;
    return new Response(body, {
      headers: {
        'Content-Type': CONTENT_TYPES[ext],
        // Names are random and never reused, so the browser may keep them.
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
