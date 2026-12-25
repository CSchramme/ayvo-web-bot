'use client';
import { useEffect } from 'react';
import { TriangleAlert } from 'lucide-react';

export function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const digest = (error as { digest?: string } | null)?.digest;
  return (
    <div className="card grid justify-items-center gap-3 px-6 py-16 text-center">
      <span className="tile t-danger !size-14 !rounded-[18px]"><TriangleAlert aria-hidden /></span>
      <h1 className="mt-2 !text-[24px]">Diese Seite lädt gerade nicht</h1>
      <p className="max-w-[44ch] text-muted">Deine Daten sind davon nicht betroffen. Versuch es noch einmal. Bleibt es dabei, hilft diese Nummer im Serverprotokoll weiter{digest ? ':' : '.'}</p>
      {digest && <code className="rounded-xl bg-raise px-3 py-1.5">{digest}</code>}
      <button type="button" className="btn btn-main mt-2" onClick={() => retry()}>Noch einmal versuchen</button>
    </div>
  );
}
