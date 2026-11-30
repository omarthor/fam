'use client';
import { useActionState } from 'react';
import { addMember, type MemberFormState } from '@/app/(app)/ukeplan/actions';

export default function MemberForm() {
  const [state, action, pending] = useActionState<MemberFormState, FormData>(addMember, { error: null });
  return (
    <form action={action} className="card">
      <h2>Legg til en person</h2>
      <label htmlFor="m-name">Navn</label>
      <input id="m-name" name="name" required maxLength={40} autoComplete="off" />
      <label className="check"><input type="radio" name="home" value="1" defaultChecked /> Bor hjemme</label>
      <label className="check"><input type="radio" name="home" value="0" /> Kommer på besøk</label>
      {state.error && <p className="error">{state.error}</p>}
      <button type="submit" disabled={pending}>{pending ? 'Lagrer…' : 'Legg til'}</button>
    </form>
  );
}
