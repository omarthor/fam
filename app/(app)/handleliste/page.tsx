import Link from 'next/link';
import { requireUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function Page() {
  await requireUser();
  return (
    <>
      <h1>Handleliste</h1>
      <div className="card">
        <p><span className="badge">Kommer snart</span></p>
        <p>Her kommer den felles handlelisten, laget fra ukeplanen, der alle kan legge til, stemme og krysse av.</p>
        <p className="muted">Først bygger vi opp oppskriftsamlingen, for det er den alt annet henter fra.</p>
        <Link href="/oppskrifter" className="button">Til oppskriftene</Link>
      </div>
    </>
  );
}
