'use client';
import { createContext, useContext, useState } from 'react';
import { cx } from '@/lib/cx';
import { CopyButton } from './copy';

// Kleine Hervorhebung ohne Bibliothek: Kommentare, Texte, Schlüsselwörter
const PART = /((?<!:)\/\/[^\n]*|^[ \t]*#[^\n]*|(?<=\s)# [^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(const|let|await|async|function|return|import|from|if|new|throw|export|type|def|class|echo|curl|except|raise|try|catch|for|in|not|or|and|true|false|null|None|True|False)\b/gm;
function paint(code: string) {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const m of code.matchAll(PART)) {
    if (m.index > at) out.push(code.slice(at, m.index));
    out.push(<span key={m.index} className={m[1] ? 'text-muted' : m[2] ? 'text-green-text' : 'text-violet-text'}>{m[0]}</span>);
    at = m.index + m[0].length;
  }
  out.push(code.slice(at));
  return out;
}
export function Code({ code, title }: { code: string; title?: string }) {
  return (
    <figure className="overflow-hidden rounded-[20px] bg-raise">
      <figcaption className="flex min-h-12 items-center justify-between gap-3 pr-1 pl-5"><span className="truncate text-[13.5px] text-muted">{title}</span><CopyButton value={code} iconOnly label="Code kopieren" done="Code kopiert" className="btn-icon btn-bare hover:!bg-raise-2" /></figcaption>
      <pre className="code !rounded-none !bg-transparent !pt-0" tabIndex={0}><code>{paint(code)}</code></pre>
    </figure>
  );
}
const Lang = createContext<{ lang: string; set: (l: string) => void }>({ lang: 'curl', set: () => {} });
/** Gewählte Sprache gilt für alle Beispiele der Dokumentation */
export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, set] = useState('curl');
  return <Lang.Provider value={{ lang, set }}>{children}</Lang.Provider>;
}
export type Sample = { lang: string; label: string; code: string };
export function CodeTabs({ samples }: { samples: Sample[] }) {
  const { lang, set } = useContext(Lang);
  const now = samples.find((s) => s.lang === lang) ?? samples[0];
  return (
    <div className="overflow-hidden rounded-[20px] bg-raise">
      <div className="flex items-center gap-1 pr-1">
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto p-1.5" role="group" aria-label="Sprache">
          {samples.map((s) => <button key={s.lang} type="button" aria-pressed={s.lang === now.lang} onClick={() => set(s.lang)} className={cx('min-h-11 flex-none rounded-full px-4 text-[13.5px] font-semibold', s.lang === now.lang ? 'bg-[var(--main)] text-[var(--on-main)]' : 'text-muted hover:text-text')}>{s.label}</button>)}
        </div>
        <CopyButton key={now.lang} value={now.code} iconOnly label="Code kopieren" done="Code kopiert" className="btn-icon btn-bare hover:!bg-raise-2" />
      </div>
      <pre className="code !rounded-none !bg-transparent !pt-2" tabIndex={0}><code>{paint(now.code)}</code></pre>
    </div>
  );
}
