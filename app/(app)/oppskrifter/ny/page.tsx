import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { listTags } from '@/lib/data';
import RecipeForm from '@/components/RecipeForm';
import { createRecipeAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function NewRecipePage() {
  await requireUser();
  return (
    <>
      <p className="back"><Link href="/oppskrifter">← Oppskrifter</Link></p>
      <h1>Ny oppskrift</h1>
      <RecipeForm action={createRecipeAction} allTags={listTags().map((t) => t.name)} submitLabel="Lagre oppskriften" />
    </>
  );
}
