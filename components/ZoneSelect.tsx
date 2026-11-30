'use client';
import { useTransition } from 'react';
import { moveToZone } from '@/app/(app)/handleliste/actions';

// Moves an item to another store zone; remembered for that item name from now on.
export default function ZoneSelect({ name, zone, zones }: { name: string; zone: string; zones: [string, string][] }) {
  const [pending, start] = useTransition();
  return (
    <select className="zone-select" value={zone} disabled={pending} aria-label={`Avdeling for ${name}`}
      onChange={(e) => { const z = e.target.value; start(() => moveToZone(name, z)); }}>
      {zones.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
    </select>
  );
}
