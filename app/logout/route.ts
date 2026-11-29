import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db.mjs';
import { logout, SESSION_COOKIE } from '@/lib/auth.mjs';

export async function POST(request: Request) {
  const jar = await cookies();
  logout(getDb(), jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  return NextResponse.redirect(new URL('/login', process.env.APP_URL || request.url), 303);
}
