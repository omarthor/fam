import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { listMembers } from '@/lib/data';
import MemberForm from '@/components/MemberForm';
import { updateMember } from '../actions';

export const dynamic = 'force-dynamic';

export default async function FamilyPage() {
  await requireUser();
  const members = listMembers(true);
  const active = members.filter((m) => m.active);
  const removed = members.filter((m) => !m.active);

  return (
    <>
      <p className="back"><Link href="/ukeplan">← Ukeplan</Link></p>
      <h1>Familien</h1>
      <p className="muted">
        Den som bor hjemme, regnes med hver dag. Den som kommer på besøk, krysser du inn på dagene de er her.
        Porsjonene i ukeplanen og mengdene på handlelisten følger dette.
      </p>
      <ul className="card member-list">
        {active.length === 0 && <li className="muted">Ingen lagt inn ennå.</li>}
        {active.map((m) => (
          <li key={m.id}>
            <div>
              <strong>{m.name}</strong>
              <span className="muted small"> · {m.homeByDefault ? 'bor hjemme' : 'på besøk'}{m.userId ? '' : ' · ingen innlogging'}</span>
            </div>
            <div className="row-actions">
              <form action={updateMember.bind(null, m.id, { homeByDefault: !m.homeByDefault })}>
                <button type="submit" className="link-button">{m.homeByDefault ? 'Flyttet ut' : 'Bor hjemme'}</button>
              </form>
              <form action={updateMember.bind(null, m.id, { active: false })}>
                <button type="submit" className="link-button">Fjern</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      <MemberForm />
      {removed.length > 0 && (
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
