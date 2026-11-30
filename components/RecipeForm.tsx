'use client';
import { useActionState, useMemo, useRef, useState } from 'react';
import { parseIngredientLines, formatIngredient, ingredientsToText } from '@/lib/ingredients.mjs';
import { SOURCE_LABELS, type Recipe, type SourceKind } from '@/lib/types';
import type { FormState } from '@/app/(app)/oppskrifter/actions';

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

const MAX_SIDE = 1600;

// Shrinks a phone photo in the browser (the server has no image tools). Falls back to the original.
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale === 1 && file.size < 1_500_000 && /jpeg|png|webp/.test(file.type)) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'bilde.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function RecipeForm({ action, recipe, allTags, submitLabel }:
  { action: Action; recipe?: Recipe; allTags: string[]; submitLabel: string }) {
  const [state, formAction, pending] = useActionState(action, { error: null });
  const v = state.values;
  const initial = {
    title: v?.title ?? recipe?.title ?? '',
    description: v?.description ?? recipe?.description ?? '',
    servings: v?.servings ?? String(recipe?.servings ?? 4),
    prepMinutes: v?.prepMinutes ?? (recipe?.prepMinutes != null ? String(recipe.prepMinutes) : ''),
    ingredientsText: v?.ingredientsText ?? (recipe ? ingredientsToText(recipe.ingredients) : ''),
    steps: v?.steps ?? recipe?.steps.join('\n') ?? '',
    tags: v ? v.tags.split(',').filter(Boolean) : recipe?.tags ?? [],
    newTags: v?.newTags ?? '',
    sourceUrl: v?.sourceUrl ?? recipe?.sourceUrl ?? '',
    notes: v?.notes ?? recipe?.notes ?? '',
    sourceNote: v?.sourceNote ?? recipe?.sourceNote ?? '',
    sourceKind: (v?.sourceKind ?? recipe?.sourceKind ?? 'manual') as SourceKind,
    draft: v ? v.draft === '1' : recipe?.status === 'draft',
  };
  // Remount fields when the server returns values, so defaultValue applies.
  const formKey = useMemo(() => JSON.stringify(v ?? {}), [v]);

  const [ingText, setIngText] = useState(initial.ingredientsText);
  const parsed = useMemo(() => parseIngredientLines(ingText), [ingText]);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const tagChoices = [...new Set([...allTags, ...initial.tags])];
  const kinds = (Object.keys(SOURCE_LABELS) as SourceKind[]).filter((k) => k !== 'photo' || initial.sourceKind === 'photo');

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) { setPreview(null); return; }
    setBusy(true);
    const small = await shrink(file);
    if (small !== file) {
      const dt = new DataTransfer();
      dt.items.add(small);
      input.files = dt.files;
    }
    setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(small); });
    setBusy(false);
  }

  return (
    <form action={formAction} className="card recipe-form" key={formKey}>
      {state.error && <p className="error" role="alert">{state.error}</p>}

      <label htmlFor="title">Tittel</label>
      <input id="title" name="title" required maxLength={200} defaultValue={initial.title} placeholder="F.eks. Fredagstaco" />

      <label htmlFor="image">Bilde</label>
      {(preview || recipe?.image) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="form-preview" src={preview ?? `/api/images/${recipe!.image}`} alt="" />
      )}
      <input id="image" ref={fileRef} name="image" type="file" accept="image/*" onChange={onFile} />
      {recipe?.image && !preview && (
        <label className="check"><input type="checkbox" name="removeImage" /> Fjern bildet</label>
      )}

      <label htmlFor="description">Kort beskrivelse</label>
      <textarea id="description" name="description" rows={2} defaultValue={initial.description} />

      <div className="row">
        <div>
          <label htmlFor="servings">Porsjoner</label>
          <input id="servings" name="servings" type="number" inputMode="numeric" min={1} max={100} required defaultValue={initial.servings} />
        </div>
        <div>
          <label htmlFor="prepMinutes">Tid (min)</label>
          <input id="prepMinutes" name="prepMinutes" type="number" inputMode="numeric" min={0} max={10000} defaultValue={initial.prepMinutes} />
        </div>
      </div>

      <label htmlFor="ingredientsText">Ingredienser</label>
      <p className="hint">Én per linje, f.eks. «400 g kjøttdeig», «½ ts salt» eller «salt og pepper». En linje som slutter med kolon, f.eks. «Saus:», blir en overskrift.</p>
      <textarea id="ingredientsText" name="ingredientsText" rows={8} defaultValue={initial.ingredientsText}
        onChange={(e) => setIngText(e.currentTarget.value)} placeholder={'400 g kjøttdeig\n1 pk tacokrydder\n1 boks mais'} />
      {parsed.length > 0 && (
        <details className="parsed">
          <summary>Slik leser appen ingrediensene ({parsed.length})</summary>
          <ul>
            {parsed.map((p, i) => {
              const f = formatIngredient(p, 1);
              return <li key={i}><span className="amount">{f.amount || '–'}</span> {f.name}</li>;
            })}
          </ul>
        </details>
      )}

      <label htmlFor="steps">Fremgangsmåte</label>
      <p className="hint">Ett steg per linje.</p>
      <textarea id="steps" name="steps" rows={8} defaultValue={initial.steps} />

      <label htmlFor="notes">Notater</label>
      <p className="hint">Tips, bytter og hva dere har endret.</p>
      <textarea id="notes" name="notes" rows={4} defaultValue={initial.notes} />

      <fieldset>
        <legend>Tagger</legend>
        <div className="chips">
          {tagChoices.map((t) => (
            <label key={t} className="chip-check">
              <input type="checkbox" name="tags" value={t} defaultChecked={initial.tags.includes(t)} />
              <span>{t}</span>
            </label>
          ))}
        </div>
        <label htmlFor="newTags" className="sub">Andre tagger (skill med komma)</label>
        <input id="newTags" name="newTags" defaultValue={initial.newTags} placeholder="f.eks. grill, jul" />
      </fieldset>

      <div>
        <div>
          <label htmlFor="sourceKind">Kilde</label>
          <select id="sourceKind" name="sourceKind" defaultValue={initial.sourceKind}>
            {kinds.map((k) => <option key={k} value={k}>{SOURCE_LABELS[k]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="sourceUrl">Lenke til kilden</label>
          <input id="sourceUrl" name="sourceUrl" type="url" inputMode="url" defaultValue={initial.sourceUrl} placeholder="https://" />
        </div>
        <div>
          <label htmlFor="sourceNote">Om kilden</label>
          <input id="sourceNote" name="sourceNote" defaultValue={initial.sourceNote} placeholder="F.eks. konto, kokebok eller «mormors»" />
        </div>
      </div>

      <label className="check"><input type="checkbox" name="draft" defaultChecked={initial.draft} /> Utkast (ikke ferdig)</label>

      <button type="submit" disabled={pending || busy}>{busy ? 'Gjør klar bildet…' : pending ? 'Lagrer…' : submitLabel}</button>
    </form>
  );
}
