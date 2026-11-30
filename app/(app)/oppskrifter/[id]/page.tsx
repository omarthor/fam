import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { getRecipe, ratingsFor } from '@/lib/data';
import StarRating from '@/components/StarRating';
import { SOURCE_LABELS } from '@/lib/types';
import { canEditRecipe } from '@/lib/auth.mjs';
import CookView from '@/components/CookView';

export const dynamic = 'force-dynamic';

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const r = getRecipe(Number((await params).id));
  if (!r) notFound();
  let host = '';
  try { host = r.sourceUrl ? new URL(r.sourceUrl).hostname.replace(/^www\./, '') : ''; } catch {}

  return (
    <article className="recipe">
      <p className="back"><Link href="/oppskrifter">← Oppskrifter</Link></p>
      {r.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="hero" src={`/api/images/${r.image}`} alt="" />
      )}
      <div className="page-head">
        <h1>{r.title}</h1>
        {canEditRecipe(user, r.createdBy) && (
          <Link href={`/oppskrifter/${r.id}/rediger`} className="button button-small button-quiet">Rediger</Link>
        )}
      </div>
      <p className="muted small">
        {r.status === 'draft' && <span className="badge">Utkast</span>}
        {r.prepMinutes ? `${r.prepMinutes} min · ` : ''}{r.servings} porsjoner
        {r.sourceKind !== 'manual' && ` · ${SOURCE_LABELS[r.sourceKind]}`}
        {r.sourceUrl && <> · <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{host || 'kilde'}</a></>}
      </p>
      {(() => {
        const rt = ratingsFor([r.id], user.id).get(r.id);
        return <p className="rating-line"><StarRating recipeId={r.id} mine={rt?.mine ?? 0} avg={rt?.avg} count={rt?.count} /></p>;
      })()}
      {r.tags.length > 0 && (
        <div className="chips">
          {r.tags.map((t) => <Link key={t} href={`/oppskrifter?tag=${encodeURIComponent(t)}`} className="chip">{t}</Link>)}
        </div>
      )}
      {r.description && <p className="description">{r.description}</p>}
      <CookView ingredients={r.ingredients} steps={r.steps} baseServings={r.servings} />
      {r.notes && (
        <section className="card">
          <h2>Notater</h2>
          <p className="notes">{r.notes}</p>
        </section>
      )}
      {r.sourceNote && <p className="muted small">Kilde: {r.sourceNote}</p>}
    </article>
  );
}
