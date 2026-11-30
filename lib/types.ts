export type Ingredient = {
  raw: string;
  quantity: number | null;
  quantityMax: number | null;
  unit: string | null;
  name: string;
  section: string | null;
};

export type SourceKind = 'manual' | 'instagram' | 'family' | 'web' | 'photo';

export type Recipe = {
  id: number;
  title: string;
  description: string;
  servings: number;
  prepMinutes: number | null;
  steps: string[];
  image: string | null;
  sourceUrl: string | null;
  sourceKind: SourceKind;
  status: 'draft' | 'ready';
  notes: string;
  sourceNote: string;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
  ingredients: Ingredient[];
  tags: string[];
};

export type RecipeSummary = Pick<Recipe, 'id' | 'title' | 'servings' | 'prepMinutes' | 'image' | 'status' | 'tags'>;
export type TagCount = { name: string; count: number };

export const SOURCE_LABELS: Record<SourceKind, string> = {
  manual: 'Skrevet inn selv',
  instagram: 'Instagram / sosiale medier',
  family: 'Familieoppskrift',
  web: 'Nettside',
  photo: 'Fra bilde',
};
