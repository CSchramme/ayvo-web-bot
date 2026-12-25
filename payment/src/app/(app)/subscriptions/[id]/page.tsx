import Link from 'next/link';
import { ArrowLeftRight, Ban, CircleCheck, CircleX, Repeat } from 'lucide-react';
import { auth, payments, subscriptions } from '@/server';
import { cancelSubscription, simulateRenewal } from '@/app/_actions/money';
import { CopyButton } from '@/components/copy';
import { ActionButton, ActionForm, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { Card, Empty, Facts, PaymentRows, Pill, Tile } from '@/components/ui';
import { date, dateTime, ENV_INFO, interval, safeUrl, SUBSCRIPTION_STATUS } from '@/lib/format';
import { load } from '@/lib/load';
import { money } from '@/lib/money';

export const metadata = { title: 'Abo' };
export default async function SubscriptionPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await load(auth.require('subscriptions.read'));
  const s = await load(subscriptions.get(actor, decodeURIComponent((await params).id)));
  const st = SUBSCRIPTION_STATUS[s.status];
  const write = actor.permissions.includes('subscriptions.write');
  const running = s.status === 'ACTIVE' || s.status === 'PAST_DUE';
  // Wartet das Abo auf die erste Zahlung, führt deren Bezahlseite weiter.
  const first = s.status === 'PENDING' ? s.payments.find((p) => ['CREATED', 'PENDING'].includes(p.status)) : undefined;
  const link = first ? safeUrl((await payments.get(actor, first.id)).checkoutUrl) : null;
  return (
    <div className="grid gap-4">
      <div className="card pad flex flex-wrap items-center gap-5">
        <Tile icon={Repeat} tone={st.tone} className="!size-16 !rounded-[20px] [&_svg]:!size-7" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="num !text-[clamp(28px,3.6vw,38px)]">{money(s.amountMinor, s.currency)} <span className="text-[0.55em] font-semibold text-muted">{interval(s.interval)}</span></h1>
          <p className="mt-1 truncate text-text-2">{s.description}</p>
          <p className="mt-2.5 flex flex-wrap gap-1.5"><Pill tone={st.tone}>{st.label}</Pill><Pill tone={ENV_INFO[s.environment].tone}>{s.environment}</Pill></p>
        </div>
        {write && (running || s.status === 'PENDING') && (
          <div className="flex flex-wrap gap-2">
            {link && <CopyButton value={link} label="Link zur ersten Zahlung" className="btn btn-main" />}
            <Modal trigger={<><Ban className="ic" aria-hidden />Kündigen</>} triggerClass="btn btn-danger" title="Abo kündigen?" text="Es wird ab sofort nichts mehr abgebucht. Schon bezahlte Beträge bleiben bestehen."><ActionForm action={cancelSubscription} fields={{ id: s.id }}><FormEnd submit="Abo kündigen" cancel="Weiterlaufen lassen" danger /></ActionForm></Modal>
          </div>
        )}
      </div>
      {s.environment === 'DEMO' && running && write && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-violet p-5 text-ink sm:px-6">
          <div><h2>Nächste Abbuchung simulieren</h2><p className="mt-0.5 text-[14.5px]">Nur im Demo-Modus. So siehst du, was dein Projekt bei Erfolg und Fehlschlag bekommt.</p></div>
          <div className="flex flex-wrap gap-2">
            <ActionButton action={simulateRenewal} fields={{ id: s.id, outcome: 'paid' }} className="btn !bg-ink !text-white"><CircleCheck className="ic" aria-hidden />Bezahlt</ActionButton>
            <ActionButton action={simulateRenewal} fields={{ id: s.id, outcome: 'failed' }} className="btn !bg-ink !text-white"><CircleX className="ic" aria-hidden />Fehlgeschlagen</ActionButton>
          </div>
        </div>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title="Abbuchungen" flush>{s.payments.length ? <PaymentRows items={s.payments} compact /> : <Empty icon={ArrowLeftRight} title="Noch keine Abbuchung" />}</Card>
        <Card title="Angaben"><Facts items={[
          ['Abonummer', <code key="i">{s.id}</code>], ['Kunde', <Link key="c" className="textlink" href={`/customers/${s.customer.id}`}>{s.customer.name || s.customer.email}</Link>], ['Projekt', s.project.name],
          s.product && ['Produkt', s.product.name], ['Nächste Abbuchung', s.nextPaymentAt ? date(s.nextPaymentAt) : 'Keine'], s.failedPayments > 0 && ['Fehlgeschlagen', `${s.failedPayments} in Folge`],
          ['Angelegt', dateTime(s.createdAt)], s.canceledAt && ['Gekündigt', dateTime(s.canceledAt)],
        ]} /></Card>
      </div>
    </div>
  );
}
