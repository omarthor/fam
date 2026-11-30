import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { redirect } from 'next/navigation';
import { tagSuggestions } from '@/lib/data';
import { acceptTags, acceptAll } from './actions';

export const dynamic = 'force-dynamic';

export default async function TagCheckPage() {
  const me = await requireUser();
  if (me.role !== 'admin') redirect('/ukeplan');
  const list = tagSuggestions();
  return (
    <>
      <p className="back"><Link href="/oppskrifter">← Oppskrifter</Link></p>
      <h1>Sjekk tagger</h1>
      <p className="muted">
        Planleggeren trenger å vite hva middagene er laget av: fisk, kylling, kjøtt, svin, lam eller vegetar.
        Forslagene under er lest ut av ingrediensene. Trykk for å legge dem til. «Lett» og «sunn» setter du selv på oppskriften.
      </p>
      {list.length === 0 ? (
        <div className="card empty"><p>Alle middager har en hovedingrediens-tagg.</p></div>
      ) : (
        <>
          <ul className="card tag-check">
            {list.map((s) => (
              <li key={s.id}>
                <div>
                  <Link href={`/oppskrifter/${s.id}`}><strong>{s.title}</strong></Link>
                  {s.tags.length > 0 && <div className="muted small">{s.tags.join(' · ')}</div>}
                </div>
                <form action={acceptTags.bind(null, s.id, s.suggested)}>
                  <button type="submit" className="button-small button-quiet">+ {s.suggested.join(', ')}</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={acceptAll}>
            <button type="submit">Legg til alle forslag ({list.length})</button>
          </form>
        </>
      )}
    </>
  );
}
