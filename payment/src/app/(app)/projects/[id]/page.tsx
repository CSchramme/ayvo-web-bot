import Link from 'next/link';
import { ArrowLeftRight, KeyRound, Trash2, Users, Webhook } from 'lucide-react';
import { apiKeys, auth, payments, projects, webhooks } from '@/server';
import { removeProject, toggleProject } from '@/app/_actions/catalog';
import { BrandingForm, CheckoutForm } from '@/components/catalog-forms';
import { CopyButton } from '@/components/copy';
import { ActionForm, ActionSwitch, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { ProjectLogo } from '@/components/project-logo';
import { Card, Empty, Facts, More, PaymentRows, Pill, Row, Rows, Tile } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { count, date, plural } from '@/lib/format';
import { load } from '@/lib/load';
import { money } from '@/lib/money';
import { METHOD_OPTIONS } from '@/lib/options';

export const metadata = { title: 'Projekt' };
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await load(auth.require('projects.read'));
  const env = await viewEnv();
  const p = await load(projects.get(actor, decodeURIComponent((await params).id), env));
  const can = (x: (typeof actor.permissions)[number]) => actor.permissions.includes(x);
  const [latest, keys, hooks] = await Promise.all([
    can('payments.read') ? payments.list(actor, env, { projectId: p.id, page: 1, pageSize: 5 }) : null,
    can('apikeys.read') ? apiKeys.list(actor, p.id) : null,
    can('webhooks.read') ? webhooks.list(actor, env) : null,
  ]);
  const mine = hooks?.filter((h) => h.project.id === p.id);
  const write = can('projects.write');
  const values = { id: p.id, name: p.name, description: p.description, websiteUrl: p.websiteUrl, supportEmail: p.supportEmail, logoUrl: p.logoUrl, primaryColor: p.primaryColor, accentColor: p.accentColor, successUrl: p.successUrl, cancelUrl: p.cancelUrl, allowedMethods: p.allowedMethods };
  return (
    <div className="grid gap-4">
      <div className="card pad flex flex-wrap items-center gap-5">
        <ProjectLogo name={p.name} url={p.logoUrl} className="!size-16 !rounded-[20px] bg-blue !text-[26px] text-ink" />
        <div className="min-w-0 flex-1 basis-56"><h1 className="truncate">{p.name}</h1><p className="mt-1 text-muted">{p.description || 'Ohne Beschreibung'}</p>{(p.isDemoData || !p.active) && <p className="mt-2.5 flex gap-1.5">{p.isDemoData && <Pill>Beispieldaten</Pill>}{!p.active && <Pill tone="yellow">Pausiert, nimmt keine Zahlungen an</Pill>}</p>}</div>
        {write && (
          <div className="flex items-center gap-3">
            <span className="text-[14.5px] text-text-2">Aktiv</span><ActionSwitch action={toggleProject} fields={{ id: p.id }} on={p.active} label="Projekt aktiv" />
            <Modal trigger={<Trash2 className="ic" aria-hidden />} triggerLabel="Projekt löschen" triggerClass="btn-icon" title={`„${p.name}“ löschen?`} text="Schlüssel und Webhooks hören sofort auf zu funktionieren. Bisherige Zahlungen bleiben für die Buchhaltung erhalten."><ActionForm action={removeProject} fields={{ id: p.id }}><FormEnd submit="Projekt löschen" danger /></ActionForm></Modal>
          </div>
        )}
      </div>
      <section className="card stats" aria-label={`Kennzahlen in ${env}`}>
        {([[money(p.stats.paidMinor), 'bezahlt'], [count(p.stats.payments), 'Zahlungen'], [count(p.stats.customers), 'Kunden'], [count(p.stats.apiKeys), 'API-Schlüssel']] as const).map(([v, l]) => <div key={l} className="stat"><b>{v}</b><span>{l}</span></div>)}
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          {latest && <Card title="Letzte Zahlungen" flush action={latest.total > 0 && <More href={`/transactions?projekt=${p.id}`}>Alle</More>}>{latest.items.length ? <PaymentRows items={latest.items} compact /> : <Empty icon={ArrowLeftRight} title={`Noch keine Zahlungen in ${env}`} />}</Card>}
          {write && <Card title="Auftritt auf der Bezahlseite"><BrandingForm key={JSON.stringify(values)} project={values} /></Card>}
          {write && <Card title="Bezahlen"><CheckoutForm key={JSON.stringify(values)} project={values} methods={METHOD_OPTIONS} /></Card>}
        </div>
        <div className="grid min-w-0 gap-4">
          <Card title="Angaben"><Facts items={[
            ['Kennung', <span key="s" className="inline-flex items-center gap-1 font-mono text-[14px]">{p.slug}<CopyButton value={p.slug} iconOnly label="Kennung kopieren" className="btn-icon btn-bare -my-2.5" /></span>],
            ['Website', p.websiteUrl ?? 'Keine Angabe'], ['Support', p.supportEmail ?? 'Keine Angabe'], ['Angelegt', date(p.createdAt)],
          ]} /><p className="mt-3 text-[13.5px] text-muted">Die Kennung kommt als <code>projectId</code> in jede API-Anfrage.</p></Card>
          <Card title="Anbindung" flush><Rows>
            {keys && <Row href={`/api-keys?projekt=${p.id}`} tile={<Tile icon={KeyRound} tone="yellow" />} title="API-Schlüssel" sub={keys.length ? `${plural(keys.filter((k) => k.active).length, 'aktiver Schlüssel', 'aktive Schlüssel')}` : 'Noch keiner angelegt'} />}
            {mine && <Row href={`/webhooks?projekt=${p.id}`} tile={<Tile icon={Webhook} tone="violet" />} title="Webhooks" sub={mine.length ? plural(mine.length, 'Adresse', 'Adressen') : `Keiner in ${env}`} />}
            {can('customers.read') && <Row href={`/customers?projekt=${p.id}`} tile={<Tile icon={Users} tone="blue" />} title="Kunden" sub={plural(p.stats.customers, 'Person', 'Personen')} />}
          </Rows></Card>
        </div>
      </div>
    </div>
  );
}
