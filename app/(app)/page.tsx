import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { countRecipes, getWeek, getLock, listOwnItems, planItems, listMembers, ratingsFor, targetWeek, reviewList } from '@/lib/data';
import StarRating from '@/components/StarRating';
import { todayOslo, weekStart, addDays, shortDate, isoWeekNumber } from '@/lib/plan.mjs';
import AddItemForm from '@/components/AddItemForm';
import { togglePresence } from './ukeplan/actions';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const user = await requireUser();
  const today = todayOslo();
  const week = weekStart(today);
  const days = getWeek(week, user.id);
  const todayPlan = days.find((d) => d.date === today)!;
  const members = listMembers();
  const toReview = user.role === 'admin' ? reviewList().pending.length : 0;
  const meId = members.find((m) => m.userId === user.id)?.id ?? null;
  const eating = meId != null && !!todayPlan.people.find((p) => p.memberId === meId)?.home;

  const lock = getLock(week);
  const addTo = targetWeek(week);
  const own = listOwnItems(addTo).filter((i) => !i.checked).length;
  const planLeft = planItems(week).filter((i) => !i.state).length;
  const next = addDays(week, 7);
  const nextLock = lock ? getLock(next) : null;
  const nextLeft = lock ? planItems(next).filter((i) => !i.state).length : 0;
  const total = countRecipes();
  const rated = ratingsFor(days.filter((d) => d.recipe && d.date <= today).map((d) => d.recipe!.id), user.id);

  return (
    <>
      <h1>Hei, {user.name}</h1>

      <section className="card today-card">
        <p className="muted small">I dag · {todayPlan.dayName.toLowerCase()} {shortDate(today)}</p>
        {todayPlan.recipe ? (
          <Link href={`/oppskrifter/${todayPlan.recipe.id}`} className="today-dinner">
            {todayPlan.recipe.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/images/${todayPlan.recipe.image}`} alt="" />
            ) : (
              <div className="thumb-placeholder" aria-hidden="true">{todayPlan.recipe.title.charAt(0).toUpperCase()}</div>
            )}
            <span>
              <strong>{todayPlan.recipe.title}</strong>
              <span className="muted small">{todayPlan.servings} porsjoner</span>
            </span>
          </Link>
        ) : (
          <p>Ingen middag valgt i dag.</p>
        )}
        {meId != null && (
          <form action={togglePresence.bind(null, today, meId)}>
            <button type="submit" className={eating ? 'link-button' : 'link-button me-off'}>
              {eating ? 'Jeg spiser ikke middag i dag' : 'Du er meldt av i dag · Jeg spiser likevel'}
            </button>
          </form>
        )}
      </section>

      <section>
        <div className="page-head">
          <h2>Uke {isoWeekNumber(week)}</h2>
          <Link href="/ukeplan" className="small">Hele ukeplanen →</Link>
        </div>
        <ul className="card week-list">
          {days.map((d) => (
            <li key={d.date} className={d.date < today ? 'past' : d.date === today ? 'now' : undefined}>
              <span className="wl-day">{d.dayName.slice(0, 3)} <span className="muted small">{shortDate(d.date)}</span></span>
              <span className="wl-dinner">
                {d.recipe ? <Link href={`/oppskrifter/${d.recipe.id}`}>{d.recipe.title}</Link> : <span className="muted">Ikke valgt</span>}
                {d.votedOut && <span className="badge badge-out badge-inline">Stemt ut</span>}
                {d.recipe && d.date <= today && (
                  <StarRating recipeId={d.recipe.id} mine={rated.get(d.recipe.id)?.mine ?? 0} compact />
                )}
              </span>
              <span className="wl-count muted small">{d.servings} 🍽</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="page-head">
          <h2>Handleliste</h2>
          <Link href="/handleliste" className="small">Åpne →</Link>
        </div>
        <div className="card shop-status">
          <p>
            <strong>Uke {isoWeekNumber(week)}:</strong>{' '}
            {lock ? <>🔒 handlet{lock.lockedBy ? ` (${lock.lockedBy})` : ''}</> : planLeft === 0 ? 'ingenting fra middagene' : `${planLeft} varer fra middagene`}
          </p>
          {lock && (
            <p>
              <strong>Neste uke (uke {isoWeekNumber(next)}):</strong>{' '}
              <Link href={`/handleliste?uke=${next}`}>{nextLock ? '🔒 handlet' : nextLeft === 0 ? 'ingen middager ennå' : `${nextLeft} varer fra middagene`}</Link>
            </p>
          )}
          <p><strong>Egne varer uke {isoWeekNumber(addTo)}:</strong> {own === 0 ? 'ingen' : `${own} på listen`}</p>
          <AddItemForm week={addTo} note={addTo === week ? `Legges på listen for denne uka (uke ${isoWeekNumber(week)}).`
            : `Denne uka er handlet, så nye varer går på uke ${isoWeekNumber(addTo)}.`} />
        </div>
      </section>

      <div className="tiles">
        <Link href="/oppskrifter" className="tile">
          <strong>Oppskrifter</strong>
          <span className="muted small">{total === 0 ? 'Ingen ennå' : `${total} lagret`}</span>
        </Link>
        <Link href="/oppskrifter/ny" className="tile tile-accent">
          <strong>+ Ny oppskrift</strong>
          <span className="small">Fra skjermbilde eller hukommelsen</span>
        </Link>
      </div>

      {user.role === 'admin' && (
        <div className="tiles">
          <Link href="/familien" className="tile">
            <strong>👪 Familien og innlogginger</strong>
            <span className="muted small">{members.length} i familien · legg til, endre, passord</span>
          </Link>
          <Link href="/familien/favoritter" className="tile">
            <strong>★ Favoritter</strong>
            <span className="muted small">Hvem liker hva</span>
          </Link>
          {toReview > 0 && (
            <Link href="/oppskrifter/vurdering" className="tile">
              <strong>⚠ Til vurdering ({toReview})</strong>
              <span className="muted small">Middager med lave stjerner</span>
            </Link>
          )}
        </div>
      )}
    </>
  );
}
