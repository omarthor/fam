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
        Leser oppskriftsfiler (.md) laget fra skjermbilder. Finnes oppskriften fra før, blir den oppdatert med
        teksten i filen. Den beholder bildet sitt og plassen i ukeplanen. Det er trygt å importere samme mappe flere ganger.
        Har oppskrifter fått nytt navn, ta med omdøpingslisten (omdoeping.md), så finner appen de gamle.
      </p>
      <ImportForm action={importRecipesAction} />
    </>
  );
}
