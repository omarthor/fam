import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { getRecipe, listTags } from '@/lib/data';
import RecipeForm from '@/components/RecipeForm';
import { updateRecipeAction, deleteRecipeAction } from '../../actions';

export const dynamic = 'force-dynamic';

export default async function EditRecipePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const r = getRecipe(Number((await params).id));
  if (!r) notFound();
  return (
    <>
      <p className="back"><Link href={`/oppskrifter/${r.id}`}>← Tilbake</Link></p>
      <h1>Rediger</h1>
      <RecipeForm action={updateRecipeAction.bind(null, r.id)} recipe={r} allTags={listTags().map((t) => t.name)} submitLabel="Lagre endringer" />
      <details className="card danger">
        <summary>Slett oppskriften</summary>
        <p>«{r.title}» blir borte for hele familien. Dette kan ikke angres.</p>
        <form action={deleteRecipeAction.bind(null, r.id)}>
          <button type="submit" className="button-danger">Ja, slett for godt</button>
        </form>
      </details>
    </>
  );
}
