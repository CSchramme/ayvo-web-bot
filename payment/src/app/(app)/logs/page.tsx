import { History, ScrollText } from 'lucide-react';
import { auth, logs, projects } from '@/server';
import { FilterForm, FilterSelect, SearchField } from '@/components/filters';
import { RequestRows } from '@/components/log-rows';
import { Empty, LinkTabs, Pager, Row, RowHead, Rows, Tile, Toolbar } from '@/components/ui';
import { auditDetails, auditLabel } from '@/lib/audit';
import { viewEnv } from '@/lib/env';
import { when } from '@/lib/format';
import { listQuery, readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'Protokolle' };
export default async function LogsPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('logs.read'));
  const s = await readSearch(searchParams);
  const mayAudit = actor.permissions.includes('audit.read');
  const audit = mayAudit && s.ansicht === 'aenderungen';
  const env = await viewEnv();
  const q = listQuery(s);
  const [requests, changes, all] = await Promise.all([
    audit ? null : logs.requests(actor, { ...q, env, status: s.status === 'ok' || s.status === 'error' ? s.status : undefined }),
    audit ? logs.audit(actor, q) : null,
    projects.list(actor, env),
  ]);
  return (
    <>
      {mayAudit && <div className="mb-4"><LinkTabs label="Art des Protokolls" items={[{ href: '/logs', label: 'API-Anfragen', on: !audit }, { href: '/logs?ansicht=aenderungen', label: 'Änderungen im Team', on: audit }]} /></div>}
      <Toolbar>
        <FilterForm key={audit ? 'a' : 'r'} keep={audit ? { ansicht: 'aenderungen' } : undefined}>
          <SearchField value={s.q} placeholder={audit ? 'Aktion oder Person' : 'Pfad oder Fehlercode'} />
          {!audit && <FilterSelect name="status" label="Ergebnis" value={s.status} all="Alle Ergebnisse" options={[{ value: 'ok', label: 'Erfolgreich' }, { value: 'error', label: 'Fehler' }]} />}
          {!audit && all.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={all.map((p) => ({ value: p.id, label: p.name }))} />}
        </FilterForm>
      </Toolbar>
      <div className="card">
        {requests && <>
          {requests.items.length ? <RequestRows items={requests.items} /> : <Empty icon={ScrollText} title={s.q || s.status || s.projekt ? 'Keine Treffer' : `Noch keine Anfragen in ${env}`}>{!(s.q || s.status || s.projekt) && 'Sobald ein Projekt die API aufruft, steht jede Anfrage mit Dauer und Ergebnis hier.'}</Empty>}
          <Pager path="/logs" search={s} page={requests.page} pageSize={requests.pageSize} total={requests.total} />
        </>}
        {changes && <>
          {changes.items.length ? <><div className="c2 px-2 pt-2"><RowHead cols={['Aktion', 'Person', 'Betrifft', 'Zeit']} /></div><Rows cols={2} className="!pt-0">{changes.items.map((a) => <Row key={a.id} tile={<Tile icon={History} />} title={auditLabel(a.action)} sub={<><span className="narrow">{a.user ?? 'System'}, </span>{auditDetails(a.details) || a.action}</>} cols={[a.user ?? 'System', a.target ? <code key="t">{a.target}</code> : 'Allgemein']} end={<span className="num text-[13.5px] text-muted">{when(a.createdAt)}</span>} />)}</Rows></> : <Empty icon={History} title={s.q ? 'Keine Treffer' : 'Noch keine Änderungen'} />}
          <Pager path="/logs" search={s} page={changes.page} pageSize={changes.pageSize} total={changes.total} />
        </>}
      </div>
    </>
  );
}
