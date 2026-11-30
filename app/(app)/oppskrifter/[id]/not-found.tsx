import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="card empty">
      <p>Fant ikke oppskriften. Kanskje den er slettet.</p>
      <Link href="/oppskrifter">Til oppskriftene</Link>
    </div>
  );
}
