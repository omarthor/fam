'use client';
import { useActionState, useEffect, useRef } from 'react';
import { addStaple, type AddFormState } from '@/app/(app)/handleliste/actions';

export default function StapleForm() {
  const [state, action, pending] = useActionState<AddFormState, FormData>(addStaple, { error: null });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.at) form.current?.reset(); }, [state.at]);
  return (
    <form ref={form} action={action} className="card">
      <h2>Ny basisvare</h2>
      <label htmlFor="s-name">Vare</label>
      <input id="s-name" name="name" required maxLength={60} autoComplete="off" placeholder="F.eks. havregryn" />
      <label htmlFor="s-cat">Kategori</label>
      <select id="s-cat" name="category" defaultValue="mat">
        <option value="mat">Mat</option>
        <option value="hygiene">Hygiene</option>
        <option value="vask">Vask og rengjøring</option>
        <option value="annet">Annet</option>
      </select>
      <label className="check"><input type="checkbox" name="essential" value="1" /> ★ Viktig, skal alltid være hjemme</label>
      <label className="check"><input type="checkbox" name="buyOnSale" value="1" /> Kjøp flere når det er tilbud</label>
      {state.error && <p className="error">{state.error}</p>}
      <button type="submit" disabled={pending}>{pending ? 'Lagrer…' : 'Legg til'}</button>
    </form>
  );
}
