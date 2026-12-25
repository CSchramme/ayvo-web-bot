import { KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiKeys, auth, projects as projectService } from '@/server';
import { removeKey, rotateKey, toggleKey } from '@/app/_actions/technik';
import { KeyForm } from '@/components/dev-forms';
import { FilterForm, FilterSelect } from '@/components/filters';
import { ActionForm, ActionSwitch, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { Empty, Pill, Row, RowHead, Rows, Tile, Toolbar } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { date, ENV_INFO, SCOPE_LABEL, when } from '@/lib/format';
import { readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'API-Schlüssel' };
export default async function KeysPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('apikeys.read'));
  const s = await readSearch(searchParams);
  const env = await viewEnv();
  const [all, projectList] = await Promise.all([apiKeys.list(actor, s.projekt), projectService.list(actor, env)]);
  const list = all.filter((k) => k.environment === env);
  const projects = projectList.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }));
  const write = actor.permissions.includes('apikeys.write');
  const others = all.length - list.length;
  return (
    <>
      <Toolbar>
        <FilterForm>{projects.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={projects} />}</FilterForm>
        {write && projects.length > 0 && <Modal wide trigger={<><Plus className="ic" aria-hidden />Schlüssel anlegen</>} triggerClass="btn btn-main" title="API-Schlüssel anlegen"><KeyForm projects={projects} env={env} project={projects.some((p) => p.value === s.projekt) ? s.projekt : undefined} /></Modal>}
      </Toolbar>
      <div className="card">
        {list.length ? <>
          <div className="c3 wide-end px-2 pt-2"><RowHead cols={['Schlüssel', 'Projekt', 'Rechte', 'Zuletzt benutzt', write ? 'Aktiv' : 'Status']} /></div>
          <Rows cols={3} className="wide-end !pt-0">{list.map((k) => {
            const expired = !!k.expiresAt && new Date(k.expiresAt) < new Date();
            return (
              <Row key={k.id} tile={<Tile icon={KeyRound} tone={!k.active || expired ? 'none' : ENV_INFO[k.environment].tone} />} title={k.name} sub={<><code>{k.display}</code>{k.expiresAt && `, ${expired ? 'abgelaufen am' : 'gültig bis'} ${date(k.expiresAt)}`}</>}
                cols={[k.project.name, <span key="r" title={k.permissions.map((p) => SCOPE_LABEL[p] ?? p).join(', ')}>{k.permissions.map((p) => SCOPE_LABEL[p] ?? p).join(', ')}</span>, k.lastUsedAt ? when(k.lastUsedAt) : 'Noch nie']}
                end={write ? (
                  <div className="flex items-center gap-1">
                    <Modal trigger={<RefreshCw className="ic" aria-hidden />} triggerLabel={`${k.name} erneuern`} triggerClass="btn-icon btn-bare" title={`„${k.name}“ erneuern?`} text="Du bekommst einen neuen Schlüssel mit denselben Rechten. Der alte hört sofort auf zu funktionieren, also trag den neuen gleich auf deinem Server ein."><ActionForm action={rotateKey} fields={{ id: k.id }}><FormEnd submit="Schlüssel erneuern" /></ActionForm></Modal>
                    <Modal trigger={<Trash2 className="ic" aria-hidden />} triggerLabel={`${k.name} löschen`} triggerClass="btn-icon btn-bare" title={`„${k.name}“ löschen?`} text="Anfragen mit diesem Schlüssel werden sofort abgewiesen. Das lässt sich nicht zurücknehmen."><ActionForm action={removeKey} fields={{ id: k.id }}><FormEnd submit="Schlüssel löschen" danger /></ActionForm></Modal>
                    <ActionSwitch action={toggleKey} fields={{ id: k.id }} on={k.active} label={`${k.name} aktiv`} />
                  </div>
                ) : <Pill tone={k.active ? 'green' : 'none'}>{k.active ? 'Aktiv' : 'Gesperrt'}</Pill>} />
            );
          })}</Rows>
        </> : <Empty icon={KeyRound} title={`Kein Schlüssel für ${env}`}>{projects.length ? 'Mit einem Schlüssel legt dein Server Zahlungen über die API an. Er wird genau einmal angezeigt.' : 'Schlüssel gehören zu einem Projekt. Leg zuerst ein Projekt an.'}</Empty>}
        {others > 0 && <p className="px-6 pt-1 pb-5 text-sm text-muted">{others === 1 ? 'Ein weiterer Schlüssel gehört' : `${others} weitere Schlüssel gehören`} zu einer anderen Umgebung. Wechsel oben die Ansicht.</p>}
      </div>
    </>
  );
}
