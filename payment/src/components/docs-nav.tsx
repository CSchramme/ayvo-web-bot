'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
const ITEMS = [{ href: '/docs', label: 'Schnellstart' }, { href: '/docs/api', label: 'Referenz' }, { href: '/docs/webhooks', label: 'Webhooks' }, { href: '/docs/fehler', label: 'Fehlercodes' }, { href: '/docs/beispiele', label: 'Beispiele' }];
export function DocsNav() {
  const path = usePathname();
  return (
    <nav aria-label="Dokumentation" className="sticky top-0 z-10 bg-bg py-2 max-lg:-mx-4 max-lg:px-4 lg:top-6 lg:self-start lg:py-0">
      <div className="flex gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] lg:grid lg:gap-0.5 lg:p-0">{ITEMS.map((i) => <Link key={i.href} href={i.href} aria-current={path === i.href || (i.href === '/docs' && path === '/') ? 'page' : undefined} className="side-link flex-none max-lg:min-h-11 max-lg:bg-surface">{i.label}</Link>)}</div>
    </nav>
  );
}
