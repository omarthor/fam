'use server';
import { getDb } from '@/lib/db.mjs';
import { requireUser } from '@/lib/session';
import { importRecipes } from '@/lib/importer.mjs';
import { saveImage, deleteImage } from '@/lib/images.mjs';

export type ImportResult = {
  file: string; title?: string; id?: number; outcome: 'imported' | 'skipped' | 'error';
  status?: string; image?: boolean; message?: string;
};
export type ImportState = { results: ImportResult[] | null; error?: string };

const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

export async function importRecipesAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const user = await requireUser();
  const files: { name: string; text: string }[] = [];
  const images = new Map<string, Buffer>();
  for (const f of fd.getAll('files')) {
    if (!(f instanceof File) || f.size === 0) continue;
    if (/\.md$/i.test(f.name)) files.push({ name: f.name, text: await f.text() });
    else if (IMAGE_EXT.test(f.name)) images.set(f.name.toLowerCase(), Buffer.from(await f.arrayBuffer()));
  }
  if (!files.length) return { results: null, error: 'Fant ingen oppskriftsfiler (.md) blant filene du valgte.' };
  files.sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  const results = importRecipes(getDb(), files, images, { userId: user.id, saveImage: (b: Buffer) => saveImage(b) });
  for (const r of results as (ImportResult & { orphanImage?: string | null })[]) {
    if (r.orphanImage) deleteImage(r.orphanImage);
    delete r.orphanImage;
  }
  return { results: results as ImportResult[] };
}
