'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db.mjs';
import { requireUser } from '@/lib/session';
import { ValidationError } from '@/lib/recipes.mjs';
import * as plan from '@/lib/plan.mjs';

function fail(err: unknown): never {
  if (err instanceof ValidationError) throw new Error(err.message);
  throw err;
}

export async function chooseDinner(date: string, recipeId: number | null) {
  const user = await requireUser();
  try { plan.setDinner(getDb(), date, recipeId, user.id); } catch (err) { fail(err); }
  revalidatePath('/ukeplan');
  redirect(`/ukeplan?uke=${plan.weekStart(date)}#${date}`);
}

export async function togglePresence(date: string, memberId: number) {
  await requireUser();
  try { plan.togglePresence(getDb(), date, memberId); } catch (err) { fail(err); }
  revalidatePath('/ukeplan');
}

export async function changeGuests(date: string, guests: number) {
  await requireUser();
  try { plan.setGuests(getDb(), date, Math.max(0, guests)); } catch (err) { fail(err); }
  revalidatePath('/ukeplan');
}

export type MemberFormState = { error: string | null };

export async function addMember(_prev: MemberFormState, fd: FormData): Promise<MemberFormState> {
  await requireUser();
  try {
    plan.addMember(getDb(), { name: String(fd.get('name') ?? ''), homeByDefault: fd.get('home') === '1' });
  } catch (err) {
    if (err instanceof ValidationError) return { error: err.message };
    throw err;
  }
  revalidatePath('/ukeplan');
  return { error: null };
}

export async function updateMember(id: number, change: { homeByDefault?: boolean; active?: boolean }) {
  await requireUser();
  plan.updateMember(getDb(), id, change);
  revalidatePath('/ukeplan');
}

export type LoginFormState = { error: string | null; ok?: string };

async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== 'admin') throw new Error('Bare en admin kan gjøre dette.');
  return user;
}

export async function createLogin(memberId: number, _prev: LoginFormState, fd: FormData): Promise<LoginFormState> {
  await requireAdmin();
  try {
    plan.createLoginForMember(getDb(), memberId, {
      email: String(fd.get('email') ?? ''),
      password: String(fd.get('password') ?? ''),
      role: String(fd.get('role') ?? 'member'),
    });
  } catch (err) {
    if (err instanceof ValidationError) return { error: err.message };
    throw err;
  }
  revalidatePath('/ukeplan/familie');
  return { error: null, ok: 'Innloggingen er laget.' };
}

export async function resetPassword(memberId: number, _prev: LoginFormState, fd: FormData): Promise<LoginFormState> {
  await requireAdmin();
  try {
    plan.resetMemberPassword(getDb(), memberId, String(fd.get('password') ?? ''));
  } catch (err) {
    if (err instanceof ValidationError) return { error: err.message };
    throw err;
  }
  return { error: null, ok: 'Nytt passord er satt. Personen er logget ut overalt.' };
}

export async function castVote(date: string, value: number) {
  const user = await requireUser();
  try { plan.vote(getDb(), date, user.id, value); } catch (err) { fail(err); }
  revalidatePath('/ukeplan');
  revalidatePath('/handleliste');
}

export async function lockWeek(week: string) {
  const user = await requireUser();
  plan.lockWeek(getDb(), week, user.id);
  revalidatePath('/ukeplan');
  revalidatePath('/handleliste');
}

export async function unlockWeek(week: string) {
  await requireAdmin();
  plan.unlockWeek(getDb(), week);
  revalidatePath('/ukeplan');
  revalidatePath('/handleliste');
}
