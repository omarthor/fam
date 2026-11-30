'use client';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import type { ImportState } from '@/app/(app)/oppskrifter/import-action';

type Action = (prev: ImportState, fd: FormData) => Promise<ImportState>;
const KEEP = /\.(md|jpe?g|png|webp)$/i;
const MAX_TOTAL = 10 * 1024 * 1024;

export default function ImportForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, { results: null });
  const [summary, setSummary] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);

  // Keep only recipe files and images, so picking a folder with other things in it still works.
  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const all = Array.from(input.files ?? []);
    const keep = all.filter((f) => KEEP.test(f.name));
    if (keep.length !== all.length) {
      const dt = new DataTransfer();
      keep.forEach((f) => dt.items.add(f));
      input.files = dt.files;
    }
    const md = keep.filter((f) => /\.md$/i.test(f.name)).length;
    const total = keep.reduce((n, f) => n + f.size, 0);
    setTooBig(total > MAX_TOTAL);
    setSummary(`${md} oppskriftsfiler og ${keep.length - md} bilder valgt (${(total / 1024 / 1024).toFixed(1)} MB).`);
  }

  const r = state.results;
  const count = (o: string) => r?.filter((x) => x.outcome === o).length ?? 0;
  const done = (o: string) => o === 'imported' || o === 'updated';
  return (
    <>
      <form action={formAction} className="card">
        <label htmlFor="folder">Velg mappen «recipes»</label>
        <p className="hint">Velg hele mappen, så kommer bildene i «bilder» med automatisk. Fungerer på PC.</p>
        <input id="folder" name="files" type="file" multiple onChange={onPick}
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} />
        <label htmlFor="loose">Eller velg filer</label>
        <p className="hint">.md-filene og bildene, og eventuelt en omdøpingsliste (omdoeping.md).</p>
        <input id="loose" name="files" type="file" multiple accept=".md,text/markdown,image/jpeg,image/png,image/webp" onChange={onPick} />
        {summary && <p className={tooBig ? 'error' : 'muted small'}>{summary}{tooBig && ' Det er for mye på én gang. Del det opp.'}</p>}
        {state.error && <p className="error" role="alert">{state.error}</p>}
        <button type="submit" disabled={pending || tooBig}>{pending ? 'Importerer…' : 'Importer'}</button>
      </form>

      {r && (
        <section className="card" aria-live="polite">
          <h2>
            {[count('imported') && `${count('imported')} nye`, count('updated') && `${count('updated')} oppdatert`,
              count('error') && `${count('error')} med feil`].filter(Boolean).join(', ') || 'Ingenting importert'}
          </h2>
          <ul className="import-results">
            {r.map((x) => (
              <li key={x.file}>
                {done(x.outcome) && x.id ? <Link href={`/oppskrifter/${x.id}`}>{x.title}</Link> : <strong>{x.title || x.file}</strong>}
                <div className="muted small">
                  {x.outcome === 'imported' && 'Ny'}
                  {x.outcome === 'updated' && 'Oppdatert'}
                  {done(x.outcome) && (x.status === 'draft' ? ', utkast' : '')}
                  {done(x.outcome) && (x.image ? ', med bilde' : ', uten bilde')}
                  {x.outcome === 'error' && <span className="error">Feil: {x.message}</span>}
                  {done(x.outcome) && x.message && ` (${x.message})`}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
