import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { reviewList, lowRatingMode, type ReviewRecipe } from '@/lib/data';
import { LOW_RATING_OPTIONS, MIN_RATINGS } from '@/lib/review.mjs';
import { decideRecipe, removeRecipe, saveLowRating } from './actions';

export const dynamic = 'force-dynamic';

const stars = (r: ReviewRecipe) => (r.count ? `${r.avg.toFixed(1).replace('.', ',')} ★ (${r.count})` : 'ingen stjerner');

function Row({ r, children }: { r: ReviewRecipe; children: React.ReactNode }) {
  return (
    <li className="review-row">
      <div>
        <Link href={`/oppskrifter/${r.id}`}><strong>{r.title}</strong></Link>
        <div className="muted small">{stars(r)}</div>
      </div>
      <div className="review-actions">{children}</div>
    </li>
  );
}

export default async function ReviewPage() {
  const user = await requireUser();
  if (user.role !== 'admin') redirect('/oppskrifter');
  const { pending, kept, hidden } = reviewList();
  const mode = lowRatingMode();

  return (
    <>
      <p className="back"><Link href="/oppskrifter">← Oppskrifter</Link></p>
      <h1>Til vurdering</h1>
      <p className="muted">
        Middager familien gir lave stjerner, kommer hit og blir ikke foreslått eller vist når dere velger middag.
        Det må være minst {MIN_RATINGS} som har gitt stjerner, så én persons stemme ikke fjerner en rett.
      </p>
      <form action={saveLowRating} className="card review-setting">
        <label htmlFor="mode">Regnes som lav</label>
        <select id="mode" name="mode" defaultValue={mode}>
          {Object.entries(LOW_RATING_OPTIONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <button type="submit" className="button-small button-quiet">Lagre</button>
      </form>

      <h2>Venter på deg ({pending.length})</h2>
      {pending.length === 0 ? <p className="muted small">Ingen middager med lave stjerner.</p> : (
        <ul className="card review-list">
          {pending.map((r) => (
            <Row key={r.id} r={r}>
              <form action={decideRecipe.bind(null, r.id, 'keep')}><button type="submit" className="link-button">Behold likevel</button></form>
              <form action={decideRecipe.bind(null, r.id, 'hidden')}><button type="submit" className="link-button">Skjul for familien</button></form>
              <details className="danger">
                <summary>Slett</summary>
                <form action={removeRecipe.bind(null, r.id)}>
                  <button type="submit" className="button-danger button-small">Slett «{r.title}» for godt</button>
                </form>
              </details>
            </Row>
          ))}
        </ul>
      )}

      {hidden.length > 0 && (
        <>
          <h2>Skjult ({hidden.length})</h2>
          <p className="muted small">Vises ikke noe sted i appen, men kan hentes fram igjen.</p>
          <ul className="card review-list">
            {hidden.map((r) => (
              <Row key={r.id} r={r}>
                <form action={decideRecipe.bind(null, r.id, null)}><button type="submit" className="link-button">Vis igjen</button></form>
              </Row>
            ))}
          </ul>
        </>
      )}

      {kept.length > 0 && (
        <>
          <h2>Beholdt likevel ({kept.length})</h2>
          <ul className="card review-list">
            {kept.map((r) => (
              <Row key={r.id} r={r}>
                <form action={decideRecipe.bind(null, r.id, null)}><button type="submit" className="link-button">Vurder på nytt</button></form>
              </Row>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
