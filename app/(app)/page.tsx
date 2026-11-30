import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { countRecipes, listRecipes, getWeek, listOwnItems, planItems } from '@/lib/data';
import { todayOslo, weekStart } from '@/lib/plan.mjs';
import RecipeCard from '@/components/RecipeCard';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const user = await requireUser();
  const total = countRecipes();
  const recent = listRecipes({ limit: 4 });
  const today = todayOslo();
  const week = weekStart(today);
  const dinner = getWeek(week).find((d) => d.date === today)?.recipe;
  const left = listOwnItems().filter((i) => !i.checked).length + planItems(week).filter((i) => !i.state).length;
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
        <Link href="/ukeplan" className="tile">
          <strong>Ukeplan</strong>
          <span className="muted small">{dinner ? `I dag: ${dinner.title}` : 'Ingen middag valgt i dag'}</span>
        </Link>
        <Link href="/handleliste" className="tile">
          <strong>Handleliste</strong>
          <span className="muted small">{left === 0 ? 'Ingenting å kjøpe' : `${left} varer igjen`}</span>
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
