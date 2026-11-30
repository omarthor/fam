import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { getWeek, getLock, listMembers, ratingsFor } from '@/lib/data';
import StarRating from '@/components/StarRating';
import { resolveWeek, todayOslo, shortDate } from '@/lib/plan.mjs';
import WeekNav from '@/components/WeekNav';
import { togglePresence, changeGuests, chooseDinner, castVote, lockWeek, unlockWeek } from './actions';
import type { PlanDay } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ uke?: string }> }) {
  const user = await requireUser();
  const admin = user.role === 'admin';
  const week = resolveWeek((await searchParams).uke);
  const days = getWeek(week, user.id);
  const lock = getLock(week);
  const votedOut = days.filter((d) => d.votedOut).length;
  const today = todayOslo();
  const rated = ratingsFor(days.filter((d) => d.recipe && d.date <= today).map((d) => d.recipe!.id), user.id);
  const members = listMembers();
  const noMembers = members.length === 0;
  const meId = members.find((m) => m.userId === user.id)?.id ?? null;
  const planned = days.filter((d) => d.recipe).length;

  return (
    <>
      <div className="page-head">
        <h1>Ukeplan</h1>
        <Link href={`/handleliste?uke=${week}`} className="button button-small button-quiet">Handleliste</Link>
      </div>
      <WeekNav week={week} base="/ukeplan" />
      {admin && <p className="planner-link"><Link href="/ukeplan/planlegg">✨ Foreslå middager og regler</Link></p>}

      {noMembers && (
        <div className="card">
          <p>Legg inn familien først, så vet planen hvor mange porsjoner det skal lages.</p>
          <Link href="/ukeplan/familie" className="button">Legg inn familien</Link>
        </div>
      )}

      {lock ? (
        <div className="card lock-banner">
          <p><strong>🔒 Uka er låst.</strong> {lock.lockedBy ?? 'Noen'} markerte at det er handlet. Middagene står, men dere kan fortsatt endre hvem som spiser middag.</p>
          {user.role === 'admin' && (
            <form action={unlockWeek.bind(null, week)}>
              <button type="submit" className="link-button">Lås opp uka</button>
            </form>
          )}
        </div>
      ) : (
        <p className="muted small">
          {planned} av 7 middager valgt. Grønt navn = spiser middag. 👎 fra minst to, og flere 👎 enn 👍, stemmer en middag ut.
        </p>
      )}
      {votedOut > 0 && !lock && (
        <p className="error">{votedOut === 1 ? 'Én middag er stemt ut' : `${votedOut} middager er stemt ut`}. Velg en ny, ellers kommer den ikke på handlelisten.</p>
      )}

      {days.map((d) => (
        <section key={d.date} id={d.date} className={['card day', d.date === today && 'today', d.votedOut && 'voted-out'].filter(Boolean).join(' ')}>
          <div className="day-head">
            <div>
              <strong>{d.dayName}</strong> <span className="muted small">{shortDate(d.date)}</span>
              {d.date === today && <span className="badge badge-inline">I dag</span>}
            </div>
            <span className={d.servings ? 'portions' : 'portions none'}>
              {d.servings ? `${d.servings} porsjoner` : 'Ingen hjemme'}
            </span>
          </div>

          {d.recipe ? (
            <>
              <div className="dinner">
                <Link href={`/oppskrifter/${d.recipe.id}`} className="dinner-link">
                  {d.recipe.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/images/${d.recipe.image}`} alt="" loading="lazy" />
                  ) : (
                    <div className="thumb-placeholder" aria-hidden="true">{d.recipe.title.charAt(0).toUpperCase()}</div>
                  )}
                  <span>
                    <strong>{d.recipe.title}</strong>
                    {d.votedOut && <span className="badge badge-out">Stemt ut</span>}
                    {d.suggested && !d.votedOut && <span className="badge badge-suggested">Forslag</span>}
                  </span>
                </Link>
                {!lock && admin && (
                  <div className="dinner-actions">
                    <Link href={`/ukeplan/velg?dato=${d.date}`} className="link-button">Bytt</Link>
                    <form action={chooseDinner.bind(null, d.date, null)}>
                      <button type="submit" className="link-button">Fjern</button>
                    </form>
                  </div>
                )}
              </div>
              {d.date <= today ? (
                <p className="rating-line small">Hvordan var den? <StarRating recipeId={d.recipe.id} mine={rated.get(d.recipe.id)?.mine ?? 0} compact /></p>
              ) : (
                <Votes d={d} locked={!!lock} />
              )}
              {d.votedOut && !lock && admin && (
                <Link href={`/ukeplan/velg?dato=${d.date}`} className="button button-quiet pick-dinner">Velg ny middag</Link>
              )}
            </>
          ) : lock || !admin ? (
            <p className="muted small">Ingen middag planlagt ennå.</p>
          ) : (
            <Link href={`/ukeplan/velg?dato=${d.date}`} className="button button-quiet pick-dinner">+ Velg middag</Link>
          )}

          {meId != null && (() => {
            const eating = d.people.find((p) => p.memberId === meId)?.home ?? false;
            return (
              <form action={togglePresence.bind(null, d.date, meId)} className="me-toggle">
                <button type="submit" className={eating ? 'link-button' : 'link-button me-off'}>
                  {eating ? 'Jeg spiser ikke middag denne dagen' : 'Du er meldt av · Jeg spiser likevel'}
                </button>
              </form>
            );
          })()}
          <div className="presence">
            {d.people.map((p) => admin || p.memberId === meId ? (
              <form key={p.memberId} action={togglePresence.bind(null, d.date, p.memberId)}>
                <button type="submit" className={p.home ? 'chip on' : 'chip off'} aria-pressed={p.home}
                  title={p.home ? `${p.name} spiser middag` : `${p.name} spiser ikke`}>
                  {p.name}
                </button>
              </form>
            ) : (
              <span key={p.memberId} className={p.home ? 'chip on static' : 'chip off static'}>{p.name}</span>
            ))}
            <div className="guests">
              <form action={changeGuests.bind(null, d.date, d.guests - 1)}>
                <button type="submit" className="mini" disabled={d.guests === 0} aria-label="Én gjest mindre">−</button>
              </form>
              <span className="small">{d.guests ? `${d.guests} gjest${d.guests > 1 ? 'er' : ''}` : 'Gjester'}</span>
              <form action={changeGuests.bind(null, d.date, d.guests + 1)}>
                <button type="submit" className="mini" aria-label="Én gjest til">+</button>
              </form>
            </div>
          </div>
        </section>
      ))}

      {!lock && planned > 0 && admin && (
        <form action={lockWeek.bind(null, week)} className="lock-form">
          <button type="submit" className="button-quiet">🔒 Handlet – lås uka</button>
          <p className="muted small">Når det er handlet, låses middagene så ingen stemmer dem ut etterpå.</p>
        </form>
      )}

      <p className="muted small center"><Link href="/ukeplan/familie">Familien og hvem som bor hjemme</Link></p>
    </>
  );
}

function Votes({ d, locked }: { d: PlanDay; locked: boolean }) {
  const names = [
    d.likedBy.length ? `👍 ${d.likedBy.join(', ')}` : '',
    d.dislikedBy.length ? `👎 ${d.dislikedBy.join(', ')}` : '',
  ].filter(Boolean).join('  ·  ');
  return (
    <div className="votes">
      {!locked && (
        <>
          <form action={castVote.bind(null, d.date, d.myVote === 1 ? 0 : 1)}>
            <button type="submit" className={d.myVote === 1 ? 'vote on' : 'vote'} aria-pressed={d.myVote === 1} aria-label="Liker">
              👍 {d.likedBy.length || ''}
            </button>
          </form>
          <form action={castVote.bind(null, d.date, d.myVote === -1 ? 0 : -1)}>
            <button type="submit" className={d.myVote === -1 ? 'vote on down' : 'vote'} aria-pressed={d.myVote === -1} aria-label="Liker ikke">
              👎 {d.dislikedBy.length || ''}
            </button>
          </form>
        </>
      )}
      {names && <span className="muted small vote-names">{names}</span>}
    </div>
  );
}
