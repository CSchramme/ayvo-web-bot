import { redirect } from 'next/navigation';
import { CircleAlert, LogIn } from 'lucide-react';
import { auth } from '@/server';
import { AuthFrame, DocsLink } from '@/components/brand';
import { CodeForm } from '@/components/login-form';

export const metadata = { title: 'Anmelden' };
const ERRORS: Record<string, string> = {
  no_access: 'Dieses Discord-Konto ist nicht freigegeben. Ein Owner oder Admin kann dich unter Einstellungen, Personen mit deiner Discord-ID eintragen.',
  login_canceled: 'Die Anmeldung wurde abgebrochen.',
  login_expired: 'Die Anmeldung ist abgelaufen. Bitte versuch es noch einmal.',
  discord_unavailable: 'Discord antwortet gerade nicht. Bitte versuch es gleich noch einmal.',
  discord_rejected: 'Discord hat die Anmeldung abgelehnt. Bitte versuch es noch einmal.',
  rate_limited: 'Zu viele Versuche. Bitte warte 15 Minuten.',
};
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (await auth.current()) redirect('/');
  const q = String((await searchParams).fehler ?? ''), error = q ? ERRORS[q] ?? 'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.' : null;
  const foot = <>Du bindest Ayvo Payment in ein Projekt ein? Zur <DocsLink />.</>;
  if (!error && (await auth.pending())) return <AuthFrame title="Noch ein Schritt" text="Dein Discord-Konto stimmt. Jetzt fehlt nur der Code." foot={foot}><CodeForm /></AuthFrame>;
  return (
    <AuthFrame title="Anmelden" text="Mit dem Discord-Konto, das für Ayvo Payment freigegeben ist." foot={foot}>
      <div className="grid gap-4">
        {error && <p role="alert" className="note bad"><CircleAlert aria-hidden /><span>{error}</span></p>}
        {auth.ready()
          ? <a href="/auth/discord" className="btn btn-main !min-h-[50px] w-full"><LogIn className="ic" aria-hidden />Mit Discord anmelden</a>
          : <p className="note"><CircleAlert aria-hidden /><span>Die Anmeldung ist noch nicht eingerichtet. Auf dem Server fehlen <code>DISCORD_CLIENT_ID</code> und <code>DISCORD_CLIENT_SECRET</code> in <code>payment/.env</code>.</span></p>}
      </div>
    </AuthFrame>
  );
}
