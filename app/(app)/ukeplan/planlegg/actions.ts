'use server';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db.mjs';
import { requireAdmin } from '@/lib/session';
import { ValidationError } from '@/lib/recipes.mjs';
import * as planner from '@/lib/planner.mjs';
import type { WeekReport } from '@/lib/types';

const refresh = () => { revalidatePath('/ukeplan'); revalidatePath('/handleliste'); revalidatePath('/'); };

export type RuleFormState = { error: string | null; at?: number };

export async function addRule(_prev: RuleFormState, fd: FormData): Promise<RuleFormState> {
  await requireAdmin();
  try {
    planner.addRule(getDb(), {
      tag: String(fd.get('tag') ?? ''),
      kind: String(fd.get('kind') ?? 'min'),
      perWeek: String(fd.get('perWeek') ?? ''),
      validFrom: String(fd.get('validFrom') ?? '') || null,
      validTo: String(fd.get('validTo') ?? '') || null,
    });
  } catch (err) {
    if (err instanceof ValidationError) return { error: err.message };
    throw err;
  }
  revalidatePath('/ukeplan/planlegg');
  return { error: null, at: Date.now() };
}

export async function deleteRule(id: number) {
  await requireAdmin();
  planner.deleteRule(getDb(), id);
  revalidatePath('/ukeplan/planlegg');
}

export type GenerateState = { error: string | null; report?: WeekReport[]; cleared?: number };

export async function generateAction(_prev: GenerateState, fd: FormData): Promise<GenerateState> {
  const user = await requireAdmin();
  const from = String(fd.get('from') ?? '');
  try {
    if (fd.get('clear')) {
      const cleared = planner.clearSuggestions(getDb(), from, { weeks: Number(fd.get('weeks') ?? 4) });
      refresh();
      return { error: null, cleared };
    }
    const report = planner.generate(getDb(), from, { weeks: Number(fd.get('weeks') ?? 1), userId: user.id }) as unknown as WeekReport[];
    refresh();
    return { error: null, report };
  } catch (err) {
    if (err instanceof ValidationError) return { error: err.message };
    throw err;
  }
}
