import { Undo2 } from 'lucide-react';
import { auth, projects, refunds } from '@/server';
import { FilterForm, FilterSelect, SearchField } from '@/components/filters';
import { Amount, Empty, Pager, Row, RowHead, Rows, Tile, Toolbar } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { REFUND_STATUS, when } from '@/lib/format';
import { listQuery, readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'Rückerstattungen' };
export default async function RefundsPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('refunds.read'));
  const s = await readSearch(searchParams);
  const env = await viewEnv();
  const [list, all] = await Promise.all([refunds.list(actor, env, listQuery(s)), projects.list(actor, env)]);
  return (
    <>
      <Toolbar><FilterForm><SearchField value={s.q} placeholder="Zahlung oder Grund" />{all.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={all.map((p) => ({ value: p.id, label: p.name }))} />}</FilterForm></Toolbar>
      <div className="card">
        {list.items.length ? <>
          <div className="c3 px-2 pt-2"><RowHead cols={['Grund', 'Projekt', 'Von', 'Datum', 'Betrag']} /></div>
          <Rows cols={3} className="!pt-0">{list.items.map((r) => <Row key={r.id} href={`/transactions/${r.paymentId}`} tile={<Tile icon={Undo2} tone={REFUND_STATUS[r.status].tone} />} title={r.reason || 'Ohne Begründung'} sub={`Zahlung ${r.paymentId}`} cols={[r.project.name, r.createdBy ?? 'System', when(r.createdAt)]} end={<Amount minor={r.amountMinor} currency={r.currency} below={<span className="text-[13px] text-muted">{REFUND_STATUS[r.status].label}</span>} />} />)}</Rows>
        </> : <Empty icon={Undo2} title={s.q || s.projekt ? 'Keine Treffer' : `Noch nichts erstattet in ${env}`}>{!(s.q || s.projekt) && 'Geld erstattest du in der jeweiligen Zahlung, ganz oder als Teilbetrag.'}</Empty>}
        <Pager path="/refunds" search={s} page={list.page} pageSize={list.pageSize} total={list.total} />
      </div>
    </>
  );
}
