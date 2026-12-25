'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useTransition } from 'react';
import { RefreshCw } from 'lucide-react';
import { cx } from '@/lib/cx';
/** Lädt die Seite im Hintergrund neu, solange sie sichtbar ist */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') go(() => router.refresh()); }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return <button type="button" className="btn !bg-ink !text-white" onClick={() => go(() => router.refresh())} disabled={busy}><RefreshCw className={cx('ic', busy && 'spin')} aria-hidden />Jetzt prüfen</button>;
}
