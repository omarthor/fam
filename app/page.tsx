import { requireUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const user = await requireUser();
  return (
    <main>
      <div className="card">
        <h1>Hei, {user.name}</h1>
        <p className="muted">Familieplanen er oppe. Oppskrifter, ukeplan og handleliste kommer her.</p>
        <form action="/logout" method="post">
          <button type="submit">Logg ut</button>
        </form>
      </div>
    </main>
  );
}
