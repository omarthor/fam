'use client';
import { useActionState, useEffect, useRef } from 'react';
import { addItem, type AddFormState } from '@/app/(app)/handleliste/actions';

export default function AddItemForm() {
  const [state, action, pending] = useActionState<AddFormState, FormData>(addItem, { error: null });
  const form = useRef<HTMLFormElement>(null);
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.at) { form.current?.reset(); name.current?.focus(); }
  }, [state.at]);
  return (
    <form ref={form} action={action} className="add-item">
      <input ref={name} name="name" placeholder="Legg til vare" aria-label="Vare" required maxLength={100} autoComplete="off" enterKeyHint="done" />
      <input name="amount" placeholder="Mengde" aria-label="Mengde" maxLength={40} autoComplete="off" className="amount-input" />
      <button type="submit" className="button-small" disabled={pending} aria-label="Legg til">+</button>
      {state.error && <p className="error">{state.error}</p>}
    </form>
  );
}
