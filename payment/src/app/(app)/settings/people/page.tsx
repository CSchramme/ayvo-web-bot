import { Pencil, Plus, Trash2 } from 'lucide-react';
import { auth, projects as projectService, users } from '@/server';
import { ROLE_LABELS } from '@/server/permissions';
import { removeUser, toggleUser } from '@/app/_actions/technik';
import { ActionForm, ActionSwitch, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { Card, Pill, Row, RowHead, Rows, Toolbar } from '@/components/ui';
import { UserForm } from '@/components/user-form';
import { viewEnv } from '@/lib/env';
import { when } from '@/lib/format';
import { load } from '@/lib/load';

export const metadata = { title: 'Personen und Rollen' };
const INK = { owner: 't-violet', admin: 't-blue', developer: 't-yellow', support: 't-pink' } as const;
export default async function PeoplePage() {
  const actor = await load(auth.require('users.manage'));
  const [list, all] = await Promise.all([users.list(actor), projectService.list(actor, await viewEnv())]);
  const projects = all.map((p) => ({ value: p.id, label: p.name }));
  const mayOwner = actor.role === 'owner';
  const names = new Map(projects.map((p) => [p.value, p.label]));
  return (
    <>
      <Toolbar><p className="max-w-[60ch] pt-2.5 text-muted">Owner und Admins sehen alle Projekte, Developer und Support nur zugewiesene.</p><Modal trigger={<><Plus className="ic" aria-hidden />Person freigeben</>} triggerClass="btn btn-main" title="Person freigeben" text="Die Person meldet sich dann mit ihrem Discord-Konto an."><UserForm projects={projects} mayOwner={mayOwner} /></Modal></Toolbar>
      <Card flush className="-mt-4">
        <div className="c3 wide-end px-2 pt-2"><RowHead cols={['Person', 'Rolle', 'Projekte', 'Zuletzt da', 'Zugang']} /></div>
        <Rows cols={3} className="wide-end !pt-0">{list.map((u) => {
          const self = u.id === actor.id;
          const mayEdit = u.role !== 'owner' || mayOwner;
          const scope = u.role === 'owner' || u.role === 'admin' ? 'Alle' : u.projectIds.map((p) => names.get(p)).filter(Boolean).join(', ') || 'Keine';
          return (
            <Row key={u.id} tile={<span aria-hidden className={`tile !rounded-full font-bold ${u.active ? INK[u.role] : ''}`}>{u.name.charAt(0).toUpperCase()}</span>} title={<>{u.name}{self && <span className="font-normal text-muted"> (du)</span>}</>} sub={<><span className="narrow">{ROLE_LABELS[u.role]}, </span>Discord {u.discordId ?? 'nicht verbunden'}</>}
              cols={[<span key="r">{ROLE_LABELS[u.role]}{u.totpEnabled && <span className="text-muted">, mit 2FA</span>}</span>, scope, u.lastLoginAt ? when(u.lastLoginAt) : 'Noch nie']}
              end={mayEdit ? <div className="flex items-center gap-1">
                <Modal trigger={<Pencil className="ic" aria-hidden />} triggerLabel={`${u.name} bearbeiten`} triggerClass="btn-icon btn-bare" title="Person bearbeiten"><UserForm projects={projects} user={{ id: u.id, name: u.name, role: u.role, projectIds: u.projectIds }} self={self} mayOwner={mayOwner} /></Modal>
                {!self && <Modal trigger={<Trash2 className="ic" aria-hidden />} triggerLabel={`${u.name} entfernen`} triggerClass="btn-icon btn-bare" title={`${u.name} entfernen?`} text="Die Person wird sofort abgemeldet und kommt nicht mehr hinein. Ihre Einträge im Protokoll bleiben."><ActionForm action={removeUser} fields={{ id: u.id }}><FormEnd submit="Person entfernen" danger /></ActionForm></Modal>}
                {!self && <ActionSwitch action={toggleUser} fields={{ id: u.id }} on={u.active} label={`Zugang für ${u.name}`} />}
              </div> : <Pill tone={u.active ? 'green' : 'none'}>{u.active ? 'Aktiv' : 'Gesperrt'}</Pill>} />
          );
        })}</Rows>
      </Card>
    </>
  );
}
