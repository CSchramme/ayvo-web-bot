'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { cx } from '@/lib/cx';

/** Filterzeile: jede Änderung lädt die Liste neu, leere Felder kommen nicht in die Adresse. */
export function FilterForm({ children, keep, more, active = 0 }: { children: React.ReactNode; more?: boolean; active?: number; keep?: Record<string, string | undefined> }) {
  const router = useRouter();
  const path = usePathname();
  const [busy, go] = useTransition();
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const submit = () => {
    clearTimeout(timer.current);
    if (!form.current) return;
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(keep ?? {})) if (v) p.set(k, v);
    for (const [k, v] of new FormData(form.current)) if (String(v).trim()) p.set(k, String(v).trim());
    go(() => router.replace(p.size ? `${path}?${p}` : path, { scroll: false }));
  };
  return (
    <form
      ref={form}
      role="search"
      aria-busy={busy}
      className={cx('flex min-w-0 flex-1 flex-wrap gap-2', busy && 'opacity-70', more && 'f-more', open && 'f-open')}
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      onChange={(e) => {
        clearTimeout(timer.current);
        const el = e.target as unknown as HTMLInputElement;
        // Auswahlfelder sofort, Text und Datum nach kurzer Pause
        if (el.tagName === 'SELECT') submit(); else timer.current = setTimeout(submit, el.type === 'date' ? 700 : 350);
      }}
    >
      {children}
      {more && <button type="button" className="btn f-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><SlidersHorizontal className="ic" aria-hidden />{active ? `Filter (${active})` : 'Filter'}</button>}
    </form>
  );
}
export function SearchField({ value, placeholder }: { value?: string; placeholder: string }) {
  return (
    <div className="f-search relative min-w-0 flex-1 basis-44 sm:max-w-80 sm:flex-1 sm:basis-52">
      <Search className="ic pointer-events-none absolute top-[15px] left-4 text-muted" aria-hidden />
      <input type="search" name="q" defaultValue={value} placeholder={placeholder} aria-label={placeholder} className="input pl-11" autoComplete="off" />
    </div>
  );
}
export function FilterSelect({ name, label, value, all, options }: { name: string; label: string; value?: string; all: string; options: { value: string; label: string }[] }) {
  return (
    <select name={name} aria-label={label} defaultValue={value ?? ''} className="input min-w-0 flex-1 basis-36 sm:max-w-52 sm:flex-none sm:w-auto">
      <option value="">{all}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
export function FilterDate({ name, label, value }: { name: string; label: string; value?: string }) {
  return (
    <label className="grid min-w-0 flex-1 gap-1 text-sm text-muted sm:flex sm:flex-none sm:items-center sm:gap-2">
      {label}
      <input type="date" name={name} defaultValue={value} className="input w-full min-w-0 sm:w-40" />
    </label>
  );
}
