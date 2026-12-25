'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export function SettingsTabs({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return <nav aria-label="Einstellungen" className="rail">{items.map((i) => <Link key={i.href} href={i.href} aria-current={path === i.href ? 'page' : undefined} className="choice shrink-0">{i.label}</Link>)}</nav>;
}
