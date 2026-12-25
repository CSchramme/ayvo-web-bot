import { CircleAlert, Info, ScrollText, TriangleAlert } from 'lucide-react';
import { auth, monitoring } from '@/server';
import { AutoRefresh } from '@/components/auto-refresh';
import { HealthList } from '@/components/health';
import { Card, Empty, More, Pill, Row, Rows, Tile } from '@/components/ui';
import { count, ENV_INFO, percent, when } from '@/lib/format';
import { load } from '@/lib/load';

export const metadata = { title: 'Monitoring' };
const LEVEL = { info: { icon: Info, tone: 'blue' }, warn: { icon: TriangleAlert, tone: 'yellow' }, error: { icon: CircleAlert, tone: 'danger' } } as const;
export default async function MonitoringPage() {
  const actor = await load(auth.require('monitoring.read'));
  const h = await monitoring.state();
  const states = [h.api, h.database, h.provider, h.webhooks, h.jobs].map((c) => c.state);
  const down = states.filter((s) => s === 'down').length, warn = states.filter((s) => s === 'warn').length;
  const tone = down ? 't-danger' : warn ? 't-yellow' : 't-green';
  return (
    <div className="grid gap-4">
      <div className={`flex flex-wrap items-center justify-between gap-4 rounded-[24px] p-5 sm:p-6 ${tone}`}>
        <div><h2 className="!text-[24px]">{down ? (down === 1 ? 'Ein Dienst ist gestört' : `${down} Dienste sind gestört`) : warn ? 'Läuft, mit Hinweisen' : 'Alles läuft'}</h2><p className="mt-0.5">Neue Zahlungen gehen über {h.provider.mode === 'DEMO' ? 'den Demo-Anbieter' : 'Mollie'} in {h.provider.mode}.</p></div>
        <AutoRefresh seconds={30} />
      </div>
      <section className="card stats" aria-label="Kennzahlen der letzten 24 Stunden">
        {([[h.latencyMs ? `${count(Math.round(h.latencyMs.p50))} ms` : '–', 'typische Antwortzeit'], [h.latencyMs ? `${count(Math.round(h.latencyMs.p95))} ms` : '–', '95 % sind schneller als'], [count(h.requests24h), 'Anfragen in 24 Stunden'], [h.requests24h ? `${count(h.errors24h)} (${percent(h.errors24h / h.requests24h)})` : count(h.errors24h), 'davon fehlgeschlagen'], [count(h.webhooks.pending), 'Webhooks in der Schlange'], [count(h.webhooks.failed24h), 'Webhooks gescheitert']] as const).map(([v, l]) => <div key={l} className="stat"><b>{v}</b><span>{l}</span></div>)}
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card title="Dienste" action={<Pill tone={ENV_INFO[h.provider.mode].tone}>{h.provider.mode}</Pill>}><HealthList health={h} /><p className="mt-3 text-[13.5px] text-muted">Hintergrundjobs zuletzt gelaufen: {h.jobs.lastRunAt ? when(h.jobs.lastRunAt) : 'noch nie'}</p></Card>
        <Card title="Letzte Ereignisse" flush action={actor.permissions.includes('logs.read') && <More href="/logs?status=error">Fehler der API</More>}>
          {h.events.length ? <Rows>{h.events.map((e, i) => <Row key={`${e.at}-${i}`} tile={<Tile {...LEVEL[e.level]} />} title={<span className="whitespace-normal">{e.text}</span>} sub={when(e.at)} />)}</Rows> : <Empty icon={ScrollText} title="Nichts Auffälliges" />}
        </Card>
      </div>
    </div>
  );
}
