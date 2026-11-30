'use client';
import { useOptimistic, useTransition } from 'react';
import { rateRecipe } from '@/app/(app)/oppskrifter/rating-action';

// Your own 1–5 stars for a recipe. Tap the same star again to take the rating back.
export default function StarRating({ recipeId, mine, avg, count, compact = false }:
  { recipeId: number; mine: number; avg?: number; count?: number; compact?: boolean }) {
  const [value, setValue] = useOptimistic(mine);
  const [, start] = useTransition();
  const set = (n: number) => start(async () => { const next = n === value ? 0 : n; setValue(next); await rateRecipe(recipeId, next); });
  return (
    <span className={compact ? 'stars compact' : 'stars'}>
      <span role="radiogroup" aria-label="Din vurdering">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} av 5`}
            className={n <= value ? 'star-btn on' : 'star-btn'} onClick={() => set(n)}>★</button>
        ))}
      </span>
      {!compact && count ? <span className="muted small"> Snitt {avg!.toFixed(1).replace('.', ',')} ({count})</span> : null}
    </span>
  );
}
