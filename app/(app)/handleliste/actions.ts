'use server';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db.mjs';
import { requireUser } from '@/lib/session';
import { ValidationError } from '@/lib/recipes.mjs';
import * as shopping from '@/lib/shopping.mjs';
import { setZone } from '@/lib/zones.mjs';

const refresh = () => { revalidatePath('/handleliste'); revalidatePath('/'); };

export type AddFormState = { error: string | null; at?: number };

export async function addItem(_prev: AddFormState, fd: FormData): Promise<AddFormState> {
  const user = await requireUser();
  try {
    const week = String(fd.get('week') ?? '') || null;
    shopping.addItem(getDb(), { name: String(fd.get('name') ?? ''), amount: String(fd.get('amount') ?? ''), userId: user.id, week });
  } catch (err) {
    if (err instanceof ValidationError) return { error: err.message };
    throw err;
  }
  refresh();
  return { error: null, at: Date.now() };
}

export async function toggleItem(id: number) {
  const user = await requireUser();
  shopping.toggleItem(getDb(), id, user.id);
  refresh();
}

export async function deleteItem(id: number) {
  await requireUser();
  shopping.deleteItem(getDb(), id);
  refresh();
}

export async function markPlanItem(week: string, key: string, state: 'checked' | 'have' | null) {
  const user = await requireUser();
  shopping.setPlanMark(getDb(), week, key, state, user.id);
  refresh();
}

export async function addStapleToList(id: number) {
  const user = await requireUser();
  shopping.addStapleToList(getDb(), id, user.id);
  refresh();
}

export async function toggleStapleFlag(id: number, flag: 'essential' | 'buyOnSale') {
  await requireUser();
  shopping.toggleStapleFlag(getDb(), id, flag);
  refresh();
}

export async function deleteStaple(id: number) {
  await requireUser();
  shopping.deleteStaple(getDb(), id);
  refresh();
}

export async function addStaple(_prev: AddFormState, fd: FormData): Promise<AddFormState> {
  await requireUser();
  try {
    shopping.addStaple(getDb(), {
      name: String(fd.get('name') ?? ''),
      category: String(fd.get('category') ?? 'mat'),
      essential: fd.get('essential') === '1',
      buyOnSale: fd.get('buyOnSale') === '1',
    });
  } catch (err) {
    if (err instanceof ValidationError) return { error: err.message };
    throw err;
  }
  refresh();
  return { error: null, at: Date.now() };
}

export async function moveToZone(name: string, zone: string) {
  await requireUser();
  setZone(getDb(), name, zone);
  refresh();
}

// A dinner item merged with a hand-added one: tick or untick both together.
export async function toggleMerged(week: string, key: string, checked: boolean, ownId: number) {
  const user = await requireUser();
  const db = getDb();
  shopping.setPlanMark(db, week, key, checked ? 'checked' : null, user.id);
  shopping.setItemChecked(db, ownId, checked, user.id);
  refresh();
}
