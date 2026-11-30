import Link from 'next/link';
import { requireUser } from '@/lib/session';
import { redirect } from 'next/navigation';
import { listRules, listTags } from '@/lib/data';
import { addDays, resolveWeek, weekLabel, shortDate } from '@/lib/plan.mjs';
import RuleForm from '@/components/RuleForm';
import GenerateForm from '@/components/GenerateForm';
import { deleteRule } from './actions';

export const dynamic = 'force-dynamic';

export default async function PlannerPage() {
  const me = await requireUser();
  if (me.role !== 'admin') redirect('/ukeplan');
  const rules = listRules();
  const tags = listTags().filter((t) => t.count > 0 && t.name !== 'middag').map((t) => t.name);
  const current = resolveWeek(null);
  const weeks = Array.from({ length: 5 }, (_, i) => {
    const w = addDays(current, i * 7);
    return { value: w, label: i === 0 ? `Denne uka (${weekLabel(w).split(' · ')[0]})` : weekLabel(w) };
  });

  return (
    <>
      <p className="back"><Link href="/ukeplan">← Ukeplan</Link></p>
      <h1>Planlegg</h1>
      <p className="muted">
        Regler sier hva en uke bør inneholde, for eksempel minst 2 fisk og 2 lette middager. Planleggeren følger dem så godt
        oppskriftene tillater, unngår samme middag innen 14 dager (så sant det finnes nok oppskrifter), hopper over middager som nylig ble stemt ut eller har lave stjerner, og foretrekker de dere har likt.
      </p>

      <section>
        <h2>Regler</h2>
        {rules.length === 0 ? (
          <p className="muted small">Ingen regler ennå. Uten regler blir ukene bare variert.</p>
        ) : (
          <ul className="card rule-list">
            {rules.map((r) => (
              <li key={r.id}>
                <span>
                  <strong>{r.kind === 'min' ? 'Minst' : 'Maks'} {r.perWeek} × {r.tag}</strong> per uke
                  {(r.validFrom || r.validTo) && (
                    <span className="muted small"> · {r.validFrom ? shortDate(r.validFrom) : '…'} – {r.validTo ? shortDate(r.validTo) : '…'}</span>
                  )}
                </span>
                <form action={deleteRule.bind(null, r.id)}>
                  <button type="submit" className="row-x" aria-label="Slett regelen">×</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <RuleForm tags={tags} />
      </section>

      <GenerateForm weeks={weeks} />
    </>
  );
}
