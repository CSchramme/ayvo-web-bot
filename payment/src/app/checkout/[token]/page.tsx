import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { ArrowLeft, Ban, CircleCheck, CircleX, Clock, FlaskConical, Hourglass, Undo2 } from 'lucide-react';
import { checkout } from '@/server';
import { env } from '@/server/env';
import type { CheckoutSession, PaymentStatus } from '@/server/contract';
import { Mark } from '@/components/brand';
import { CheckoutPay } from '@/components/checkout-form';
import { ProjectLogo } from '@/components/project-logo';
import { StatusWatch } from '@/components/status-watch';
import { brand } from '@/lib/colors';
import { dateTime, safeUrl } from '@/lib/format';
import { money } from '@/lib/money';
import { checkoutPreview } from '@/lib/preview';
import { readSearch, type Search } from '@/lib/query';

type Params = Promise<{ token: string }>;
/** Einmal je Aufruf laden, die Vorschau und die Seite brauchen dieselben Daten */
const load = cache(async (token: string) => (/^[A-Za-z0-9_-]{16,100}$/.test(token) ? checkout.get(token) : null));

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const base: Metadata = { title: 'Bezahlen', robots: { index: false, follow: false }, referrer: 'no-referrer' };
  const s = await load((await params).token);
  if (!s) return base;
  const { image, ...text } = checkoutPreview(s);
  return { ...base, description: text.description, metadataBase: new URL(env().APP_URL), openGraph: { ...text, type: 'website', locale: 'de_DE', images: [{ url: image }] }, twitter: { card: 'summary' } };
}

export default async function CheckoutPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { token } = await params;
  const s = await load(token);
  if (!s) notFound();
  const back = (await readSearch(searchParams)).zurueck === '1';
  const light = (await cookies()).get('ayvo_theme')?.value === 'light';
  const c = brand(s.project.primaryColor, s.project.accentColor, light);
  const demo = s.environment === 'DEMO';
  const amount = money(s.amountMinor, s.currency);
  const paying = s.status === 'CREATED' && !back;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1040px] flex-col px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] sm:px-8 sm:pt-8">
      {/* Werte sind in brand() streng als #RRGGBB geprüft */}
      <style nonce={(await headers()).get('x-nonce') ?? undefined}>{`:root{--co-main:${c.main};--co-on-main:${c.onMain};--co-mark:${c.mark};--co-on-mark:${c.onMark}}`}</style>
      {s.environment !== 'LIVE' && (
        <p className={`mb-6 flex items-center gap-3 rounded-[20px] px-5 py-3.5 text-[15px] text-ink ${demo ? 'bg-violet' : 'bg-blue'}`}><FlaskConical className="ic" aria-hidden /><span><b>{demo ? 'Demo-Zahlung.' : 'Test-Zahlung.'}</b> {demo ? 'Alles auf dieser Seite ist simuliert. Es wird nichts abgebucht.' : 'Läuft in der Mollie-Testumgebung. Es wird nichts abgebucht.'}</span></p>
      )}
      <main className="grid flex-1 content-start gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-10 md:pt-4">
        <section aria-label="Bestellung" className="md:sticky md:top-6 md:self-start md:pt-6">
          <div className="flex items-center gap-4">
            <ProjectLogo name={s.project.name} url={s.project.logoUrl} className="co-logo" />
            <div className="min-w-0"><p className="truncate text-[18px] font-bold">{s.project.name}</p>{s.project.description && <p className="line-clamp-2 text-[14px] text-muted">{s.project.description}</p>}</div>
          </div>
          <p className="num mt-6 text-[clamp(42px,8vw,64px)] leading-none font-bold tracking-[-0.035em] md:mt-12">{amount}</p>
          <h1 className="mt-3 !text-[19px] !font-semibold !tracking-normal text-text-2">{s.description}</h1>
          <p className="mt-6 hidden text-[14px] leading-relaxed text-muted md:block">
            {paying && s.expiresAt && <>Bezahlbar bis {dateTime(s.expiresAt)}.<br /></>}
            {s.project.supportEmail && <>Fragen zur Bestellung: <a className="textlink" href={`mailto:${s.project.supportEmail}`}>{s.project.supportEmail}</a></>}
          </p>
        </section>
        <section className="card self-start p-5 sm:p-8" aria-label={paying ? 'Bezahlen' : 'Stand der Zahlung'}>
          {paying ? <CheckoutPay token={s.token} demo={demo} methods={s.methods} amount={amount} customer={s.customer} /> : <Result s={s} amount={amount} back={back} />}
        </section>
      </main>
      <footer className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[13.5px] text-muted">
        <span className="inline-flex items-center gap-2"><Mark size={18} />Bezahlt wird über <span className="wordmark text-[12px] text-text-2">AYVO</span> Payment</span>
        {s.project.supportEmail && <a className="textlink md:hidden" href={`mailto:${s.project.supportEmail}`}>Hilfe zur Bestellung</a>}
      </footer>
    </div>
  );
}

