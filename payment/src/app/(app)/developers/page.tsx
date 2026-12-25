import Link from 'next/link';
import { BookOpen, CircleCheck, KeyRound, ScrollText, TriangleAlert, Webhook } from 'lucide-react';
import { auth, logs, projects } from '@/server';
import { Code, CodeTabs, LangProvider } from '@/components/code';
import { FilterForm, FilterSelect } from '@/components/filters';
import { RequestRows } from '@/components/log-rows';
import { Card, Empty, More, Row, Rows, Tile } from '@/components/ui';
import { apiBase } from '@/lib/base';
import { viewEnv } from '@/lib/env';
import { readSearch, type Search } from '@/lib/query';
import { createSamples } from '@/lib/samples';

export const metadata = { title: 'Entwickler' };
export default async function DevelopersPage({ searchParams }: { searchParams: Search }) {
  const actor = await auth.require();
  const can = (p: (typeof actor.permissions)[number]) => actor.permissions.includes(p);
  const s = await readSearch(searchParams);
  const env = await viewEnv();
  const [list, failed] = await Promise.all([can('projects.read') ? projects.list(actor, env) : [], can('logs.read') ? logs.requests(actor, { page: 1, pageSize: 6, env, status: 'error', projectId: s.projekt }) : null]);
  const project = list.find((p) => p.id === s.projekt) ?? list[0];
  const base = apiBase();
  const key = `ayvo_${env.toLowerCase()}_DEIN_SCHLUESSEL`;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="grid min-w-0 gap-4">
        <Card title="Erste Zahlung über die API" action={list.length > 1 && <div className="w-44 sm:w-52"><FilterForm><FilterSelect name="projekt" label="Projekt" value={project?.id === list[0].id ? '' : project?.id} all={list[0].name} options={list.slice(1).map((p) => ({ value: p.id, label: p.name }))} /></FilterForm></div>}>
          <p className="mb-4 text-text-2">{project ? <>Fertig für <b className="font-semibold text-text">{project.name}</b>. Setz nur noch deinen Schlüssel ein.</> : 'Leg zuerst ein Projekt an, dann steht hier seine Kennung.'}</p>
          <LangProvider><CodeTabs samples={createSamples(base, project?.slug, key)} /></LangProvider>
          <div className="mt-3"><Code title="Basis-Adresse der API" code={base} /></div>
        </Card>
        {failed && <Card title="Fehlerdiagnose" flush action={failed.total > 0 && <More href={`/logs?status=error${s.projekt ? `&projekt=${encodeURIComponent(s.projekt)}` : ''}`}>Alle Fehler</More>}>
          {failed.items.length ? <><p className="px-5 pt-1 text-muted sm:px-6">Die letzten abgewiesenen Anfragen in {env} und was du ändern musst.</p><RequestRows items={failed.items} explain /></> : <Empty icon={CircleCheck} tone="green" title={`Keine Fehler in ${env}`}>Weist die API eine Anfrage ab, steht hier der Grund und die Lösung.</Empty>}
        </Card>}
      </div>
      <div className="grid min-w-0 gap-4">
        <Card title="Werkzeuge" flush><Rows>
          <Row href="/docs" tile={<Tile icon={BookOpen} tone="blue" />} title="Dokumentation" sub="Referenz, Beispiele, Fehlercodes" />
          {can('apikeys.read') && <Row href="/api-keys" tile={<Tile icon={KeyRound} tone="yellow" />} title="API-Schlüssel" sub="Anlegen, erneuern, sperren" />}
          {can('webhooks.read') && <Row href="/webhooks" tile={<Tile icon={Webhook} tone="violet" />} title="Webhooks" sub="Adressen, Tests, Zustellungen" />}
          {can('logs.read') && <Row href="/logs" tile={<Tile icon={ScrollText} tone="green" />} title="API-Protokolle" sub="Jede Anfrage mit Ergebnis" />}
        </Rows></Card>
        <Card title="Testen ohne Geld">
          <ol className="grid list-decimal gap-2.5 pl-5 text-text-2">
            <li>Nimm einen Demo-Schlüssel und leg eine Zahlung an.</li>
            <li>Öffne die <code>checkoutUrl</code> und wähl ein Ergebnis: bezahlt, fehlgeschlagen, abgebrochen, offen, später bezahlt oder abgelaufen.</li>
            <li>Prüf unter <Link href="/webhooks" className="textlink">Webhooks</Link>, was dein Server bekommen hat.</li>
          </ol>
          <p className="note mt-5"><TriangleAlert aria-hidden /><span>Demo-Ereignisse tragen <code>livemode: false</code>. Schalte damit nie echte Bestellungen frei.</span></p>
        </Card>
      </div>
    </div>
  );
}
