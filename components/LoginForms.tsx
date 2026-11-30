'use client';
import { useActionState } from 'react';
import { createLogin, resetPassword, type LoginFormState } from '@/app/(app)/ukeplan/actions';

const init: LoginFormState = { error: null };

export function CreateLoginForm({ memberId, name }: { memberId: number; name: string }) {
  const [state, action, pending] = useActionState<LoginFormState, FormData>(createLogin.bind(null, memberId), init);
  return (
    <details className="login-form">
      <summary>Lag innlogging</summary>
      <form action={action}>
        <label htmlFor={`e-${memberId}`}>E-post for {name}</label>
        <input id={`e-${memberId}`} name="email" type="email" required autoComplete="off" />
        <label htmlFor={`p-${memberId}`}>Passord (minst 10 tegn)</label>
        <input id={`p-${memberId}`} name="password" type="text" required minLength={10} autoComplete="new-password" />
        <label className="check"><input type="checkbox" name="role" value="admin" /> Admin (kan lage innlogginger og endre alle oppskrifter)</label>
        {state.error && <p className="error">{state.error}</p>}
        {state.ok && <p className="ok">{state.ok}</p>}
        <button type="submit" disabled={pending}>{pending ? 'Lager…' : 'Lag innlogging'}</button>
      </form>
    </details>
  );
}

export function ResetPasswordForm({ memberId }: { memberId: number }) {
  const [state, action, pending] = useActionState<LoginFormState, FormData>(resetPassword.bind(null, memberId), init);
  return (
    <details className="login-form">
      <summary>Nytt passord</summary>
      <form action={action}>
        <label htmlFor={`r-${memberId}`}>Nytt passord (minst 10 tegn)</label>
        <input id={`r-${memberId}`} name="password" type="text" required minLength={10} autoComplete="new-password" />
        {state.error && <p className="error">{state.error}</p>}
        {state.ok && <p className="ok">{state.ok}</p>}
        <button type="submit" disabled={pending}>{pending ? 'Lagrer…' : 'Sett nytt passord'}</button>
      </form>
    </details>
  );
}
