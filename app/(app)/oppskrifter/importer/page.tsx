import Link from 'next/link';
import { requireUser } from '@/lib/session';
import ImportForm from '@/components/ImportForm';
import { importRecipesAction } from '../import-action';

export const dynamic = 'force-dynamic';

export default async function ImportPage() {
  await requireUser();
  return (
    <>
      <p className="back"><Link href="/oppskrifter">← Oppskrifter</Link></p>
      <h1>Importer oppskrifter</h1>
      <p className="muted">
        Leser oppskriftsfiler (.md) laget fra skjermbilder. Oppskrifter med samme tittel som en dere
        allerede har, hoppes over, så det er trygt å importere samme mappe flere ganger. Utkast forblir utkast.
      </p>
      <ImportForm action={importRecipesAction} />
    </>
  );
}
