'use server';
import { revalidatePath } from 'next/cache';
import { getDb, transaction } from '@/lib/db.mjs';
import { requireAdmin } from '@/lib/session';
import { addTags, tagSuggestions } from '@/lib/suggest.mjs';

export async function acceptTags(recipeId: number, tags: string[]) {
  await requireAdmin();
  addTags(getDb(), recipeId, tags);
  revalidatePath('/oppskrifter');
}

export async function acceptAll() {
  await requireAdmin();
  const db = getDb();
  transaction(db, () => { for (const s of tagSuggestions(db)) addTags(db, s.id, s.suggested); });
  revalidatePath('/oppskrifter');
}
