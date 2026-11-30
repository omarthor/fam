// Typed wrappers around the .mjs data layer for use in pages and actions.
import { getDb } from './db.mjs';
import * as recipes from './recipes.mjs';
import * as plan from './plan.mjs';
import * as shopping from './shopping.mjs';
import * as suggest from './suggest.mjs';
import * as planner from './planner.mjs';
import * as zones from './zones.mjs';
import * as ratings from './ratings.mjs';
import * as review from './review.mjs';
import type { Recipe, RecipeSummary, TagCount, Member, PlanDay, PlanItem, OwnItem, Staple, WeekLock, PlanRule, ShopEntry, RatingInfo, Favourites } from './types';

export function getRecipe(id: number): Recipe | null {
  if (!Number.isInteger(id) || id < 1) return null;
  return recipes.getRecipe(getDb(), id) as unknown as Recipe | null;
}

export function listRecipes(opts: { q?: string; tags?: string[]; limit?: number } = {}): RecipeSummary[] {
  return recipes.listRecipes(getDb(), opts) as unknown as RecipeSummary[];
}

export function listTags(): TagCount[] {
  return recipes.listTags(getDb()) as unknown as TagCount[];
}

export function countRecipes(): number {
  return Number(recipes.countRecipes(getDb()));
}

// --- Plan and shopping ---------------------------------------------------------

export function listMembers(includeInactive = false): Member[] {
  return plan.listMembers(getDb(), { includeInactive }) as unknown as Member[];
}

export function getWeek(start: string, userId: number | null = null): PlanDay[] {
  return plan.getWeek(getDb(), start, userId) as unknown as PlanDay[];
}

export function getLock(week: string): WeekLock | null {
  return plan.getLock(getDb(), week) as WeekLock | null;
}

export function planItems(week: string): PlanItem[] {
  return shopping.planItems(getDb(), week) as unknown as PlanItem[];
}

export function listOwnItems(week?: string): OwnItem[] {
  return shopping.listOwnItems(getDb(), week ?? null) as unknown as OwnItem[];
}

export function targetWeek(week?: string): string {
  return shopping.targetWeek(getDb(), week ?? null);
}

export function listStaples(): Staple[] {
  return shopping.listStaples(getDb()) as unknown as Staple[];
}


export type TagSuggestion = { id: number; title: string; tags: string[]; suggested: string[] };
export type SimilarRecipe = RecipeSummary & { score: number; reasons: string[] };

export function tagSuggestions(): TagSuggestion[] {
  return suggest.tagSuggestions(getDb()) as TagSuggestion[];
}

export function similarRecipes(recipeId: number, exclude: number[] = []): SimilarRecipe[] {
  return suggest.similarRecipes(getDb(), recipeId, { exclude }) as unknown as SimilarRecipe[];
}

export function listRules(): PlanRule[] {
  return planner.listRules(getDb()) as unknown as PlanRule[];
}

// Own items and the week's plan items in one list, grouped by store zone in walking order.
export function shoppingByZone(own: OwnItem[], plan: PlanItem[]): { zone: string; label: string; entries: ShopEntry[] }[] {
  const db = getDb();
  const overrides = zones.zoneOverrides(db);
  const cats = new Map((db.prepare('SELECT id, category FROM staples').all() as { id: number; category: string }[]).map((r) => [r.id, r.category]));
  // Something added by hand that is also in a dinner shows once, on the dinner's row.
  const planEntries = plan.map((item) => ({ kind: 'plan' as const, zone: zones.zoneFor(item.name, overrides), item, own: undefined as OwnItem | undefined }));
  const byKey = new Map(planEntries.map((e) => [e.item.key, e]));
  const entries: ShopEntry[] = [...planEntries];
  for (const item of own) {
    const match = byKey.get(shopping.normName(item.name));
    if (match && !match.own) { match.own = item; continue; }
    entries.push({ kind: 'own' as const, zone: zones.zoneFor(item.name, overrides, item.stapleId ? cats.get(item.stapleId) ?? null : null), item });
  }
  const done = (e: ShopEntry) => (e.kind === 'own' ? e.item.checked : e.item.state === 'checked');
  return zones.ZONES
    .map(([zone, label]) => ({
      zone,
      label,
      entries: entries.filter((e) => e.zone === zone)
        .sort((a, b) => Number(done(a)) - Number(done(b)) || a.item.name.localeCompare(b.item.name, 'nb')),
    }))
    .filter((g) => g.entries.length > 0);
}

export function ratingsFor(recipeIds: number[], userId: number): Map<number, RatingInfo> {
  return ratings.ratingsFor(getDb(), recipeIds, userId) as Map<number, RatingInfo>;
}

export function favourites(): Favourites {
  return ratings.favourites(getDb()) as Favourites;
}

export type ReviewRecipe = { id: number; title: string; image: string | null; avg: number; count: number };
export function reviewList(): { pending: ReviewRecipe[]; kept: ReviewRecipe[]; hidden: ReviewRecipe[] } {
  return review.reviewList(getDb()) as { pending: ReviewRecipe[]; kept: ReviewRecipe[]; hidden: ReviewRecipe[] };
}
export function excludedRecipeIds(): Set<number> {
  return review.excludedIds(getDb()) as Set<number>;
}
export function hiddenRecipeIds(): Set<number> {
  return review.hiddenIds(getDb()) as Set<number>;
}
export function lowRatingMode(): 'lt3' | 'le3' {
  return review.lowRatingMode(getDb()) as 'lt3' | 'le3';
}
