import Link from 'next/link';
import { ArrowLeftRight, TrendingDown, TrendingUp } from 'lucide-react';
import { auth, monitoring, overview, projects } from '@/server';
import { SeriesChart } from '@/components/chart';
import { DateRange } from '@/components/date-range';
import { FilterForm, FilterSelect } from '@/components/filters';
import { HealthList } from '@/components/health';
import { Bar, Card, Empty, LinkTabs, More, PaymentRows, Toolbar } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { count, date, methodLabel, percent, plural } from '@/lib/format';
import { money } from '@/lib/money';
import { readSearch, withParams, type Search } from '@/lib/query';
import { RANGES, resolveRange } from '@/lib/range';
import { load } from '@/lib/load';

export const metadata = { title: 'Übersicht' };
export default async function OverviewPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('overview.read'));
  const s = await readSearch(searchParams);
  const env = await viewEnv();
  const range = resolveRange(s);
  const can = (p: (typeof actor.permissions)[number]) => actor.permissions.includes(p);
  const [o, all, health] = await Promise.all([
    overview.get(actor, { env, from: range.from, to: range.to, projectId: s.projekt }),
    projects.list(actor, env),
    can('monitoring.read') ? monitoring.state() : null,
  ]);
  const change = o.previousRevenueMinor > 0 ? (o.revenueMinor - o.previousRevenueMinor) / o.previousRevenueMinor : null;
  const maxProject = Math.max(1, ...o.byProject.map((p) => p.revenueMinor));
  const totalMethod = Math.max(1, o.byMethod.reduce((n, m) => n + m.revenueMinor, 0));
  const span = `${date(range.from)}${range.fromDay === range.toDay ? '' : ` bis ${date(range.to)}`}`;
  return (
    <>
      <Toolbar>
        <div className="flex min-w-0 flex-wrap items-start gap-2 max-sm:w-full">
          <LinkTabs label="Zeitraum" items={[...RANGES.map((r) => ({ href: withParams('/', s, { zeitraum: r.key, von: undefined, bis: undefined }), label: r.label, on: range.key === r.key })), { href: withParams('/', s, { zeitraum: 'eigen', von: range.fromDay, bis: range.toDay }), label: 'Eigener', on: range.key === 'eigen' }]} />
        </div>
        {all.length > 1 && <div className="flex sm:max-w-52"><FilterForm keep={{ zeitraum: s.zeitraum, von: s.von, bis: s.bis }}><FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={all.map((p) => ({ value: p.id, label: p.name }))} /></FilterForm></div>}
      </Toolbar>
      {range.key === 'eigen' && <DateRange from={range.fromDay} to={range.toDay} project={s.projekt} />}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <p className="text-muted">Umsatz, {span}</p>
          <p className="mt-1 text-[clamp(38px,5vw,56px)] leading-none font-bold tracking-[-0.035em]">{money(o.revenueMinor, o.currency)}</p>
          <p className="mt-3 mb-6 text-text-2 [&>svg]:mr-2 [&>svg]:inline [&>svg]:align-[-4px]">
            {change === null ? 'Im gleich langen Zeitraum davor gab es keinen Umsatz.' : <>{change >= 0 ? <TrendingUp className="ic text-green-text" aria-hidden /> : <TrendingDown className="ic text-danger-text" aria-hidden />}<b className="font-semibold">{change >= 0 ? '+' : '−'}{percent(Math.abs(change))}</b> gegenüber {money(o.previousRevenueMinor, o.currency)} im gleich langen Zeitraum davor</>}
          </p>
          {o.series.some((p) => p.count > 0) ? o.series.length > 1 && <SeriesChart series={o.series} currency={o.currency} /> : <Empty icon={ArrowLeftRight} title="Keine Zahlungen in diesem Zeitraum">Wähl einen längeren Zeitraum{can('payments.write') ? <> oder <Link className="textlink" href="/payments">leg eine Zahlung an</Link></> : ''}.</Empty>}
        </Card>
        <div className="grid content-start gap-4 md:grid-cols-2 xl:grid-cols-1">
          <Card title="Zahlungsmethoden">
            {o.byMethod.length ? <ul className="grid gap-4 pt-1">{o.byMethod.map((m) => (
              <li key={m.method}><div className="mb-1.5 flex justify-between gap-3"><span className="truncate font-medium">{methodLabel(m.method)}</span><span className="num text-text-2">{money(m.revenueMinor, o.currency)}</span></div><Bar part={m.revenueMinor / totalMethod} label={`${percent(m.revenueMinor / totalMethod)} des Umsatzes, ${plural(m.count, 'Zahlung', 'Zahlungen')}`} /></li>
            ))}</ul> : <p className="text-muted">Noch keine bezahlten Zahlungen im Zeitraum.</p>}
          </Card>
          <Card title="Umsatz je Projekt">
            {o.byProject.length ? <ul className="grid gap-4 pt-1">{o.byProject.map((p) => (
              <li key={p.project.id}><div className="mb-1.5 flex justify-between gap-3"><Link href={`/projects/${p.project.id}`} className="-my-2.5 truncate py-2.5 font-medium hover:underline">{p.project.name}</Link><span className="num text-text-2">{money(p.revenueMinor, o.currency)}</span></div><Bar part={p.revenueMinor / maxProject} label={plural(p.count, 'Zahlung', 'Zahlungen')} /></li>
            ))}</ul> : <p className="text-muted">Noch kein Umsatz im Zeitraum.</p>}
          </Card>
        </div>
      </div>

      <section className="card stats mt-4 overflow-hidden" aria-label="Kennzahlen">
        {([[count(o.paid), 'bezahlt'], [count(o.open), 'offen'], [count(o.failed), 'fehlgeschlagen'], [o.successRate === null ? '–' : percent(o.successRate > 1 ? o.successRate / 100 : o.successRate), 'Erfolgsquote'], [money(o.averageMinor, o.currency), 'je Zahlung'], [money(o.refundedMinor, o.currency), 'erstattet'], [count(o.customers), 'aktive Kunden'], [count(o.activeSubscriptions), 'aktive Abos']] as const).map(([v, l]) => <div key={l} className="stat"><b>{v}</b><span>{l}</span></div>)}
      </section>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card flush title="Letzte Zahlungen" action={o.latest.length > 0 && <More href="/transactions">Alle</More>}>
          {o.latest.length ? <PaymentRows items={o.latest} compact /> : <Empty icon={ArrowLeftRight} title="Noch keine Zahlungen">Sobald ein Projekt eine Zahlung anlegt, steht sie hier.</Empty>}
        </Card>
        {health && <Card title="Systemstatus" action={<More href="/monitoring">Monitoring</More>}><HealthList health={health} /></Card>}
      </div>
    </>
  );
}
