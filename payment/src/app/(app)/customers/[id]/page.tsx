import Link from 'next/link';
import { ArrowLeftRight, Pencil, Plus, Repeat, Trash2, User, UserX } from 'lucide-react';
import { auth, customers } from '@/server';
import { eraseCustomer } from '@/app/_actions/catalog';
import { CustomerForm } from '@/components/customer-form';
import { ActionForm, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { PaymentForm, SubscriptionForm } from '@/components/money-forms';
import { SubscriptionRows } from '@/components/subscription-rows';
import { Card, Empty, Facts, PaymentRows, Pill, Tile } from '@/components/ui';
import { providerState } from '@/lib/env';
import { count, dateTime, ENV_INFO } from '@/lib/format';
import { load } from '@/lib/load';
import { money } from '@/lib/money';
import { productOptions } from '@/lib/pick';

export const metadata = { title: 'Kunde' };
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await load(auth.require('customers.read'));
  const c = await load(customers.get(actor, decodeURIComponent((await params).id)));
  const can = (x: (typeof actor.permissions)[number]) => actor.permissions.includes(x);
  const { mode } = await providerState();
  const [once, recurring] = await Promise.all([productOptions(actor, 'ONE_TIME'), productOptions(actor, 'RECURRING')]);
  const project = [{ value: c.project.id, label: c.project.name }];
  const refunded = c.payments.reduce((n, p) => n + p.refundedMinor, 0);
  const running = c.subscriptions.filter((x) => x.status === 'ACTIVE' || x.status === 'PAST_DUE').length;
  const usable = !c.deleted && mode === c.environment;
  return (
    <div className="grid gap-4">
      <div className="card pad flex flex-wrap items-center gap-5">
        <Tile icon={c.deleted ? UserX : User} tone={c.deleted ? 'none' : 'blue'} className="!size-16 !rounded-[20px] [&_svg]:!size-7" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="truncate">{c.deleted ? 'Gelöschte Person' : c.name || c.email}</h1>
          <p className="mt-1 truncate text-muted">{c.deleted ? 'Die Personendaten wurden entfernt, die Zahlungen bleiben für die Buchhaltung.' : c.email}</p>
          <p className="mt-2.5 flex gap-1.5"><Pill tone={ENV_INFO[c.environment].tone}>{c.environment}</Pill></p>
        </div>
        {!c.deleted && (
          <div className="flex flex-wrap gap-2">
            {usable && can('payments.write') && <Modal trigger={<><Plus className="ic" aria-hidden />Zahlung</>} triggerClass="btn btn-main" title="Zahlung anlegen" text={`Für ${c.name || c.email}, läuft in ${mode}.`}><PaymentForm projects={project} products={once} customer={{ projectId: c.project.id, email: c.email, name: c.name ?? '' }} /></Modal>}
            {usable && can('subscriptions.write') && <Modal trigger={<><Repeat className="ic" aria-hidden />Abo</>} title="Abo anlegen" text={`Für ${c.name || c.email}, läuft in ${mode}.`}><SubscriptionForm projects={project} products={recurring} customers={[]} customer={{ id: c.id, projectId: c.project.id }} /></Modal>}
            {can('customers.write') && <Modal trigger={<><Pencil className="ic" aria-hidden />Bearbeiten</>} title="Kunde bearbeiten"><CustomerForm customer={{ id: c.id, email: c.email, name: c.name, phone: c.phone, company: c.company }} /></Modal>}
            {can('customers.write') && (
              <Modal trigger={<Trash2 className="ic" aria-hidden />} triggerLabel="Personendaten löschen" triggerClass="btn-icon" title="Personendaten löschen?" text="Name, E-Mail, Telefon und Firma werden endgültig entfernt (Löschung nach DSGVO). Zahlungen bleiben ohne Personenbezug erhalten, weil sie zur Buchhaltung gehören. Das lässt sich nicht zurücknehmen.">
                <ActionForm action={eraseCustomer} fields={{ id: c.id }}>{running > 0 ? <p className="note warn"><span>Diese Person hat noch ein laufendes Abo. Kündige es zuerst, danach kannst du die Daten löschen.</span></p> : <FormEnd submit="Endgültig löschen" danger />}</ActionForm>
              </Modal>
            )}
          </div>
        )}
      </div>
      <section className="card stats" aria-label="Kennzahlen">
        {([[money(c.paidMinor, c.currency), 'bezahlt'], [count(c.paymentCount), 'Zahlungen'], [count(running), 'laufende Abos'], [money(refunded, c.currency), 'erstattet']] as const).map(([v, l]) => <div key={l} className="stat"><b>{v}</b><span>{l}</span></div>)}
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid gap-4">
          <Card title="Zahlungen" flush>{c.payments.length ? <PaymentRows items={c.payments} compact /> : <Empty icon={ArrowLeftRight} title="Noch keine Zahlungen" />}</Card>
          {c.subscriptions.length > 0 && <Card title="Abos" flush><SubscriptionRows items={c.subscriptions} compact /></Card>}
        </div>
        <Card title="Angaben"><Facts items={[
          ['Kundennummer', <code key="i">{c.id}</code>], ['Projekt', can('projects.read') ? <Link key="p" className="textlink" href={`/projects/${c.project.id}`}>{c.project.name}</Link> : c.project.name],
          !c.deleted && ['Firma', c.company || 'Keine Angabe'], !c.deleted && ['Telefon', c.phone || 'Keine Angabe'], ['Angelegt', dateTime(c.createdAt)],
        ]} /></Card>
      </div>
    </div>
  );
}
