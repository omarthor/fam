import type { ReactNode } from 'react';
import Link from 'next/link';
import { requireUser } from '@/lib/session';
import BottomNav from '@/components/BottomNav';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return (
    <>
      <header className="topbar">
        <Link href="/" className="brand">Familieplanen</Link>
        <form action="/logout" method="post">
          <button type="submit" className="link-button">Logg ut</button>
        </form>
      </header>
      <main className="app">{children}</main>
      <BottomNav />
    </>
  );
}
