import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { listRecipes, getLock, getWeek, similarRecipes, excludedRecipeIds } from '@/lib/data';
import { isDate, weekStart, shortDate, DAY_NAMES } from '@/lib/plan.mjs';
import { chooseDinner } from '../actions';

export const dynamic = 'force-dynamic';

export default async function ChooseDinnerPage({ searchParams }: { searchParams: Promise<{ dato?: string; q?: string }> }) {
  const me = await requireUser();
  if (me.role !== 'admin') redirect('/ukeplan');
  const sp = await searchParams;
  const date = sp.dato ?? '';
  if (!isDate(date)) notFound();
  if (getLock(date)) redirect(`/ukeplan?uke=${weekStart(date)}`);
  const week = getWeek(weekStart(date));
  const inWeek = new Set(week.map((d) => d.recipe?.id).filter((id): id is number => !!id));
  const current = week.find((d) => d.date === date)?.recipe ?? null;
  // Low-rated dinners waiting for review, and hidden ones, are not offered.
  const excluded = excludedRecipeIds();
  const similar = current && !(sp.q ?? '').trim() ? similarRecipes(current.id, [...inWeek, ...excluded]) : [];
  const q = (sp.q ?? '').trim();
  const recipes = listRecipes({ q, tags: q ? [] : ['middag'] }).filter((r) => !excluded.has(r.id));
  const fallback = !q && recipes.length === 0 ? listRecipes({}).filter((r) => !excluded.has(r.id)) : [];
  const shown = recipes.length ? recipes : fallback;
  const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

  return (
    <>
      <p className="back"><Link href={`/ukeplan?uke=${weekStart(date)}#${date}`}>← Ukeplan</Link></p>
      <h1>Middag {DAY_NAMES[dow].toLowerCase()} {shortDate(date)}</h1>
      <form className="search" action="/ukeplan/velg" role="search">
        <input type="hidden" name="dato" value={date} />
        <input type="search" name="q" defaultValue={q} placeholder="Søk i oppskriftene" aria-label="Søk" enterKeyHint="search" />
        <button type="submit" className="button-small">Søk</button>
      </form>
      {similar.length > 0 && (
        <section>
          <h2>Lignende som {current!.title}</h2>
          <ul className="pick-list">
            {similar.map((r) => (
              <li key={r.id}>
                <form action={chooseDinner.bind(null, date, r.id)}>
                  <button type="submit" className="recipe-card pick">
                    {r.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/images/${r.image}`} alt="" loading="lazy" />
                    ) : (
                      <div className="thumb-placeholder" aria-hidden="true">{r.title.charAt(0).toUpperCase()}</div>
                    )}
                    <span className="recipe-card-body">
                      <strong>{r.title}</strong>
                      <span className="muted small">{r.prepMinutes ? `${r.prepMinutes} min · ` : ''}Felles: {r.reasons.join(', ') || 'tid'}</span>
                    </span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <h2>Alle middager</h2>
        </section>
      )}
      {!q && recipes.length > 0 && <p className="muted small">Viser oppskrifter merket «middag». Søk for å se alle.</p>}

      {shown.length === 0 ? (
        <div className="card empty">
          <p>{q ? 'Fant ingen oppskrifter som passer.' : 'Ingen oppskrifter ennå.'}</p>
          <Link href="/oppskrifter/ny">Legg inn en oppskrift</Link>
        </div>
      ) : (
        <ul className="pick-list">
          {shown.map((r) => (
            <li key={r.id}>
              <form action={chooseDinner.bind(null, date, r.id)}>
                <button type="submit" className="recipe-card pick">
                  {r.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/images/${r.image}`} alt="" loading="lazy" />
                  ) : (
                    <div className="thumb-placeholder" aria-hidden="true">{r.title.charAt(0).toUpperCase()}</div>
                  )}
                  <span className="recipe-card-body">
                    <strong>{r.title}</strong>
                    <span className="muted small">
                      {inWeek.has(r.id) && <span className="badge">Allerede denne uka</span>}
                      {r.prepMinutes ? `${r.prepMinutes} min · ` : ''}{r.tags.join(' · ')}
                    </span>
                  </span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
