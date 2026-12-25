import { ArrowLeftRight, Download } from 'lucide-react';
import { auth, payments, projects } from '@/server';
import type { PaymentStatus } from '@/server/contract';
import { FilterDate, FilterForm, FilterSelect, SearchField } from '@/components/filters';
import { Empty, Pager, PaymentRows, Toolbar } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { PAYMENT_STATUS } from '@/lib/format';
import { listQuery, readSearch, withParams, type Search } from '@/lib/query';
import { SORTS, METHOD_OPTIONS, statusFilter } from '@/lib/options';
import { load } from '@/lib/load';

export const metadata = { title: 'Transaktionen' };
export default async function TransactionsPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('payments.read'));
  const s = await readSearch(searchParams);
  const env = await viewEnv();
  const [list, all] = await Promise.all([
    payments.list(actor, env, { ...listQuery(s), status: statusFilter(s.status), method: s.methode }),
    projects.list(actor, env),
  ]);
  const filtered = !!(s.q || s.status || s.projekt || s.methode || s.von || s.bis);
  return (
    <>
      <Toolbar>
        <FilterForm more active={[s.status, s.projekt, s.methode, s.sort, s.von, s.bis].filter(Boolean).length}>
          <SearchField value={s.q} placeholder="Nummer, Bestellung, E-Mail" />
          <FilterSelect name="status" label="Status" value={s.status} all="Jeder Status" options={(Object.keys(PAYMENT_STATUS) as PaymentStatus[]).map((k) => ({ value: k, label: PAYMENT_STATUS[k].label }))} />
          {all.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={all.map((p) => ({ value: p.id, label: p.name }))} />}
          <FilterSelect name="methode" label="Zahlungsmethode" value={s.methode} all="Jede Methode" options={METHOD_OPTIONS} />
          <FilterSelect name="sort" label="Sortierung" value={s.sort} all="Neueste zuerst" options={SORTS} />
          <div className="flex basis-full gap-3 sm:basis-auto"><FilterDate name="von" label="Von" value={s.von} /><FilterDate name="bis" label="Bis" value={s.bis} /></div>
        </FilterForm>
        {list.total > 0 && <a className="btn" href={withParams('/transactions/export', s, { seite: undefined })} download><Download className="ic" aria-hidden />CSV laden</a>}
      </Toolbar>
      <div className="card">
        {list.items.length ? <PaymentRows items={list.items} /> : filtered
          ? <Empty icon={ArrowLeftRight} title="Keine Treffer">Mit diesen Filtern gibt es in {env} keine Zahlung. <a className="textlink" href="/transactions">Filter zurücksetzen</a></Empty>
          : <Empty icon={ArrowLeftRight} title={`Noch keine Zahlungen in ${env}`}>Hier steht jede Zahlung, die ein Projekt anlegt, mit ihrem ganzen Verlauf.</Empty>}
        <Pager path="/transactions" search={s} page={list.page} pageSize={list.pageSize} total={list.total} />
      </div>
    </>
  );
}
