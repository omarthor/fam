import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db.mjs';
import { login, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth.mjs';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

async function doLogin(formData: FormData) {
  'use server';
  const token = login(getDb(), formData.get('email'), formData.get('password'));
  if (!token) redirect('/login?error=1');
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  redirect('/');
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect('/');
  const { error } = await searchParams;
  return (
    <main>
      <form className="card" action={doLogin}>
        <h1>Familieplanen</h1>
        <label htmlFor="email">E-post</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
        <label htmlFor="password">Passord</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        {error && <p className="error">Feil e-post eller passord, eller for mange forsøk. Prøv igjen om litt.</p>}
        <button type="submit">Logg inn</button>
      </form>
    </main>
  );
}
