'use client';
import { useOptimistic, useTransition, type ReactNode } from 'react';

// A shopping-list row that ticks instantly and saves in the background.
export default function CheckRow({ checked, onToggle, children, extra }:
  { checked: boolean; onToggle: () => Promise<void>; children: ReactNode; extra?: ReactNode }) {
  const [optimistic, setOptimistic] = useOptimistic(checked);
  const [, startTransition] = useTransition();
  return (
    <li className={optimistic ? 'shop-row checked' : 'shop-row'}>
      <button type="button" className="shop-check" aria-pressed={optimistic}
        onClick={() => startTransition(async () => { setOptimistic(!optimistic); await onToggle(); })}>
        <span className="box" aria-hidden="true">{optimistic ? '✓' : ''}</span>
        <span className="shop-text">{children}</span>
      </button>
      {extra}
    </li>
  );
}
