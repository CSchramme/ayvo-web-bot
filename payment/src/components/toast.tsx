'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

type Toast = { id: number; text: string; bad?: boolean };
const Ctx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const next = useRef(1);
  const show = useCallback((text: string, bad?: boolean) => {
    const id = next.current++;
    setItems((list) => [...list.slice(-2), { id, text, bad }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), bad ? 7000 : 4000);
  }, []);
  // Als Popover liegt die Meldung auch über geöffneten Dialogen.
  useEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (items.length) el.showPopover();
  }, [items]);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div ref={box} popover="manual" className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={t.bad ? 'toast bad' : 'toast'}>{t.text}</div>)}
      </div>
    </Ctx.Provider>
  );
}
