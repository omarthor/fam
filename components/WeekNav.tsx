import Link from 'next/link';
import { addDays, weekLabel, resolveWeek } from '@/lib/plan.mjs';

export default function WeekNav({ week, base }: { week: string; base: string }) {
  const current = resolveWeek(null);
  return (
    <nav className="week-nav" aria-label="Velg uke">
      <Link href={`${base}?uke=${addDays(week, -7)}`} className="week-arrow" aria-label="Forrige uke">‹</Link>
      <div className="week-label">
        <strong>{weekLabel(week)}</strong>
        {week !== current && <Link href={base} className="small">Til denne uka</Link>}
      </div>
      <Link href={`${base}?uke=${addDays(week, 7)}`} className="week-arrow" aria-label="Neste uke">›</Link>
    </nav>
  );
}
