'use client';
import { useActionState, useEffect, useRef } from 'react';
import { addRule, type RuleFormState } from '@/app/(app)/ukeplan/planlegg/actions';

export default function RuleForm({ tags }: { tags: string[] }) {
  const [state, action, pending] = useActionState<RuleFormState, FormData>(addRule, { error: null });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.at) form.current?.reset(); }, [state.at]);
  return (
    <form ref={form} action={action} className="card rule-form">
      <h2>Ny regel</h2>
      <div className="rule-line">
        <select name="kind" aria-label="Minst eller maks" defaultValue="min">
          <option value="min">Minst</option>
          <option value="max">Maks</option>
        </select>
        <input name="perWeek" type="number" min={0} max={7} defaultValue={2} aria-label="Antall" required />
        <span>×</span>
        <input name="tag" list="rule-tags" placeholder="fisk, lett, sunn …" aria-label="Tagg" required autoComplete="off" />
        <span>per uke</span>
      </div>
      <datalist id="rule-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
      <div className="row">
        <div>
          <label htmlFor="r-from">Fra (valgfritt)</label>
          <input id="r-from" name="validFrom" type="date" />
        </div>
        <div>
          <label htmlFor="r-to">Til (valgfritt)</label>
          <input id="r-to" name="validTo" type="date" />
        </div>
      </div>
      {state.error && <p className="error">{state.error}</p>}
      <button type="submit" disabled={pending}>{pending ? 'Lagrer…' : 'Legg til regel'}</button>
    </form>
  );
}
