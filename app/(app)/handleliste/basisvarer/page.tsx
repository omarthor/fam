import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { listStaples } from '@/lib/data';
import { CATEGORIES } from '@/lib/shopping.mjs';
import type { StapleCategory } from '@/lib/types';
import StapleForm from '@/components/StapleForm';
import { addStapleToList, toggleStapleFlag, deleteStaple } from '../actions';

export const dynamic = 'force-dynamic';

const FILTERS = [
  { key: '', label: 'Alle' },
  { key: 'viktige', label: '★ Viktige' },
  { key: 'tilbud', label: 'Kjøp på tilbud' },
];

export default async function StaplesPage({ searchParams }: { searchParams: Promise<{ vis?: string; rediger?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const vis = sp.vis ?? '';
  const editing = sp.rediger === '1';
  const all = listStaples();
  const shown = all.filter((s) => (vis === 'viktige' ? s.essential : vis === 'tilbud' ? s.buyOnSale : true));
  const qs = (o: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ vis, ...(editing ? { rediger: '1' } : {}), ...o }).filter(([, v]) => v));
    const s = p.toString();
    return s ? `/handleliste/basisvarer?${s}` : '/handleliste/basisvarer';
  };

  return (
    <>
      <p className="back"><Link href="/handleliste">← Handleliste</Link></p>
      <div className="page-head">
        <h1>Basisvarer</h1>
        <Link href={editing ? qs({ rediger: '' }) : qs({ rediger: '1' })} className="button button-small button-quiet">
          {editing ? 'Ferdig' : 'Rediger'}
        </Link>
      </div>
      <p className="muted small">Ting dere alltid trenger. Trykk + for å sette en vare på handlelisten, ★ for å merke den som viktig.</p>

      <div className="chips">
        {FILTERS.map((f) => (
          <Link key={f.key} href={qs({ vis: f.key })} className={vis === f.key ? 'chip on' : 'chip'} aria-pressed={vis === f.key}>{f.label}</Link>
        ))}
      </div>

      {(Object.keys(CATEGORIES) as StapleCategory[]).map((cat) => {
        const items = shown.filter((s) => s.category === cat);
        if (!items.length) return null;
        return (
          <section key={cat}>
            <h2>{CATEGORIES[cat]}</h2>
            <ul className="card staple-list">
              {items.map((s) => (
                <li key={s.id}>
                  <form action={toggleStapleFlag.bind(null, s.id, 'essential')}>
                    <button type="submit" className={s.essential ? 'star on' : 'star'} aria-pressed={s.essential}
                      aria-label={s.essential ? `Fjern ${s.name} fra viktige` : `Merk ${s.name} som viktig`}>★</button>
                  </form>
                  <span className="staple-name">{s.name}</span>
                  <form action={toggleStapleFlag.bind(null, s.id, 'buyOnSale')}>
                    <button type="submit" className={s.buyOnSale ? 'sale on' : 'sale'} aria-pressed={s.buyOnSale}
                      title="Kjøp flere når det er tilbud">Tilbud</button>
                  </form>
                  {editing ? (
                    <form action={deleteStaple.bind(null, s.id)}>
                      <button type="submit" className="row-x" aria-label={`Slett ${s.name}`}>×</button>
                    </form>
                  ) : s.onList ? (
                    <span className="on-list" title="Står på handlelisten">✓</span>
                  ) : (
                    <form action={addStapleToList.bind(null, s.id)}>
                      <button type="submit" className="add-staple" aria-label={`Sett ${s.name} på handlelisten`}>+</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {shown.length === 0 && <p className="muted">Ingen varer med dette filteret.</p>}

      <StapleForm />
    </>
  );
}
