'use server';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db.mjs';
import { requireAdmin } from '@/lib/session';
import { decide, setLowRatingMode } from '@/lib/review.mjs';
import { deleteRecipe } from '@/lib/recipes.mjs';
import { deleteImage } from '@/lib/images.mjs';

const refresh = () => { revalidatePath('/oppskrifter/vurdering'); revalidatePath('/oppskrifter'); revalidatePath('/'); };

export async function decideRecipe(recipeId: number, decision: 'keep' | 'hidden' | null) {
  const user = await requireAdmin();
  decide(getDb(), recipeId, decision, user.id);
  refresh();
}

export async function removeRecipe(recipeId: number) {
  await requireAdmin();
  for (const name of deleteRecipe(getDb(), recipeId)) deleteImage(name);
  refresh();
}

export async function saveLowRating(fd: FormData) {
  await requireAdmin();
  setLowRatingMode(getDb(), String(fd.get('mode') ?? ''));
  refresh();
}
