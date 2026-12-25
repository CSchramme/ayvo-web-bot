import Link from 'next/link';
import { Ban, ExternalLink, RefreshCw, Undo2 } from 'lucide-react';
import { auth, payments } from '@/server';
import { cancelPayment, refreshPayment } from '@/app/_actions/money';
import { CopyButton } from '@/components/copy';
import { ActionButton, ActionForm, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { RefundForm } from '@/components/refund-form';
import { Amount, Card, Facts, Pill, Row, Rows, STATUS_ICON, Tile } from '@/components/ui';
import { dateTime, ENV_INFO, eventLabel, methodLabel, PAYMENT_STATUS, REFUND_STATUS, safeUrl, when } from '@/lib/format';
import { load } from '@/lib/load';
import { money } from '@/lib/money';

export const metadata = { title: 'Zahlung' };
export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await load(auth.require('payments.read'));
  const p = await load(payments.get(actor, decodeURIComponent((await params).id)));
  const s = PAYMENT_STATUS[p.status];
  const can = (x: (typeof actor.permissions)[number]) => actor.permissions.includes(x);
  const open = ['CREATED', 'PENDING', 'AUTHORIZED'].includes(p.status);
  const link = safeUrl(p.checkoutUrl);
  const rest = p.amountMinor - p.refundedMinor;
  return (
    <div className="grid gap-4">
      <div className="card pad flex flex-wrap items-center gap-5">
        <Tile icon={STATUS_ICON[p.status]} tone={s.tone} className="!size-16 !rounded-[20px] [&_svg]:!size-7" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="num !text-[clamp(30px,4vw,42px)]">{money(p.amountMinor, p.currency)}</h1>
          <p className="mt-1 truncate text-text-2">{p.description}</p>
          <p className="mt-2.5 flex flex-wrap gap-1.5"><Pill tone={s.tone}>{s.label}</Pill><Pill tone={ENV_INFO[p.environment].tone}>{p.environment}</Pill>{p.isDemoData && <Pill>Beispieldaten</Pill>}</p>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          {open && link && <CopyButton value={link} label="Link kopieren" className="btn btn-main" />}
          {open && link && <a className="btn" href={link} target="_blank" rel="noreferrer"><ExternalLink className="ic" aria-hidden />Bezahlseite</a>}
          {p.canRefund && can('refunds.create') && (
            <Modal trigger={<><Undo2 className="ic" aria-hidden />Erstatten</>} triggerClass="btn btn-main" title="Geld erstatten" text={p.environment === 'LIVE' ? 'Das Geld geht wirklich zurück an die zahlende Person.' : p.environment === 'DEMO' ? 'Demo: Die Erstattung wird nur simuliert.' : 'Test: Die Erstattung läuft über die Mollie-Testumgebung.'}>
              <RefundForm paymentId={p.id} rest={rest} currency={p.currency} />
            </Modal>
          )}
          {p.provider === 'MOLLIE' && <ActionButton action={refreshPayment} fields={{ id: p.id }}><RefreshCw className="ic" aria-hidden />Status abfragen</ActionButton>}
          {p.canCancel && can('payments.write') && (
            <Modal trigger={<><Ban className="ic" aria-hidden />Abbrechen</>} triggerClass="btn btn-danger" title="Zahlung abbrechen?" text="Der Link zur Bezahlseite funktioniert danach nicht mehr. Das lässt sich nicht zurücknehmen.">
              <ActionForm action={cancelPayment} fields={{ id: p.id }}><FormEnd submit="Zahlung abbrechen" cancel="Offen lassen" danger /></ActionForm>
            </Modal>
          )}
        </div>
      </div>
      {p.failureReason && <p className="note bad"><span><b>Grund:</b> {p.failureReason}</span></p>}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card title="Angaben">
          <Facts items={[
            ['Zahlungsnummer', <span key="a" className="inline-flex items-center gap-1 font-mono text-[13.5px]">{p.id}<CopyButton value={p.id} iconOnly label="Zahlungsnummer kopieren" className="btn-icon btn-bare -my-2.5" /></span>],
            ['Bestellnummer', p.orderId ?? 'Keine'],
            ['Projekt', can('projects.read') ? <Link key="p" className="textlink" href={`/projects/${p.project.id}`}>{p.project.name}</Link> : p.project.name],
            ['Kunde', p.customer ? <Link key="k" className="textlink" href={`/customers/${p.customer.id}`}>{p.customer.name || p.customer.email}</Link> : 'Ohne Kundendaten'],
            p.product && ['Produkt', p.product.name],
            p.subscriptionId && ['Abo', <Link key="s" className="textlink" href={`/subscriptions/${p.subscriptionId}`}>Abo öffnen</Link>],
            ['Methode', methodLabel(p.method)],
            p.refundedMinor > 0 && ['Erstattet', `${money(p.refundedMinor, p.currency)}, es bleiben ${money(rest, p.currency)}`],
            ['Anbieter', p.provider === 'DEMO' ? 'Demo, ohne echte Zahlung' : 'Mollie'],
            p.providerPaymentId && ['Nummer beim Anbieter', <code key="n">{p.providerPaymentId}</code>],
            ['Angelegt', dateTime(p.createdAt)],
            ['Bezahlt', p.paidAt ? dateTime(p.paidAt) : 'Noch nicht'],
            open && p.expiresAt && ['Läuft ab', dateTime(p.expiresAt)],
            p.returnUrl && ['Rückkehr-Adresse', p.returnUrl],
          ]} />
        </Card>
        <div className="grid gap-4">
          <Card title="Verlauf">
            {p.events.length ? <ol className="grid">{p.events.map((e, i) => {
              const Icon = STATUS_ICON[e.status];
              return (
                <li key={e.id} className="relative flex gap-4 pb-5 last:pb-0">
                  {i < p.events.length - 1 && <span className="absolute top-10 bottom-0 left-[17px] w-0.5 bg-line" aria-hidden />}
                  <span className={`tile !size-9 !rounded-xl ${({ green: 't-green', yellow: 't-yellow', violet: 't-violet', blue: 't-blue', danger: 't-danger', none: '' })[PAYMENT_STATUS[e.status].tone]}`}><Icon className="!size-[18px]" aria-hidden /></span>
                  <div className="min-w-0 pt-1"><p className="font-semibold">{eventLabel(e.type)}</p>{e.message && e.message !== eventLabel(e.type) && <p className="text-[14px] text-text-2">{e.message}</p>}<p className="text-[13.5px] text-muted">{when(e.createdAt)}</p></div>
                </li>
              );
            })}</ol> : <p className="text-muted">Noch keine Ereignisse.</p>}
          </Card>
          {p.refunds.length > 0 && <Card title="Rückerstattungen" flush><Rows>{p.refunds.map((r) => <Row key={r.id} tile={<Tile icon={Undo2} tone={REFUND_STATUS[r.status].tone} />} title={r.reason || 'Ohne Begründung'} sub={`${when(r.createdAt)}${r.createdBy ? `, von ${r.createdBy}` : ''}`} end={<Amount minor={r.amountMinor} currency={r.currency} below={<span className="text-[13px] text-muted">{REFUND_STATUS[r.status].label}</span>} />} />)}</Rows></Card>}
          {p.metadata && Object.keys(p.metadata).length > 0 && <Card title="Metadaten"><pre className="code">{JSON.stringify(p.metadata, null, 2)}</pre></Card>}
        </div>
      </div>
    </div>
  );
}
