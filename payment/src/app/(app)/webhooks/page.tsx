import { KeyRound, Pencil, Plus, Send, Trash2, Webhook } from 'lucide-react';
import { auth, projects as projectService, webhooks } from '@/server';
import { removeWebhook, rotateWebhook, testWebhook, toggleWebhook } from '@/app/_actions/technik';
import { WebhookForm } from '@/components/dev-forms';
import { FilterForm, FilterSelect } from '@/components/filters';
import { ActionButton, ActionForm, ActionSwitch, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { Card, Empty, Pager, Pill, Tile, Toolbar } from '@/components/ui';
import { DeliveryRows } from '@/components/webhook-parts';
import { viewEnv } from '@/lib/env';
import { DELIVERY_STATUS, eventLabel, plural, when } from '@/lib/format';
import { listQuery, readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'Webhooks' };
export default async function WebhooksPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('webhooks.read'));
  const s = await readSearch(searchParams);
  const env = await viewEnv();
  const status = s.status && s.status in DELIVERY_STATUS ? s.status : undefined;
  const [all, deliveries, projectList] = await Promise.all([webhooks.list(actor, env), webhooks.deliveries(actor, env, { ...listQuery(s), status }), projectService.list(actor, env)]);
  const list = s.projekt ? all.filter((w) => w.project.id === s.projekt) : all;
  const projects = projectList.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }));
  const write = actor.permissions.includes('webhooks.write');
  return (
    <div className="grid gap-4">
      <Toolbar>
        <FilterForm>
          {projects.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={projects} />}
          <FilterSelect name="status" label="Status der Zustellung" value={s.status} all="Alle Zustellungen" options={Object.entries(DELIVERY_STATUS).map(([value, x]) => ({ value, label: x.label }))} />
        </FilterForm>
        {write && projects.length > 0 && <Modal wide trigger={<><Plus className="ic" aria-hidden />Webhook anlegen</>} triggerClass="btn btn-main" title="Webhook anlegen" text="Dein Server erfährt sofort, wenn sich eine Zahlung oder ein Abo ändert."><WebhookForm projects={projects} env={env} project={projects.some((p) => p.value === s.projekt) ? s.projekt : undefined} /></Modal>}
      </Toolbar>
      {list.length ? (
        <ul className="-mt-4 grid gap-4 xl:grid-cols-2">
          {list.map((w) => (
            <li key={w.id} className="card pad grid content-between gap-4">
              <div className="flex items-start gap-4">
                <Tile icon={Webhook} tone={w.active ? 'violet' : 'none'} />
                <div className="min-w-0 flex-1"><h2 className="!text-[16px] break-all">{w.url}</h2><p className="mt-0.5 text-[14px] text-muted">{w.project.name}. {w.lastDelivery ? `Zuletzt ${when(w.lastDelivery.at)}: ${(DELIVERY_STATUS[w.lastDelivery.status as keyof typeof DELIVERY_STATUS]?.label ?? w.lastDelivery.status).toLowerCase()}` : 'Noch nichts zugestellt'}</p></div>
                {write ? <ActionSwitch action={toggleWebhook} fields={{ id: w.id }} on={w.active} label={`Webhook ${w.url} aktiv`} /> : <Pill tone={w.active ? 'green' : 'none'}>{w.active ? 'Aktiv' : 'Aus'}</Pill>}
              </div>
              <details><summary className="inline-flex min-h-11 items-center text-[14.5px] font-medium text-text-2">{plural(w.events.length, 'Ereignis', 'Ereignisse')} abonniert</summary><p className="flex flex-wrap gap-1.5">{w.events.map((e) => <Pill key={e}>{eventLabel(e)}</Pill>)}</p></details>
              {write && (
                <div className="flex flex-wrap gap-2">
                  <ActionButton action={testWebhook} fields={{ id: w.id }}><Send className="ic" aria-hidden />Test senden</ActionButton>
                  <Modal wide trigger={<Pencil className="ic" aria-hidden />} triggerLabel="Webhook bearbeiten" triggerClass="btn-icon" title="Webhook bearbeiten"><WebhookForm webhook={{ id: w.id, url: w.url, events: w.events }} /></Modal>
                  <Modal trigger={<KeyRound className="ic" aria-hidden />} triggerLabel="Signaturgeheimnis erneuern" triggerClass="btn-icon" title="Signaturgeheimnis erneuern?" text="Ab sofort wird mit dem neuen Geheimnis signiert. Trag es gleich auf deinem Server ein, sonst weist er Ereignisse ab."><ActionForm action={rotateWebhook} fields={{ id: w.id }}><FormEnd submit="Geheimnis erneuern" /></ActionForm></Modal>
                  <Modal trigger={<Trash2 className="ic" aria-hidden />} triggerLabel="Webhook löschen" triggerClass="btn-icon" title="Webhook löschen?" text={`An ${w.url} wird nichts mehr zugestellt, auch keine ausstehenden Wiederholungen.`}><ActionForm action={removeWebhook} fields={{ id: w.id }}><FormEnd submit="Webhook löschen" danger /></ActionForm></Modal>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <div className="card -mt-4"><Empty icon={Webhook} title={`Kein Webhook für ${env}`}>{projects.length ? 'Leg eine Adresse deines Servers an. Jede Zustellung ist signiert und wird bei Fehlern wiederholt.' : 'Webhooks gehören zu einem Projekt. Leg zuerst ein Projekt an.'}</Empty></div>}
      <Card title="Zustellungen" flush>
        {deliveries.items.length ? <DeliveryRows items={deliveries.items} write={write} /> : <Empty icon={Send} title={status || s.projekt ? 'Keine Treffer' : 'Noch keine Zustellungen'}>{list.length > 0 && !status && 'Schick oben einen Test, um deine Adresse zu prüfen.'}</Empty>}
        <Pager path="/webhooks" search={s} page={deliveries.page} pageSize={deliveries.pageSize} total={deliveries.total} />
      </Card>
    </div>
  );
}
