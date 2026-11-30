'use client';
import { useEffect, useRef, useState } from 'react';
import { formatIngredient } from '@/lib/ingredients.mjs';
import type { Ingredient } from '@/lib/types';

const QUICK = [2, 3, 4, 5, 6, 8];

type WakeLock = { release: () => Promise<void> };

export default function CookView({ ingredients, steps, baseServings }:
  { ingredients: Ingredient[]; steps: string[]; baseServings: number }) {
  const [servings, setServings] = useState(baseServings);
  const [gotIng, setGotIng] = useState<Set<number>>(new Set());
  const [doneSteps, setDoneSteps] = useState<Set<number>>(new Set());
  const [awake, setAwake] = useState(false);
  const lock = useRef<WakeLock | null>(null);
  const factor = servings / baseServings;
  // Decided after mount: the server has no navigator, so checking during render made the
  // server and browser HTML differ (React hydration error #418).
  const [canWake, setCanWake] = useState(false);
  useEffect(() => { setCanWake('wakeLock' in navigator); }, []);

  const toggle = (set: Set<number>, i: number) => { const n = new Set(set); if (n.has(i)) n.delete(i); else n.add(i); return n; };

  async function toggleAwake() {
    try {
      if (lock.current) { await lock.current.release(); lock.current = null; setAwake(false); return; }
      lock.current = await (navigator as unknown as { wakeLock: { request: (t: 'screen') => Promise<WakeLock> } }).wakeLock.request('screen');
      setAwake(true);
    } catch { setAwake(false); }
  }
  // The browser drops the lock when the tab is hidden; take it again on return.
  useEffect(() => {
    const onVis = () => { if (awake && document.visibilityState === 'visible' && !lock.current) void toggleAwake(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void lock.current?.release(); };
  });

  return (
    <>
      <section className="card">
        <div className="servings">
          <span className="servings-label">Porsjoner</span>
          <div className="stepper">
            <button type="button" aria-label="Færre porsjoner" onClick={() => setServings((s) => Math.max(1, s - 1))}>−</button>
            <output aria-live="polite">{servings}</output>
            <button type="button" aria-label="Flere porsjoner" onClick={() => setServings((s) => Math.min(50, s + 1))}>+</button>
          </div>
        </div>
        <div className="chips">
          {QUICK.map((n) => (
            <button type="button" key={n} className={n === servings ? 'chip on' : 'chip'} aria-pressed={n === servings} onClick={() => setServings(n)}>{n}</button>
          ))}
        </div>
        {servings !== baseServings && (
          <p className="muted small">Regnet om fra {baseServings} porsjoner. Mengdene er avrundet.</p>
        )}

        <h2>Ingredienser</h2>
        {ingredients.length === 0 ? <p className="muted">Ingen ingredienser lagt inn.</p> : (
          <ul className="checklist">
            {ingredients.map((ing, i) => {
              const f = formatIngredient(ing, factor);
              const heading = ing.section && ing.section !== ingredients[i - 1]?.section ? ing.section : null;
              return (
                <li key={i}>
                  {heading && <h3 className="ing-section">{heading}</h3>}
                  <button type="button" className={gotIng.has(i) ? 'done' : ''} aria-pressed={gotIng.has(i)} onClick={() => setGotIng((s) => toggle(s, i))}>
                    <span className="amount">{f.amount}</span> <span>{f.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="page-head">
          <h2>Slik gjør du</h2>
          {canWake && (
            <button type="button" className={awake ? 'chip on' : 'chip'} aria-pressed={awake} onClick={toggleAwake}>
              {awake ? 'Skjermen holdes på' : 'Hold skjermen på'}
            </button>
          )}
        </div>
        {steps.length === 0 ? <p className="muted">Ingen fremgangsmåte lagt inn.</p> : (
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={i}>
                <button type="button" className={doneSteps.has(i) ? 'done' : ''} aria-pressed={doneSteps.has(i)} onClick={() => setDoneSteps((d) => toggle(d, i))}>
                  {s}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
