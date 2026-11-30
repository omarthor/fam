import Link from 'next/link';
import type { RecipeSummary } from '@/lib/types';

export default function RecipeCard({ r }: { r: RecipeSummary }) {
  return (
    <Link href={`/oppskrifter/${r.id}`} className="recipe-card">
      {r.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/images/${r.image}`} alt="" loading="lazy" />
      ) : (
        <div className="thumb-placeholder" aria-hidden="true">{r.title.charAt(0).toUpperCase()}</div>
      )}
      <div className="recipe-card-body">
        <strong>{r.title}</strong>
        <span className="muted small">
          {r.status === 'draft' && <span className="badge">Utkast</span>}
          {r.prepMinutes ? `${r.prepMinutes} min · ` : ''}{r.servings} porsjoner
        </span>
        {r.tags.length > 0 && <span className="muted small">{r.tags.join(' · ')}</span>}
      </div>
    </Link>
  );
}
