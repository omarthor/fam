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

export type Member = { id: number; name: string; userId: number | null; homeByDefault: boolean; active: boolean; email: string | null; role: 'admin' | 'member' | null };

export type PlanDay = {
  date: string;
  dayName: string;
  recipe: { id: number; title: string; servings: number; image: string | null } | null;
  guests: number;
  people: { memberId: number; name: string; home: boolean }[];
  servings: number;
  likedBy: string[];
  dislikedBy: string[];
  myVote: number;
  votedOut: boolean;
  suggested: boolean;
};

export type WeekLock = { lockedAt: string; lockedBy: string | null };

export type PlanItem = { key: string; name: string; amount: string; recipes: string[]; state: 'checked' | 'have' | null };
export type OwnItem = { id: number; name: string; amount: string; week: string; stapleId: number | null; checkedAt: string | null; checked: boolean; addedBy: string | null };
export type StapleCategory = 'mat' | 'hygiene' | 'vask' | 'annet';
export type Staple = { id: number; name: string; category: StapleCategory; essential: boolean; buyOnSale: boolean; onList: boolean };

export type PlanRule = { id: number; tag: string; kind: 'min' | 'max'; perWeek: number; validFrom: string | null; validTo: string | null };
export type RuleResult = { tag: string; kind: 'min' | 'max'; wanted: number; got: number; met: boolean; recipesWithTag: number };
export type WeekReport = { week: string; locked: boolean; filled: number; empty: number; repeats: number; rules: RuleResult[] };

export type ShopEntry =
  | { kind: 'own'; zone: string; item: OwnItem }
  | { kind: 'plan'; zone: string; item: PlanItem; own?: OwnItem };

export type RatingInfo = { avg: number; count: number; mine: number };
export type Favourites = {
  people: { userId: number; name: string; ratings: { recipeId: number; title: string; stars: number }[] }[];
  family: { recipeId: number; title: string; avg: number; count: number }[];
};
