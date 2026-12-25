'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { count, plural } from '@/lib/format';
import { money } from '@/lib/money';

type Point = { date: string; revenueMinor: number; count: number };
const H = 220, TOP = 14, BOTTOM = 26;
const DAY = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const LONG = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const HOUR = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const label = (d: string, long = false) => (d.length === 10 ? (long ? LONG : DAY).format(new Date(`${d}T00:00:00Z`)) : `${HOUR.format(new Date(d))} Uhr`);

/** Runde Achsenschritte: 1, 2 oder 5 mal Zehnerpotenz */
function ticks(max: number, whole: number): number[] {
  if (max <= 0) return [0];
  const raw = Math.max(max / 3, whole);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(whole, [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/** Säulen je Tag, eine Messgröße zur Zeit. Mit Zeiger, Tastatur und als Tabelle ablesbar. */
export function SeriesChart({ series, currency }: { series: Point[]; currency: string }) {
  const [mode, setMode] = useState<'revenue' | 'count'>('revenue');
  const [width, setWidth] = useState(0);
  const [on, setOn] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    see.observe(el);
    return () => see.disconnect();
  }, []);
  const values = useMemo(() => series.map((p) => (mode === 'revenue' ? p.revenueMinor : p.count)), [series, mode]);
  const scale = useMemo(() => ticks(Math.max(0, ...values), mode === 'revenue' ? 100 : 1), [values, mode]);
  const top = scale[scale.length - 1] || 1;
  const left = mode === 'revenue' ? 58 : 34;
  const w = width || 640;
  const slot = (w - left) / Math.max(1, series.length);
  const bar = Math.min(24, Math.max(2, slot - Math.max(2, slot * 0.28)));
  const y = (v: number) => TOP + (H - TOP - BOTTOM) * (1 - v / top);
  const every = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor((w - left) / 74))));
  const point = on === null ? null : series[on];
  const say = (p: Point) => (mode === 'revenue' ? money(p.revenueMinor, currency) : plural(p.count, 'Zahlung', 'Zahlungen'));
  const move = (d: number) => setOn((i) => Math.max(0, Math.min(series.length - 1, i === null ? series.length - 1 : i + d)));
  const tipX = on === null ? 0 : Math.max(76, Math.min(w - 76, left + slot * (on + 0.5)));
  return (
    <div>
      <div className="mb-4 inline-flex gap-1 rounded-full bg-raise p-1" role="group" aria-label="Messgröße">
        {(['revenue', 'count'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className="choice !min-h-9 max-lg:!min-h-11 !bg-transparent aria-pressed:!bg-[var(--main)]">{m === 'revenue' ? 'Umsatz' : 'Anzahl'}</button>)}
      </div>
      <div
        ref={box} className="relative rounded-xl" tabIndex={0} role="group"
        aria-label={`${mode === 'revenue' ? 'Umsatz' : 'Zahlungen'} im Zeitverlauf, mit Pfeiltasten ablesen`}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); move(1); } else if (e.key === 'Escape') setOn(null); }}
        onBlur={() => setOn(null)}
        onPointerLeave={() => setOn(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.floor((e.clientX - r.left - left) / slot); setOn(i >= 0 && i < series.length ? i : null); }}
      >
        <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} preserveAspectRatio="xMinYMin meet" className={cx('block', !width && 'invisible')} aria-hidden>
          {scale.map((t) => (
            <g key={t}>
              <line x1={left} x2={w} y1={y(t)} y2={y(t)} stroke="var(--line)" />
              <text x={left - 10} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--muted)" className="num">{mode === 'revenue' ? money(t, currency, true) : count(t)}</text>
            </g>
          ))}
          <g key={mode} className="plot-rise">
            {values.map((v, i) => {
              if (v <= 0) return null;
              const x = left + slot * i + (slot - bar) / 2, h = Math.max(2, y(0) - y(v)), r = Math.min(4, bar / 2, h);
              return <path key={i} className={cx('plot-col', on === i && 'on')} d={`M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />;
            })}
          </g>
          {series.map((p, i) => (i % every === 0 ? <text key={p.date} x={left + slot * (i + 0.5)} y={H - 6} textAnchor={i === 0 && slot < 40 ? 'start' : 'middle'} fontSize="12" fill="var(--muted)">{label(p.date).replace(' Uhr', '')}</text> : null))}
        </svg>
        {point && (
          <div className="pointer-events-none absolute top-0 z-10 w-max max-w-44 -translate-x-1/2 rounded-2xl bg-[var(--main)] px-3.5 py-2 text-[13px] leading-snug text-[var(--on-main)]" style={{ left: tipX }}>
            <b className="block text-[15px]">{say(point)}</b>{label(point.date, true)}
          </div>
        )}
        <p className="sr-only" aria-live="polite">{point ? `${label(point.date, true)}: ${say(point)}` : ''}</p>
      </div>
      <details className="group mt-2">
        <summary className="inline-flex min-h-11 items-center text-[14px] font-medium text-muted hover:text-text">Als Tabelle</summary>
        <div className="max-h-72 overflow-y-auto rounded-2xl bg-raise px-4 py-2">
          <table className="num w-full text-[14px]">
            <thead><tr className="text-left text-muted"><th className="py-1.5 font-medium">Zeit</th><th className="py-1.5 text-right font-medium">Umsatz</th><th className="py-1.5 text-right font-medium">Zahlungen</th></tr></thead>
            <tbody>{series.map((p) => <tr key={p.date} className="border-t border-line"><td className="py-1.5">{label(p.date)}</td><td className="text-right">{money(p.revenueMinor, currency)}</td><td className="text-right">{count(p.count)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
