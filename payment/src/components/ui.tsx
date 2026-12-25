import Link from 'next/link';
import { ChevronRight, CircleCheck, CircleDashed, CircleX, Clock, Hourglass, Undo2, Ban, ShieldCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PaymentRow, PaymentStatus } from '@/server/contract';
import { cx } from '@/lib/cx';
import { count, methodLabel, PAYMENT_STATUS, when, type Tone } from '@/lib/format';
import { money } from '@/lib/money';
import { withParams } from '@/lib/query';

export const pillTone: Record<Tone, string> = { green: 'p-green', yellow: 'p-yellow', violet: 'p-violet', blue: 'p-blue', danger: 'p-danger', none: '' };
export const tileTone: Record<Tone, string> = { green: 't-green', yellow: 't-yellow', violet: 't-violet', blue: 't-blue', danger: 't-danger', none: '' };
export const Pill = ({ tone = 'none', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) => <span className={cx('pill', pillTone[tone], className)}>{children}</span>;

export const STATUS_ICON: Record<PaymentStatus, LucideIcon> = { CREATED: CircleDashed, PENDING: Clock, AUTHORIZED: ShieldCheck, PAID: CircleCheck, FAILED: CircleX, CANCELED: Ban, EXPIRED: Hourglass, PARTIALLY_REFUNDED: Undo2, REFUNDED: Undo2 };
export function Tile({ icon: Icon, tone = 'none', className }: { icon: LucideIcon; tone?: Tone; className?: string }) {
  return <span className={cx('tile', tileTone[tone], className)}><Icon aria-hidden /></span>;
}

export function Card({ title, action, children, className, flush }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx('card min-w-0', className)}>
      {title && <header className={cx('flex min-h-11 items-center justify-between gap-3 px-5 pt-4 sm:px-6', !flush && 'pb-1')}><h2>{title}</h2>{action}</header>}
      <div className={flush ? '' : cx('pad', !!title && '!pt-3')}>{children}</div>
    </section>
  );
}
export const More = ({ href, children }: { href: string; children: React.ReactNode }) => <Link href={href} className="-mr-3 inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[14.5px] font-semibold text-muted hover:text-text">{children}<ChevronRight className="ic" aria-hidden /></Link>;

export function Empty({ icon: Icon, title, children, tone = 'none' }: { icon: LucideIcon; title: string; children?: React.ReactNode; tone?: Tone }) {
  return (
    <div className="grid justify-items-center gap-2 px-6 py-14 text-center">
      <Tile icon={Icon} tone={tone} className="mb-2 !size-14 !rounded-[18px]" />
      <p className="text-[17px] font-bold">{title}</p>
      {children && <div className="max-w-[46ch] text-muted">{children}</div>}
    </div>
  );
}

/** Kopfzeile der Spalten (nur auf breiten Schirmen) */
export function RowHead({ cols }: { cols: string[] }) {
  return <div className="row-head" aria-hidden><span /><>{cols.map((c) => <span key={c}>{c}</span>)}</></div>;
}
export const Rows = ({ cols = 0, children, className, label }: { cols?: 0 | 1 | 2 | 3; children: React.ReactNode; className?: string; label?: string }) => <ul className={cx('rows', cols > 0 && `c${cols}`, className)} aria-label={label}>{children}</ul>;
export function Row({ tile, title, sub, cols = [], end, href, chevron = !!href }: { tile: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; cols?: React.ReactNode[]; end?: React.ReactNode; href?: string; chevron?: boolean }) {
  return (
    <li className="row">
      {tile}
      <div className="min-w-0">
        <p className="truncate font-semibold">{href ? <Link href={href} className="row-link">{title}</Link> : title}</p>
        {sub && <p className="truncate text-[13.5px] text-muted">{sub}</p>}
      </div>
      {cols.map((c, i) => <div key={i} className="row-col truncate">{c}</div>)}
      <div className="row-end">{end}{chevron && <ChevronRight className="ic text-muted" aria-hidden />}</div>
    </li>
  );
}
export function Amount({ minor, currency, below }: { minor: number; currency: string; below?: React.ReactNode }) {
  return <div className="grid justify-items-end gap-0.5"><span className="num font-semibold">{money(minor, currency)}</span>{below}</div>;
}

