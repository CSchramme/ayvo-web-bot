'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
/** Fragt den Server nach dem Stand, erst schnell, dann seltener. Hört nach 20 Minuten auf. */
export function StatusWatch() {
  const router = useRouter();
  useEffect(() => {
    const start = Date.now();
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      const age = Date.now() - start;
      if (age > 1_200_000) return;
      t = setTimeout(() => { if (document.visibilityState === 'visible') router.refresh(); next(); }, age < 90_000 ? 3000 : 12_000);
    };
    const back = () => { if (document.visibilityState === 'visible') router.refresh(); };
    document.addEventListener('visibilitychange', back);
    next();
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', back); };
  }, [router]);
  return null;
}