const VIEW: Record<PaymentStatus, { icon: typeof Clock; tone: string; title: string; text: (project: string) => string }> = {
  CREATED: { icon: Clock, tone: 't-yellow', title: 'Noch nicht bezahlt', text: () => 'Wir haben noch keine Bestätigung vom Zahlungsanbieter. Hast du gerade bezahlt, dauert es nur einen Moment.' },
  PENDING: { icon: Clock, tone: 't-yellow', title: 'Zahlung wird geprüft', text: () => 'Der Zahlungsanbieter hat sie noch nicht bestätigt. Diese Seite aktualisiert sich von selbst, du kannst sie auch schließen.' },
  AUTHORIZED: { icon: Clock, tone: 't-blue', title: 'Zahlung ist vorgemerkt', text: (p) => `${p} zieht den Betrag ein, sobald deine Bestellung bearbeitet wird.` },
  PAID: { icon: CircleCheck, tone: 't-green', title: 'Zahlung erfolgreich', text: (p) => `Danke. ${p} weiß Bescheid.` },
  FAILED: { icon: CircleX, tone: 't-danger', title: 'Zahlung fehlgeschlagen', text: (p) => `Es wurde nichts abgebucht. Geh zurück zu ${p} und starte die Zahlung noch einmal, gern mit einer anderen Methode.` },
  CANCELED: { icon: Ban, tone: '!bg-raise-2', title: 'Zahlung abgebrochen', text: () => 'Es wurde nichts abgebucht.' },
  EXPIRED: { icon: Hourglass, tone: '!bg-raise-2', title: 'Zahlung abgelaufen', text: (p) => `Die Zeit zum Bezahlen ist vorbei, es wurde nichts abgebucht. Starte die Zahlung bei ${p} neu.` },
  PARTIALLY_REFUNDED: { icon: Undo2, tone: 't-violet', title: 'Teilweise erstattet', text: () => 'Ein Teil des Betrags ging an dich zurück.' },
  REFUNDED: { icon: Undo2, tone: 't-violet', title: 'Erstattet', text: () => 'Der ganze Betrag ging an dich zurück.' },
};
/** Zeigt nur, was der Server weiß. Die Rückkehr vom Anbieter allein bedeutet nichts. */
function Result({ s, amount, back }: { s: CheckoutSession; amount: string; back: boolean }) {
  const v = VIEW[s.status];
  const open = s.status === 'CREATED' || s.status === 'PENDING';
  const good = s.status === 'PAID' || s.status === 'AUTHORIZED' || open;
  const target = safeUrl(good ? s.returnUrl : s.cancelUrl ?? s.returnUrl) ?? safeUrl(s.project.websiteUrl);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] justify-items-center gap-2 py-4 text-center" role="status">
      <span key={s.status} className={`tile settle mb-3 !size-20 !rounded-[26px] [&_svg]:!size-9 ${v.tone}`}><v.icon aria-hidden /></span>
      <h2 className="!text-[26px] !tracking-[-0.02em]">{v.title}</h2>
      <p className="max-w-[40ch] text-text-2">{v.text(s.project.name)}</p>
      {s.refundedMinor > 0 && <p className="text-text-2">Erstattet: <b>{money(s.refundedMinor, s.currency)}</b> von {amount}</p>}
      <p className="mt-2 font-mono text-[13px] break-all text-muted">{s.paymentId}</p>
      <div className="mt-5 grid w-full grid-cols-[minmax(0,1fr)] gap-2">
        {target && <a className="btn co-pay w-full" href={target} rel="noreferrer"><ArrowLeft className="ic" aria-hidden /><span className="truncate">Zurück zu {s.project.name}</span></a>}
        {s.status === 'CREATED' && back && <Link className="btn w-full" href={`/checkout/${s.token}`} replace>Zahlung fortsetzen</Link>}
      </div>
      {open && <StatusWatch />}
    </div>
  );
}
