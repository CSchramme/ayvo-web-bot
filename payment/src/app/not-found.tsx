import Link from 'next/link';
import { Wordmark } from '@/components/brand';
export const metadata = { title: 'Nicht gefunden' };
export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-6 p-4">
      <Wordmark />
      <div className="card p-6 sm:p-9">
        <h1>Hier gibt es nichts</h1>
        <p className="mt-2 text-muted">Die Adresse stimmt nicht, oder der Eintrag wurde gelöscht.</p>
        <div className="mt-6 flex flex-wrap gap-2"><Link href="/" className="btn btn-main">Zur Übersicht</Link><Link href="/docs" className="btn">Zur Dokumentation</Link></div>
      </div>
    </main>
  );
}
