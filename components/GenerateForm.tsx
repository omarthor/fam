'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { generateAction, type GenerateState } from '@/app/(app)/ukeplan/planlegg/actions';

const KIND = { min: 'minst', max: 'maks' };

export default function GenerateForm({ weeks }: { weeks: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState<GenerateState, FormData>(generateAction, { error: null });
  return (
    <>
      <form action={action} className="card">
        <h2>Foreslå middager</h2>
        <p className="muted small">Fyller bare tomme dager fra i dag og framover. Middager dere har valgt selv, og låste uker, blir ikke rørt.</p>
        <div className="row">
          <div>
            <label htmlFor="g-from">Fra</label>
            <select id="g-from" name="from" defaultValue={weeks[0].value}>
              {weeks.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="g-weeks">Antall uker</label>
            <select id="g-weeks" name="weeks" defaultValue="1">
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'uke' : 'uker'}</option>)}
            </select>
          </div>
        </div>
        {state.error && <p className="error">{state.error}</p>}
        <button type="submit" disabled={pending}>{pending ? 'Planlegger…' : 'Foreslå middager'}</button>
        <button type="submit" name="clear" value="1" className="button-quiet" disabled={pending}>Fjern forslag dere ikke har endret</button>
      </form>

      {state.cleared != null && <p className="muted">{state.cleared} forslag fjernet.</p>}
      {state.report && (
        <section className="card report">
          <h2>Resultat</h2>
          {state.report.map((w) => {
            return (
              <div key={w.week} className="report-week">
                <strong><Link href={`/ukeplan?uke=${w.week}`}>Uke fra {w.week.slice(8)}.{w.week.slice(5, 7)}.</Link></strong>
                {w.locked ? <span className="muted small"> · låst, ikke endret</span> : (
                  <span className="muted small"> · {w.filled} foreslått{w.empty ? `, ${w.empty} tomme` : ''}{w.repeats ? `, ${w.repeats} gjentatt innen 14 dager (for få oppskrifter)` : ''}</span>
                )}
                {w.rules.length > 0 && (
                  <ul>
                    {w.rules.map((r) => (
                      <li key={r.tag + r.kind} className={r.met ? 'met' : 'unmet'}>
                        {r.met ? '✓' : '✗'} {KIND[r.kind]} {r.wanted} {r.tag}: {r.got}
                        {!r.met && r.kind === 'min' && (
                          <span className="muted small"> · dere har {r.recipesWithTag} {r.recipesWithTag === 1 ? 'middag' : 'middager'} med «{r.tag}»</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {state.report.some((w) => w.rules.some((r) => !r.met && r.kind === 'min') || w.repeats > 0 || w.empty > 0) && (
            <p className="hint-box">
              For å møte reglene trenger dere flere oppskrifter
              {(() => {
                const tags = [...new Set(state.report!.flatMap((w) => w.rules.filter((r) => !r.met && r.kind === 'min').map((r) => r.tag)))];
                return tags.length ? <> med {tags.map((t) => `«${t}»`).join(', ')}</> : null;
              })()}
              . <Link href="/oppskrifter/ny">Legg inn en ny</Link> eller sjekk at <Link href="/oppskrifter/tagger">taggene stemmer</Link>.
            </p>
          )}
        </section>
      )}
    </>
  );
}
