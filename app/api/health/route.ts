import { getDb } from '@/lib/db.mjs';

export const dynamic = 'force-dynamic';

// Public on purpose: used by deploy and uptime checks. Reveals nothing private.
export function GET() {
  try {
    const row = getDb().prepare('SELECT max(id) AS v FROM schema_migrations').get() as unknown as { v: number | null };
    return Response.json({ ok: true, schema: row?.v ?? 0 });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
