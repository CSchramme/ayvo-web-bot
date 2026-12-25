import { Plus, Repeat } from 'lucide-react';
import { auth, subscriptions } from '@/server';
import type { SubscriptionStatus } from '@/server/contract';
import { FilterForm, FilterSelect, SearchField } from '@/components/filters';
import { Modal } from '@/components/modal';
import { SubscriptionForm } from '@/components/money-forms';
import { SubscriptionRows } from '@/components/subscription-rows';
import { Empty, Pager, Toolbar } from '@/components/ui';
import { providerState, viewEnv } from '@/lib/env';
import { ENV_INFO, SUBSCRIPTION_STATUS } from '@/lib/format';
import { customerOptions, productOptions, projectOptions } from '@/lib/pick';
import { listQuery, readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'Abos' };
export default async function SubscriptionsPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('subscriptions.read'));
  const s = await readSearch(searchParams);
  const [env, { mode }] = await Promise.all([viewEnv(), providerState()]);
  const status = s.status && s.status in SUBSCRIPTION_STATUS ? (s.status as SubscriptionStatus) : undefined;
  const write = actor.permissions.includes('subscriptions.write');
  const [list, projects] = await Promise.all([subscriptions.list(actor, env, { ...listQuery(s), status }), projectOptions(actor, env)]);
  const [products, people] = write ? await Promise.all([productOptions(actor, 'RECURRING'), customerOptions(actor, mode)]) : [[], []];
  return (
    <>
      <Toolbar>
        <FilterForm>
          <SearchField value={s.q} placeholder="Abo oder Kunde" />
          <FilterSelect name="status" label="Status" value={s.status} all="Jeder Status" options={Object.entries(SUBSCRIPTION_STATUS).map(([value, x]) => ({ value, label: x.label }))} />
          {projects.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={projects} />}
        </FilterForm>
        {write && projects.length > 0 && <Modal trigger={<><Plus className="ic" aria-hidden />Abo anlegen</>} triggerClass="btn btn-main" title="Abo anlegen" text={mode === 'LIVE' ? 'Live: Es wird regelmäßig echtes Geld abgebucht. Die erste Zahlung bestätigt die Person selbst.' : `Läuft in ${mode}. ${ENV_INFO[mode].text}.`}><SubscriptionForm projects={projects} products={products} customers={people} /></Modal>}
      </Toolbar>
      <div className="card">
        {list.items.length ? <SubscriptionRows items={list.items} /> : <Empty icon={Repeat} title={s.q || s.status || s.projekt ? 'Keine Treffer' : `Noch keine Abos in ${env}`}>{!(s.q || s.status || s.projekt) && 'Ein Abo bucht regelmäßig ab, zum Beispiel monatlich für eine Mitgliedschaft.'}</Empty>}
        <Pager path="/subscriptions" search={s} page={list.page} pageSize={list.pageSize} total={list.total} />
      </div>
    </>
  );
}
