// Typed wrappers around the .mjs data layer for use in pages and actions.
import { getDb } from './db.mjs';
import * as recipes from './recipes.mjs';
import * as plan from './plan.mjs';
import * as shopping from './shopping.mjs';
import * as suggest from './suggest.mjs';
import * as planner from './planner.mjs';
import type { Recipe, RecipeSummary, TagCount, Member, PlanDay, PlanItem, OwnItem, Staple, WeekLock, PlanRule } from './types';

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

export function listOwnItems(): OwnItem[] {
  return shopping.listOwnItems(getDb()) as unknown as OwnItem[];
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
