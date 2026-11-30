import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from './db.mjs';
import { SESSION_COOKIE, userForSession } from './auth.mjs';

export type User = { id: number; email: string; name: string; role: 'admin' | 'member' };

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return userForSession(getDb(), token) as unknown as User | null;
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}
