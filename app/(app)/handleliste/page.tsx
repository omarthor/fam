import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { listOwnItems, planItems, getLock, getWeek, shoppingByZone, targetWeek } from '@/lib/data';
import ZoneSelect from '@/components/ZoneSelect';
import { ZONES } from '@/lib/zones.mjs';
import { lockWeek } from '../ukeplan/actions';
import { resolveWeek, isoWeekNumber } from '@/lib/plan.mjs';
import WeekNav from '@/components/WeekNav';
import CheckRow from '@/components/CheckRow';
import AddItemForm from '@/components/AddItemForm';
import AutoRefresh from '@/components/AutoRefresh';
import { toggleItem, deleteItem, markPlanItem, toggleMerged } from './actions';

export const dynamic = 'force-dynamic';

export default async function ShoppingPage({ searchParams }: { searchParams: Promise<{ uke?: string; avdeling?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const week = resolveWeek(sp.uke);
  const editZones = sp.avdeling === '1';
  const own = listOwnItems(week);
  const addTo = targetWeek(week);
  const fromPlan = planItems(week);
  const toBuy = fromPlan.filter((i) => i.state !== 'have');
  toBuy.sort((a, b) => Number(a.state === 'checked') - Number(b.state === 'checked'));
  const atHome = fromPlan.filter((i) => i.state === 'have');
  const lock = getLock(week);
  const votedOut = getWeek(week).filter((d) => d.votedOut).length;
  const groups = shoppingByZone(own, toBuy);
  const left = own.filter((i) => !i.checked).length + toBuy.filter((i) => !i.state).length;

  return (
    <>
      <AutoRefresh />
      <div className="page-head">
        <h1>Handleliste</h1>
        <Link href="/handleliste/basisvarer" className="button button-small button-quiet">Basisvarer</Link>
      </div>
      <p className="muted small">{left === 0 ? 'Alt er handlet.' : `${left} varer igjen.`} Listen oppdateres av seg selv.</p>

      <AddItemForm week={addTo} note={addTo === week ? `Legges på listen for uke ${isoWeekNumber(week)}.`
        : `Uke ${isoWeekNumber(week)} er handlet, så nye varer går på uke ${isoWeekNumber(addTo)}.`} />

      <WeekNav week={week} base="/handleliste" />
      <p className="muted small zone-toggle">
        Sortert etter avdeling i butikken.{' '}
        <Link href={`/handleliste?uke=${week}${editZones ? '' : '&avdeling=1'}`}>{editZones ? 'Ferdig' : 'Flytt varer mellom avdelinger'}</Link>
      </p>

      {groups.length === 0 ? (
        <p className="muted small">
          Listen er tom. Legg til over, fra <Link href="/handleliste/basisvarer">basisvarene</Link>
          {fromPlan.length === 0 && <>, eller <Link href={`/ukeplan?uke=${week}`}>velg middager</Link> for uka</>}.
        </p>
      ) : groups.map((g) => (
        <section key={g.zone} className="zone">
          <h2>{g.label}</h2>
          <ul className="shop-list">
            {g.entries.map((e) => e.kind === 'own' ? (
              <CheckRow key={`o${e.item.id}`} checked={e.item.checked} onToggle={toggleItem.bind(null, e.item.id)}
                extra={editZones ? <ZoneSelect name={e.item.name} zone={g.zone} zones={ZONES as [string, string][]} /> : !e.item.checked && (
                  <form action={deleteItem.bind(null, e.item.id)}>
                    <button type="submit" className="row-x" aria-label={`Fjern ${e.item.name}`}>×</button>
                  </form>
                )}>
                <span className="shop-name">{e.item.name}</span>
                {e.item.amount && <span className="shop-amount">{e.item.amount}</span>}
                <span className="shop-meta">Lagt til av {e.item.addedBy ?? 'ukjent'}</span>
              </CheckRow>
            ) : (
              <CheckRow key={`p${e.item.key}`} checked={e.item.state === 'checked'}
                onToggle={e.own
                  ? toggleMerged.bind(null, week, e.item.key, e.item.state !== 'checked', e.own.id)
                  : markPlanItem.bind(null, week, e.item.key, e.item.state === 'checked' ? null : 'checked')}
                extra={editZones ? <ZoneSelect name={e.item.name} zone={g.zone} zones={ZONES as [string, string][]} /> : !e.item.state && !e.own && (
                  <form action={markPlanItem.bind(null, week, e.item.key, 'have')}>
                    <button type="submit" className="row-have" title="Vi har dette hjemme">Har</button>
                  </form>
                )}>
                <span className="shop-name">{e.item.name}</span>
                {e.item.amount && <span className="shop-amount">{e.item.amount}</span>}
                {e.own?.amount && <span className="shop-amount">+ {e.own.amount}</span>}
                <span className="shop-meta">
                  🍽 {e.item.recipes.join(', ')}
                  {e.own && <> · også lagt til av {e.own.addedBy ?? 'noen'}</>}
                </span>
              </CheckRow>
            ))}
          </ul>
        </section>
      ))}

      <section>
        {atHome.length > 0 && (
          <details className="have-list">
            <summary>Har hjemme ({atHome.length})</summary>
            <ul>
              {atHome.map((i) => (
                <li key={i.key}>
                  <span>{i.name}{i.amount && ` · ${i.amount}`}</span>
                  <form action={markPlanItem.bind(null, week, i.key, null)}>
                    <button type="submit" className="link-button">Må kjøpes</button>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        )}
        {votedOut > 0 && !lock && (
          <p className="error small">{votedOut === 1 ? 'Én middag er stemt ut' : `${votedOut} middager er stemt ut`} og står ikke på listen. <Link href={`/ukeplan?uke=${week}`}>Velg ny</Link></p>
        )}
        {fromPlan.length > 0 && (lock || user.role !== 'admin' ? lock && (
          <p className="muted small">🔒 Uka er låst{lock.lockedBy ? ` av ${lock.lockedBy}` : ''}.</p>
        ) : (
          <form action={lockWeek.bind(null, week)} className="lock-form">
            <button type="submit" className="button-quiet">🔒 Handlet – lås uka</button>
          </form>
        ))}
      </section>
    </>
  );
}
