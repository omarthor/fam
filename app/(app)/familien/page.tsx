import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { listMembers } from '@/lib/data';
import MemberForm from '@/components/MemberForm';
import { CreateLoginForm, ResetPasswordForm, RoleForm } from '@/components/LoginForms';
import { updateMember } from '../ukeplan/actions';

export const dynamic = 'force-dynamic';

export default async function FamilyPage() {
  const user = await requireUser();
  const isAdmin = user.role === 'admin';
  const members = listMembers(true);
  const active = members.filter((m) => m.active);
  const removed = members.filter((m) => !m.active);

  return (
    <>
      <p className="back"><Link href="/">← Hjem</Link></p>
      <h1>Familien</h1>
      <p className="muted">
        Den som bor hjemme, regnes med hver dag. Den som kommer på besøk, krysser du inn på dagene de er her.
        Porsjonene i ukeplanen og mengdene på handlelisten følger dette.
      </p>
      <p className="muted small">
        Med innlogging kan en person handle fra listen, legge til varer og stemme på middager.
        {isAdmin ? ' Som admin lager du innloggingen her og gir passordet videre.' : ' En admin lager innlogginger.'}
      </p>
      <ul className="card member-list">
        {active.length === 0 && <li className="muted">Ingen lagt inn ennå.</li>}
        {active.map((m) => (
          <li key={m.id} className="member">
            <div>
              <strong>{m.name}</strong>
              <span className="muted small"> · {m.homeByDefault ? 'bor hjemme' : 'på besøk'}</span>
              <div className="muted small">
                {m.userId ? <>Logger inn med {m.email}{m.role === 'admin' && <span className="badge badge-inline">Admin</span>}</> : 'Ingen innlogging'}
              </div>
              {isAdmin && (m.userId ? <ResetPasswordForm memberId={m.id} /> : <CreateLoginForm memberId={m.id} name={m.name} />)}
              {isAdmin && m.userId && <RoleForm memberId={m.id} name={m.name} isAdmin={m.role === 'admin'} isMe={m.userId === user.id} />}
            </div>
            {isAdmin && <div className="row-actions">
              <form action={updateMember.bind(null, m.id, { homeByDefault: !m.homeByDefault })}>
                <button type="submit" className="link-button">{m.homeByDefault ? 'Flyttet ut' : 'Bor hjemme'}</button>
              </form>
              <form action={updateMember.bind(null, m.id, { active: false })}>
                <button type="submit" className="link-button">Fjern</button>
              </form>
            </div>}
          </li>
        ))}
      </ul>
      {isAdmin && <p className="center"><Link href="/familien/favoritter">★ Se hvem som liker hva</Link></p>}
      {isAdmin && <MemberForm />}
      {isAdmin && removed.length > 0 && (
        <section>
          <h2>Fjernet</h2>
          <ul className="card member-list">
            {removed.map((m) => (
              <li key={m.id}>
                <span>{m.name}</span>
                <form action={updateMember.bind(null, m.id, { active: true })}>
                  <button type="submit" className="link-button">Legg til igjen</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
