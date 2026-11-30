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
  const imported = r?.filter((x) => x.outcome === 'imported') ?? [];
  return (
    <>
      <form action={formAction} className="card">
        <label htmlFor="folder">Velg mappen «recipes»</label>
        <p className="hint">Velg hele mappen, så kommer bildene i «bilder» med automatisk. Fungerer på PC.</p>
        <input id="folder" name="files" type="file" multiple onChange={onPick}
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} />
        <label htmlFor="loose">Eller velg filer</label>
        <p className="hint">.md-filene, og bildene om du vil ha dem med.</p>
        <input id="loose" name="files" type="file" multiple accept=".md,text/markdown,image/jpeg,image/png,image/webp" onChange={onPick} />
        {summary && <p className={tooBig ? 'error' : 'muted small'}>{summary}{tooBig && ' Det er for mye på én gang. Del det opp.'}</p>}
        {state.error && <p className="error" role="alert">{state.error}</p>}
        <button type="submit" disabled={pending || tooBig}>{pending ? 'Importerer…' : 'Importer'}</button>
      </form>

      {r && (
        <section className="card" aria-live="polite">
          <h2>
            {imported.length} importert
            {r.length - imported.length > 0 && `, ${r.length - imported.length} hoppet over`}
          </h2>
          <ul className="import-results">
            {r.map((x) => (
              <li key={x.file}>
                {x.outcome === 'imported' && x.id ? <Link href={`/oppskrifter/${x.id}`}>{x.title}</Link> : <strong>{x.title || x.file}</strong>}
                <div className="muted small">
                  {x.outcome === 'imported' && (x.status === 'draft' ? 'Importert som utkast' : 'Importert')}
                  {x.outcome === 'imported' && (x.image ? ', med bilde' : ', uten bilde')}
                  {x.outcome === 'skipped' && 'Hoppet over: finnes allerede'}
                  {x.outcome === 'error' && <span className="error">Feil: {x.message}</span>}
                  {x.outcome === 'imported' && x.message && ` (${x.message})`}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
