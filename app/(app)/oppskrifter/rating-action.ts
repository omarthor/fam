'use server';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db.mjs';
import { requireUser } from '@/lib/session';
import { rate } from '@/lib/ratings.mjs';

export async function rateRecipe(recipeId: number, stars: number) {
  const user = await requireUser();
  rate(getDb(), user.id, recipeId, stars);
  revalidatePath(`/oppskrifter/${recipeId}`);
  revalidatePath('/ukeplan');
  revalidatePath('/');
}
