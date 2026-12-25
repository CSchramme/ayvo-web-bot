'use client';
import { useEffect, useId, useRef, useState } from 'react';

/** Aufklappfläche unter einem Knopf, auf dem Handy als Blatt am unteren Rand */
export function Menu({ trigger, triggerClass, label, children, panelClass = 'pop' }: { trigger: React.ReactNode; triggerClass: string; label: string; children: React.ReactNode; panelClass?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={box} className="relative" onBlur={(e) => { if (open && e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" className={triggerClass} aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{trigger}</button>
      {open && <div id={id} className={panelClass} onClick={(e) => { if ((e.target as HTMLElement).closest('a, [data-close]')) setOpen(false); }}>{children}</div>}
    </div>
  );
}
