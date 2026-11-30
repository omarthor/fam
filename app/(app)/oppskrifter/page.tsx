import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { listRecipes, listTags } from '@/lib/data';
import RecipeCard from '@/components/RecipeCard';

export const dynamic = 'force-dynamic';

type Search = { q?: string; tag?: string | string[] };

function href(q: string, tags: string[]) {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  for (const t of tags) p.append('tag', t);
  const s = p.toString();
  return s ? `/oppskrifter?${s}` : '/oppskrifter';
}

export default async function RecipesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser();
  const sp = await searchParams;
  const q = (sp.q ?? '').trim();
  const selected = [sp.tag ?? []].flat().filter(Boolean);
  const recipes = listRecipes({ q, tags: selected });
  const tags = listTags().filter((t) => t.count > 0 || selected.includes(t.name));
  const filtering = q || selected.length > 0;

  return (
    <>
      <div className="page-head">
        <h1>Oppskrifter</h1>
        <Link href="/oppskrifter/ny" className="button button-small">+ Ny</Link>
      </div>

      <form className="search" action="/oppskrifter" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Søk i tittel eller ingrediens" aria-label="Søk" enterKeyHint="search" />
        {selected.map((t) => <input key={t} type="hidden" name="tag" value={t} />)}
        <button type="submit" className="button-small">Søk</button>
      </form>

      {tags.length > 0 && (
        <div className="chips" aria-label="Filtrer på tagg">
          {tags.map((t) => {
            const on = selected.includes(t.name);
            const next = on ? selected.filter((s) => s !== t.name) : [...selected, t.name];
            return (
              <Link key={t.name} href={href(q, next)} className={on ? 'chip on' : 'chip'} aria-pressed={on}>
                {t.name}
              </Link>
            );
          })}
        </div>
      )}

      {recipes.length === 0 ? (
        <div className="card empty">
          {filtering ? (
            <>
              <p>Fant ingen oppskrifter som passer.</p>
              <Link href="/oppskrifter">Vis alle</Link>
            </>
          ) : (
            <>
              <p>Ingen oppskrifter ennå. Start med en dere lager ofte, eller en fra Instagram.</p>
              <Link href="/oppskrifter/ny" className="button">Legg inn den første</Link>
            </>
          )}
        </div>
      ) : (
        <div className="recipe-list">
          {recipes.map((r) => <RecipeCard key={r.id} r={r} />)}
        </div>
      )}
      <p className="muted small center"><Link href="/oppskrifter/importer">Importer oppskrifter fra filer</Link> · <Link href="/oppskrifter/tagger">Sjekk tagger</Link></p>
    </>
  );
}
