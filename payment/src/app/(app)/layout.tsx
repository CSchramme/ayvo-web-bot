import Link from 'next/link';
import { cookies } from 'next/headers';
import { Info, TriangleAlert } from 'lucide-react';
import { auth, notifications } from '@/server';
import { CsrfProvider } from '@/components/form';
import { NavList, TabBar } from '@/components/nav';
import { Wordmark } from '@/components/brand';
import { ThemeButton, TopBar } from '@/components/topbar';
import { providerState, viewEnv } from '@/lib/env';
import { NAV } from '@/lib/nav';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await auth.require();
  const [provider, view, notes, jar] = await Promise.all([providerState(), viewEnv(), notifications.list(actor), cookies()]);
  const items = NAV.filter((i) => !i.permission || actor.permissions.includes(i.permission));
  const light = jar.get('ayvo_theme')?.value === 'light';
  const manages = actor.permissions.includes('provider.manage');
  return (
    <CsrfProvider token={actor.csrfToken}>
      <a href="#inhalt" className="btn btn-main fixed top-3 left-3 z-50 -translate-y-24 focus:translate-y-0">Zum Inhalt</a>
      <div className="lg:grid lg:grid-cols-[244px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-line px-3 lg:flex">
          <Link href="/" className="flex min-h-20 flex-none items-center px-3" aria-label="Ayvo Payment, Übersicht"><Wordmark /></Link>
          <nav aria-label="Hauptnavigation"><NavList items={items} /></nav>
          <div className="sticky bottom-0 mt-auto bg-bg py-3"><div className="mx-3 mb-2.5 h-px bg-line" /><ThemeButton light={light} /></div>
        </aside>
        <div className="mx-auto w-full max-w-[1320px] min-w-0 px-4 pb-32 sm:px-6 lg:px-8 lg:pb-14">
          <TopBar actor={actor} items={items} view={view} mode={provider.mode} light={light} notes={notes} />
          {!provider.healthy && provider.mode !== 'DEMO' && (
            <p role="alert" className="note bad mb-4"><TriangleAlert aria-hidden /><span><b>Mollie ist gerade nicht erreichbar.</b> Neue Zahlungen schlagen fehl, bis die Verbindung wieder steht. Es wird nichts als Demo-Zahlung verbucht.{manages && <> <Link href="/settings" className="textlink font-semibold">Verbindung prüfen</Link></>}</span></p>
          )}
          {view !== provider.mode && <p className="note mb-4"><Info aria-hidden /><span>Du siehst Daten aus <b>{view}</b>. Neue Zahlungen laufen gerade in <b>{provider.mode}</b>.</span></p>}
          <main id="inhalt">{children}</main>
        </div>
      </div>
      <TabBar items={items} />
    </CsrfProvider>
  );
}
