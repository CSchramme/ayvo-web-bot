import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { Wordmark } from '@/components/brand';
import { env } from '@/server/env';
import { LangProvider } from '@/components/code';
import { DocsNav } from '@/components/docs-nav';

export const metadata: Metadata = { title: { default: 'Dokumentation', template: '%s | Ayvo Payment Dokumentation' }, description: 'Zahlungen über die Ayvo Payment API anlegen, Webhooks prüfen, Fehler verstehen.' };
export default async function DocsLayout({ children }: { children: React.ReactNode }) {
  await cookies(); // je Anfrage rendern, damit die Nonce der Sicherheitsrichtlinie passt
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-20 sm:px-8">
      <a href="#inhalt" className="btn btn-main fixed top-3 left-3 z-50 -translate-y-24 focus:translate-y-0">Zum Inhalt</a>
      <header className="flex min-h-20 items-center justify-between gap-4 pt-[env(safe-area-inset-top)]"><Link href="/docs" className="flex min-h-11 items-center" aria-label="Ayvo Payment, Dokumentation"><Wordmark /></Link><a href={`${env().APP_URL}/`} className="btn">Zum Dashboard</a></header>
      <div className="lg:grid lg:grid-cols-[212px_minmax(0,1fr)] lg:gap-12">
        <DocsNav />
        <main id="inhalt" className="docs min-w-0 pt-6 lg:pt-2"><LangProvider>{children}</LangProvider></main>
      </div>
    </div>
  );
}
