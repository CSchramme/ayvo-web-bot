import { Plus, User, Users, UserX } from 'lucide-react';
import { auth, customers, projects } from '@/server';
import { CustomerForm } from '@/components/customer-form';
import { FilterForm, FilterSelect, SearchField } from '@/components/filters';
import { Modal } from '@/components/modal';
import { Amount, Empty, Pager, Row, RowHead, Rows, Tile, Toolbar } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { date, plural } from '@/lib/format';
import { listQuery, readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'Kunden' };
export default async function CustomersPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('customers.read'));
  const s = await readSearch(searchParams);
  const env = await viewEnv();
  const [list, all] = await Promise.all([customers.list(actor, env, listQuery(s)), projects.list(actor, env)]);
  const options = all.map((p) => ({ value: p.id, label: p.name }));
  const active = all.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }));
  return (
    <>
      <Toolbar>
        <FilterForm><SearchField value={s.q} placeholder="Name oder E-Mail" />{all.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={options} />}</FilterForm>
        {actor.permissions.includes('customers.write') && active.length > 0 && <Modal trigger={<><Plus className="ic" aria-hidden />Kunde anlegen</>} triggerClass="btn btn-main" title="Kunde anlegen" text="Wer über die Bezahlseite oder die API bezahlt, wird automatisch angelegt."><CustomerForm projects={active} /></Modal>}
      </Toolbar>
      <div className="card">
        {list.items.length ? <>
          <div className="c3 px-2 pt-2"><RowHead cols={['Kunde', 'Projekt', 'Zahlungen', 'Seit', 'Bezahlt']} /></div>
          <Rows cols={3} className="!pt-0">{list.items.map((c) => <Row key={c.id} href={`/customers/${c.id}`} tile={<Tile icon={c.deleted ? UserX : User} tone={c.deleted ? 'none' : 'blue'} />} title={c.deleted ? 'Gelöschte Person' : c.name || c.email} sub={c.deleted ? 'Personendaten entfernt' : c.name ? c.email : c.company} cols={[c.project.name, plural(c.paymentCount, 'Zahlung', 'Zahlungen'), date(c.createdAt)]} end={<Amount minor={c.paidMinor} currency={c.currency} />} />)}</Rows>
        </> : <Empty icon={Users} title={s.q || s.projekt ? 'Keine Treffer' : `Noch keine Kunden in ${env}`}>{!(s.q || s.projekt) && 'Sie entstehen automatisch, sobald eine Zahlung eine E-Mail-Adresse hat.'}</Empty>}
        <Pager path="/customers" search={s} page={list.page} pageSize={list.pageSize} total={list.total} />
      </div>
    </>
  );
}
