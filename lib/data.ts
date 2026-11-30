// Typed wrappers around the .mjs data layer for use in pages and actions.
import { getDb } from './db.mjs';
import * as recipes from './recipes.mjs';
import type { Recipe, RecipeSummary, TagCount } from './types';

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
