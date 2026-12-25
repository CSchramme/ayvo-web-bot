'use client';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cx } from '@/lib/cx';

type ModalApi = { close: () => void; setLocked: (v: boolean) => void };
const Ctx = createContext<ModalApi | null>(null);
export const useModal = () => useContext(Ctx);

/** Dialog mit eigenem Knopf. Inhalt entsteht bei jedem Öffnen neu. */
export function Modal({ trigger, triggerClass = 'btn', triggerLabel, title, text, wide, children }: { trigger: React.ReactNode; triggerClass?: string; triggerLabel?: string; title: string; text?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={triggerClass} aria-label={triggerLabel} title={triggerLabel} aria-haspopup="dialog" onClick={() => setOpen(true)}>{trigger}</button>
      {open && <ModalPanel title={title} text={text} wide={wide} onClose={() => setOpen(false)}>{children}</ModalPanel>}
    </>
  );
}

export function ModalPanel({ title, text, wide, hideTitle, onClose, children }: { title: string; text?: React.ReactNode; wide?: boolean; hideTitle?: boolean; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [locked, setLocked] = useState(false);
  const id = useId();
  const close = useCallback(() => ref.current?.close(), []);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    document.documentElement.classList.add('overflow-hidden');
    return () => document.documentElement.classList.remove('overflow-hidden');
  }, []);
  return (
    <dialog
      ref={ref}
      className={cx('modal', wide && 'wide')}
      aria-labelledby={id}
      onClose={(e) => { if (e.target === ref.current) onClose(); }}
      onCancel={(e) => { if (locked && e.target === ref.current) e.preventDefault(); }}
      onMouseDown={(e) => {
        if (locked || e.target !== ref.current) return;
        const r = ref.current.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      }}
    >
      <Ctx.Provider value={{ close, setLocked }}>
        <div className={hideTitle ? 'sr-only' : 'mb-5 flex items-start justify-between gap-4'}>
          <div>
            <h2 id={id} className="text-[22px]">{title}</h2>
            {text && <p className="mt-1.5 text-muted">{text}</p>}
          </div>
          {!hideTitle && !locked && <button type="button" className="btn-icon -mt-1.5 -mr-1.5" aria-label="Schließen" onClick={close}><X className="ic" /></button>}
        </div>
        {children}
      </Ctx.Provider>
    </dialog>
  );
}
