import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { favourites } from '@/lib/data';

export const dynamic = 'force-dynamic';

const stars = (n: number) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));

export default async function FavouritesPage() {
  const user = await requireUser();
  if (user.role !== 'admin') redirect('/ukeplan/familie');
  const { people, family } = favourites();
  return (
    <>
      <p className="back"><Link href="/ukeplan/familie">← Familien</Link></p>
      <h1>Favoritter</h1>
      {family.length === 0 ? (
        <p className="muted">Ingen har gitt stjerner ennå. Stjerner gis på oppskriften eller på middager som er spist.</p>
      ) : (
        <>
          <section>
            <h2>Familiens beste</h2>
            <ul className="card fav-list">
              {family.map((f) => (
                <li key={f.recipeId}>
                  <Link href={`/oppskrifter/${f.recipeId}`}>{f.title}</Link>
                  <span className="fav-stars" title={`${f.avg.toFixed(1)} av 5`}>{stars(f.avg)} <span className="muted small">({f.count})</span></span>
                </li>
              ))}
            </ul>
          </section>
          {people.map((p) => (
            <section key={p.userId}>
              <h2>{p.name}</h2>
              <ul className="card fav-list">
                {p.ratings.map((r) => (
                  <li key={r.recipeId}>
                    <Link href={`/oppskrifter/${r.recipeId}`}>{r.title}</Link>
                    <span className="fav-stars">{stars(r.stars)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  );
}
