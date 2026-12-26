'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Activity, ArrowLeft, ArrowLeftRight, Boxes, CodeXml, CreditCard, Ellipsis, KeyRound, LayoutGrid, Package, Repeat, ScrollText, Settings, Undo2, Users, Webhook, type LucideIcon } from 'lucide-react';
import { isActive, type NavItem } from '@/lib/nav';
import { ModalPanel } from './modal';

const ICONS: Record<string, LucideIcon> = { overview: LayoutGrid, transactions: ArrowLeftRight, payments: CreditCard, subscriptions: Repeat, refunds: Undo2, customers: Users, products: Package, projects: Boxes, apikeys: KeyRound, webhooks: Webhook, developers: CodeXml, logs: ScrollText, monitoring: Activity, settings: Settings };

const DOT: Record<string, string> = { Geld: 'bg-dot-green', Verkauf: 'bg-dot-orange', Technik: 'bg-violet' };

export function NavList({ items, onGo }: { items: NavItem[]; onGo?: () => void }) {
  const path = usePathname();
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <div className="grid gap-5">
      {groups.map((g) => (
        <div key={g} className="grid gap-0.5">
          {g && <p className="mb-1 flex items-center gap-2 px-3 text-[13px] font-semibold text-muted"><span className={`size-2 rounded-full ${DOT[g] ?? ''}`} aria-hidden />{g}</p>}
          {items.filter((i) => i.group === g).map((i) => {
            const Icon = ICONS[i.icon];
            return <Link key={i.href} href={i.href} onClick={onGo} className="side-link max-lg:min-h-12" aria-current={isActive(path, i.href) ? 'page' : undefined}><Icon className="ic" aria-hidden />{i.label}</Link>;
          })}
        </div>
      ))}
    </div>
  );
}

/** Schwebende Leiste auf Handy und Tablet, der Rest steckt hinter „Mehr“ */
export function TabBar({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  const main = ['/', '/transactions', '/customers', '/projects'].map((h) => items.find((i) => i.href === h)).filter((i): i is NavItem => !!i);
  const inMain = main.some((i) => isActive(path, i.href));
  return (
    <>
      <nav className="tabbar lg:hidden" aria-label="Hauptnavigation">
        {main.map((i) => { const Icon = ICONS[i.icon]; return <Link key={i.href} href={i.href} aria-current={isActive(path, i.href) ? 'page' : undefined}><Icon className="size-5" aria-hidden />{i.label}</Link>; })}
        <button type="button" aria-current={!inMain ? 'page' : undefined} aria-haspopup="dialog" onClick={() => setMore(true)}><Ellipsis className="size-5" aria-hidden />Mehr</button>
      </nav>
      {more && <ModalPanel title="Alle Bereiche" onClose={() => setMore(false)}><nav aria-label="Alle Bereiche"><NavList items={items} onGo={() => setMore(false)} /></nav></ModalPanel>}
    </>
  );
}

/** Titel der Seite. In Detailseiten führt er zurück zur Liste. */
export function PageTitle({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const item = items.find((i) => i.href !== '/' && isActive(path, i.href)) ?? items.find((i) => i.href === '/');
  if (!item) return <span />;
  const deep = path !== item.href && !path.startsWith('/settings');
  if (deep) return <Link href={item.href} className="-ml-2 inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full pr-3 pl-2 font-semibold text-text-2 hover:text-text"><ArrowLeft className="size-5" aria-hidden /><span className="truncate">{item.label}</span></Link>;
  return <h1 className="truncate">{item.label}</h1>;
}
