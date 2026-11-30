'use server';
import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db.mjs';
import { requireUser, type User } from '@/lib/session';
import { canEditRecipe } from '@/lib/auth.mjs';
import { createRecipe, updateRecipe, deleteRecipe, ValidationError } from '@/lib/recipes.mjs';
import { saveImage, deleteImage } from '@/lib/images.mjs';

export type FormState = { error: string | null; values?: Record<string, string> };

function readInput(fd: FormData) {
  const str = (k: string) => String(fd.get(k) ?? '');
  const tags = [...fd.getAll('tags').map(String), ...str('newTags').split(',')];
  return {
    title: str('title'),
    description: str('description'),
    servings: str('servings'),
    prepMinutes: str('prepMinutes'),
    ingredientsText: str('ingredientsText'),
    steps: str('steps'),
    tags,
    sourceUrl: str('sourceUrl'),
    sourceKind: str('sourceKind') || 'manual',
    status: fd.get('draft') ? 'draft' : 'ready',
    notes: str('notes'),
    sourceNote: str('sourceNote'),
  };
}

function echo(fd: FormData): Record<string, string> {
  const v: Record<string, string> = {};
  for (const k of ['title', 'description', 'servings', 'prepMinutes', 'ingredientsText', 'steps', 'newTags', 'sourceUrl', 'sourceKind', 'notes', 'sourceNote']) {
    v[k] = String(fd.get(k) ?? '');
  }
  v.tags = fd.getAll('tags').map(String).join(',');
  v.draft = fd.get('draft') ? '1' : '';
  return v;
}

async function storeUpload(fd: FormData): Promise<string | null> {
  const file = fd.get('image');
  if (!(file instanceof File) || file.size === 0) return null;
  return saveImage(Buffer.from(await file.arrayBuffer()));
}

function message(err: unknown) {
  if (err instanceof ValidationError) return err.message;
  if (err instanceof Error && /^Bildet/.test(err.message)) return err.message;
  console.error(err);
  return 'Noe gikk galt under lagring. Prøv igjen.';
}

export async function createRecipeAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  let id: number;
  let image: string | null = null;
  try {
    image = await storeUpload(fd);
    id = Number(createRecipe(getDb(), readInput(fd), { userId: user.id, image }));
  } catch (err) {
    if (image) deleteImage(image);
    return { error: message(err), values: echo(fd) };
  }
  redirect(`/oppskrifter/${id}`);
}

function mayEdit(user: User, id: number) {
  const row = getDb().prepare('SELECT created_by AS createdBy FROM recipes WHERE id = ?').get(id) as { createdBy: number | null } | undefined;
  return !!row && canEditRecipe(user, row.createdBy);
}

const NOT_ALLOWED = 'Bare den som la inn oppskriften, eller en admin, kan endre den.';

export async function updateRecipeAction(id: number, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!mayEdit(user, id)) return { error: NOT_ALLOWED, values: echo(fd) };
  let image: string | null = null;
  try {
    image = await storeUpload(fd);
    const next = image ?? (fd.get('removeImage') ? null : undefined);
    const old = updateRecipe(getDb(), id, readInput(fd), { image: next });
    if (old) deleteImage(old);
  } catch (err) {
    if (image) deleteImage(image);
    return { error: message(err), values: echo(fd) };
  }
  redirect(`/oppskrifter/${id}`);
}

export async function deleteRecipeAction(id: number) {
  const user = await requireUser();
  if (!mayEdit(user, id)) throw new Error(NOT_ALLOWED);
  for (const name of deleteRecipe(getDb(), id)) deleteImage(name);
  redirect('/oppskrifter');
}