export function PaymentRows({ items, compact, showProject = true }: { items: PaymentRow[]; compact?: boolean; showProject?: boolean }) {
  return (
    <>
      {!compact && <div className="px-2 pt-2 c3"><RowHead cols={['Zahlung', showProject ? 'Projekt' : 'Bestellnummer', 'Methode', 'Datum', 'Betrag']} /></div>}
      <Rows cols={compact ? 0 : 3} className={compact ? '' : '!pt-0'}>
        {items.map((p) => {
          const s = PAYMENT_STATUS[p.status];
          const who = p.customer?.name || p.customer?.email || 'Ohne Kundendaten';
          return (
            <Row
              key={p.id}
              href={`/transactions/${p.id}`}
              tile={<Tile icon={STATUS_ICON[p.status]} tone={s.tone} />}
              title={p.description}
              sub={compact ? `${s.label}, ${who}` : <><span className="narrow">{s.label}, </span>{who}</>}
              cols={compact ? [] : [showProject ? p.project.name : p.orderId ?? 'Keine', methodLabel(p.method), when(p.createdAt)]}
              end={<Amount minor={p.amountMinor} currency={p.currency} below={<span className="text-[13px] text-muted">{compact ? when(p.createdAt) : <><span className="narrow">{when(p.createdAt)}</span><span className="broad">{s.label}</span></>}</span>} />}
            />
          );
        })}
      </Rows>
    </>
  );
}

export function Pager({ path, search, page, pageSize, total, param = 'seite' }: { path: string; search: Record<string, string | undefined>; page: number; pageSize: number; total: number; param?: string }) {
  if (total <= pageSize) return total ? <p className="px-6 pt-1 pb-5 text-sm text-muted">{count(total)} {total === 1 ? 'Eintrag' : 'Einträge'}</p> : null;
  const last = Math.ceil(total / pageSize);
  const link = (n: number) => withParams(path, search, { [param]: n > 1 ? String(n) : undefined });
  return (
    <nav aria-label="Seiten" className="flex flex-wrap items-center justify-between gap-3 px-4 pt-1 pb-4 sm:px-5">
      <span className="num text-sm text-muted">{count((page - 1) * pageSize + 1)} bis {count(Math.min(page * pageSize, total))} von {count(total)}</span>
      <span className="flex gap-2">
        {page > 1 ? <Link className="btn" href={link(page - 1)}>Zurück</Link> : <span className="btn" aria-disabled="true">Zurück</span>}
        {page < last ? <Link className="btn" href={link(page + 1)}>Weiter</Link> : <span className="btn" aria-disabled="true">Weiter</span>}
      </span>
    </nav>
  );
}
/** Reiter als Pillen (Verweise) */
export function LinkTabs({ items, label }: { items: { href: string; label: string; on: boolean; count?: number }[]; label: string }) {
  return (
    <nav aria-label={label} className="rail">
      {items.map((i) => <Link key={i.href} href={i.href} scroll={false} aria-current={i.on ? 'page' : undefined} className="choice shrink-0">{i.label}{i.count !== undefined && <span className="num opacity-65">{count(i.count)}</span>}</Link>)}
    </nav>
  );
}
export const Toolbar = ({ children }: { children: React.ReactNode }) => <div className="toolbar mb-4 flex flex-wrap items-start justify-between gap-3">{children}</div>;
export function Facts({ items }: { items: ([string, React.ReactNode] | null | false | undefined | '')[] }) {
  return <dl className="facts">{items.filter(Boolean).map((i) => { const [k, v] = i as [string, React.ReactNode]; return <div key={k}><dt>{k}</dt><dd>{v}</dd></div>; })}</dl>;
}
/** Anteil als Balken, reines SVG */
export function Bar({ part, label }: { part: number; label?: string }) {
  const w = Math.max(part > 0 ? 1.5 : 0, Math.min(100, part * 100));
  return <svg className="bar" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} preserveAspectRatio="none"><rect className="plot-col" width={`${w}%`} height="8" rx="4" /></svg>;
}
