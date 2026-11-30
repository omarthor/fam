import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { listOwnItems, planItems, getLock, getWeek } from '@/lib/data';
import { lockWeek } from '../ukeplan/actions';
import { resolveWeek } from '@/lib/plan.mjs';
import WeekNav from '@/components/WeekNav';
import CheckRow from '@/components/CheckRow';
import AddItemForm from '@/components/AddItemForm';
import AutoRefresh from '@/components/AutoRefresh';
import { toggleItem, deleteItem, markPlanItem } from './actions';

export const dynamic = 'force-dynamic';

export default async function ShoppingPage({ searchParams }: { searchParams: Promise<{ uke?: string }> }) {
  await requireUser();
  const week = resolveWeek((await searchParams).uke);
  const own = listOwnItems();
  const fromPlan = planItems(week);
  const toBuy = fromPlan.filter((i) => i.state !== 'have');
  toBuy.sort((a, b) => Number(a.state === 'checked') - Number(b.state === 'checked'));
  const atHome = fromPlan.filter((i) => i.state === 'have');
  const lock = getLock(week);
  const votedOut = getWeek(week).filter((d) => d.votedOut).length;
  const left = own.filter((i) => !i.checked).length + toBuy.filter((i) => !i.state).length;

  return (
    <>
      <AutoRefresh />
      <div className="page-head">
        <h1>Handleliste</h1>
        <Link href="/handleliste/basisvarer" className="button button-small button-quiet">Basisvarer</Link>
      </div>
      <p className="muted small">{left === 0 ? 'Alt er handlet.' : `${left} varer igjen.`} Listen oppdateres av seg selv.</p>

      <AddItemForm />

      <section>
        <h2>Egne varer</h2>
        {own.length === 0 ? (
          <p className="muted small">Ingenting her. Legg til over, eller fra <Link href="/handleliste/basisvarer">basisvarene</Link>.</p>
        ) : (
          <ul className="shop-list">
            {own.map((i) => (
              <CheckRow key={i.id} checked={i.checked} onToggle={toggleItem.bind(null, i.id)}
                extra={!i.checked && (
                  <form action={deleteItem.bind(null, i.id)}>
                    <button type="submit" className="row-x" aria-label={`Fjern ${i.name}`}>×</button>
                  </form>
                )}>
                <span className="shop-name">{i.name}</span>
                {i.amount && <span className="shop-amount">{i.amount}</span>}
                {i.addedBy && <span className="shop-meta">{i.addedBy}</span>}
              </CheckRow>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Fra ukeplanen</h2>
        <WeekNav week={week} base="/handleliste" />
        {fromPlan.length === 0 ? (
          <p className="muted small">Ingen middager valgt denne uka. <Link href={`/ukeplan?uke=${week}`}>Velg middager</Link></p>
        ) : (
          <>
            <ul className="shop-list">
              {toBuy.map((i) => (
                <CheckRow key={i.key} checked={i.state === 'checked'}
                  onToggle={markPlanItem.bind(null, week, i.key, i.state === 'checked' ? null : 'checked')}
                  extra={!i.state && (
                    <form action={markPlanItem.bind(null, week, i.key, 'have')}>
                      <button type="submit" className="row-have" title="Vi har dette hjemme">Har</button>
                    </form>
                  )}>
                  <span className="shop-name">{i.name}</span>
                  {i.amount && <span className="shop-amount">{i.amount}</span>}
                  <span className="shop-meta">{i.recipes.join(', ')}</span>
                </CheckRow>
              ))}
            </ul>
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
          </>
        )}
        {votedOut > 0 && !lock && (
          <p className="error small">{votedOut === 1 ? 'Én middag er stemt ut' : `${votedOut} middager er stemt ut`} og står ikke på listen. <Link href={`/ukeplan?uke=${week}`}>Velg ny</Link></p>
        )}
        {fromPlan.length > 0 && (lock ? (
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
