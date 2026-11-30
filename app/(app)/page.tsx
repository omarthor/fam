import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { countRecipes, listRecipes } from '@/lib/data';
import RecipeCard from '@/components/RecipeCard';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const user = await requireUser();
  const total = countRecipes();
  const recent = listRecipes({ limit: 4 });
  return (
    <>
      <h1>Hei, {user.name}</h1>

      <div className="tiles">
        <Link href="/oppskrifter" className="tile">
          <strong>Oppskrifter</strong>
          <span className="muted small">{total === 0 ? 'Ingen ennå' : `${total} lagret`}</span>
        </Link>
        <Link href="/oppskrifter/ny" className="tile tile-accent">
          <strong>+ Ny oppskrift</strong>
          <span className="small">Fra skjermbilde eller hukommelsen</span>
        </Link>
        <Link href="/ukeplan" className="tile tile-soon">
          <strong>Ukeplan</strong>
          <span className="muted small">Kommer snart</span>
        </Link>
        <Link href="/handleliste" className="tile tile-soon">
          <strong>Handleliste</strong>
          <span className="muted small">Kommer snart</span>
        </Link>
      </div>

      {recent.length > 0 && (
        <section>
          <h2>Sist endret</h2>
          <div className="recipe-list">
            {recent.map((r) => <RecipeCard key={r.id} r={r} />)}
          </div>
        </section>
      )}
    </>
  );
}
