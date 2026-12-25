'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Boxes, Package, Repeat, Search, Users, X, type LucideIcon } from 'lucide-react';
import { searchAll, type Hit } from '@/app/_actions/shell';
import { cx } from '@/lib/cx';
import { useCsrf } from './form';
import { ModalPanel } from './modal';

const KIND: Record<string, { icon: LucideIcon; label: string }> = { payment: { icon: ArrowLeftRight, label: 'Zahlung' }, customer: { icon: Users, label: 'Kunde' }, project: { icon: Boxes, label: 'Projekt' }, subscription: { icon: Repeat, label: 'Abo' }, product: { icon: Package, label: 'Produkt' } };

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) setOpen(true); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="Suchen" className="flex h-11 w-11 items-center justify-center gap-3 rounded-full bg-raise text-muted hover:bg-raise-2 xl:w-64 xl:justify-start xl:px-4">
        <Search className="ic text-text xl:text-muted" aria-hidden /><span className="hidden flex-1 text-left text-[14.5px] xl:inline">Suchen</span><kbd className="hidden font-sans text-[13px] xl:inline">Strg K</kbd>
      </button>
      {open && <ModalPanel title="Suchen" hideTitle wide onClose={() => setOpen(false)}><SearchBox onGo={() => setOpen(false)} /></ModalPanel>}
    </>
  );
}

function SearchBox({ onGo }: { onGo: () => void }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<{ q: string; hits: Hit[]; error?: string } | null>(null);
  const [active, setActive] = useState(0);
  const csrf = useCsrf();
  const router = useRouter();
  const turn = useRef(0);
  const q = text.trim();
  useEffect(() => {
    if (q.length < 2) { turn.current++; setState(null); return; }
    const mine = ++turn.current;
    const t = setTimeout(async () => {
      const r = await searchAll(csrf, q).catch(() => ({ hits: [], error: 'Die Suche ist gerade nicht erreichbar.' }));
      if (mine === turn.current) { setState({ q, ...r }); setActive(0); }
    }, 220);
    return () => clearTimeout(t);
  }, [q, csrf]);
  const go = (h?: Hit) => { if (h) { onGo(); router.push(h.href); } };
  const hits = state?.hits ?? [];
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="ic pointer-events-none absolute top-[15px] left-4 text-muted" aria-hidden />
          <input
            autoFocus type="text" enterKeyHint="search" className="input pl-11" placeholder="Nummer, Name, E-Mail oder Bestellung" autoComplete="off" spellCheck={false}
            role="combobox" aria-label="Suchen" aria-expanded={hits.length > 0} aria-controls="treffer" aria-activedescendant={hits.length ? `treffer-${active}` : undefined}
            value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              if (e.key === 'Enter') { e.preventDefault(); go(hits[active]); }
            }}
          />
        </div>
        <button type="button" className="btn-icon" aria-label="Schließen" onClick={onGo}><X className="ic" /></button>
      </div>
      <div id="treffer" role="listbox" aria-label="Treffer" className="-mx-2 grid min-h-40 content-start">
        {hits.map((h, i) => {
          const k = KIND[h.type] ?? KIND.payment;
          return (
            <div key={`${h.type}-${h.id}`} id={`treffer-${i}`} role="option" aria-selected={i === active} className={cx('flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2', i === active && 'bg-raise')} onMouseMove={() => setActive(i)} onClick={() => go(h)}>
              <k.icon className="ic text-muted" aria-hidden />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{h.title}</span><span className="block truncate text-[13.5px] text-muted">{h.subtitle}</span></span>
              <span className="text-[13px] text-muted">{k.label}</span>
            </div>
          );
        })}
      </div>
      <p role="status" className={cx('text-center text-muted', hits.length > 0 && 'sr-only')}>
        {state?.error ?? (state && !hits.length ? `Nichts gefunden zu „${state.q}“.` : hits.length ? `${hits.length} Treffer` : 'Gib mindestens zwei Zeichen ein. Gesucht wird in der angezeigten Umgebung.')}
      </p>
    </div>
  );
}
