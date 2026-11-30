import Link from 'next/link';
import { requireUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function Page() {
  await requireUser();
  return (
    <>
      <h1>Ukeplan</h1>
      <div className="card">
        <p><span className="badge">Kommer snart</span></p>
        <p>Her kommer ukens middager og snacks, tilpasset hvem som er hjemme hver dag.</p>
        <p className="muted">Først bygger vi opp oppskriftsamlingen, for det er den alt annet henter fra.</p>
        <Link href="/oppskrifter" className="button">Til oppskriftene</Link>
      </div>
    </>
  );
}
