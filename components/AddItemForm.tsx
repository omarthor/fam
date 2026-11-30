'use client';
import { useActionState, useEffect, useRef } from 'react';
import { addItem, type AddFormState } from '@/app/(app)/handleliste/actions';

// week: the list the item goes on (already moved past locked weeks); note says which.
export default function AddItemForm({ week, note }: { week: string; note: string }) {
  const [state, action, pending] = useActionState<AddFormState, FormData>(addItem, { error: null });
  const form = useRef<HTMLFormElement>(null);
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.at) { form.current?.reset(); name.current?.focus(); }
  }, [state.at]);
  return (
    <form ref={form} action={action} className="add-item">
      <input type="hidden" name="week" value={week} />
      <input ref={name} name="name" placeholder="Legg til vare" aria-label="Vare" required maxLength={100} autoComplete="off" enterKeyHint="done" />
      <input name="amount" placeholder="Mengde" aria-label="Mengde" maxLength={40} autoComplete="off" className="amount-input" />
      <button type="submit" className="button-small" disabled={pending} aria-label="Legg til">+</button>
      <p className="add-note muted small">{note}</p>
      {state.error && <p className="error">{state.error}</p>}
    </form>
  );
}
