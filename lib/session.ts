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

// Admins plan: choose and swap dinners, run the planner, set rules, lock weeks, manage the family.
export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== 'admin') throw new Error('Bare en admin kan gjøre dette.');
  return user;
}

export const isAdmin = (u: User) => u.role === 'admin';
