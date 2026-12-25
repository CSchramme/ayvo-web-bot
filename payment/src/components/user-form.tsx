'use client';
import { useState } from 'react';
import { createUser, updateUser } from '@/app/_actions/technik';
import { ActionForm, Choices, FormEnd, TextField, type Option } from './form';
const ROLES = [{ value: 'owner', label: 'Owner' }, { value: 'admin', label: 'Admin' }, { value: 'developer', label: 'Developer' }, { value: 'support', label: 'Support' }];
export const ROLE_TEXT: Record<string, string> = { owner: 'Darf alles, auch echte Zahlungen freigeben.', admin: 'Verwaltet alles außer der Live-Freigabe.', developer: 'Schlüssel, Webhooks, Protokolle und Zahlungen in zugewiesenen Projekten.', support: 'Liest Kunden und Zahlungen in zugewiesenen Projekten, ändert nichts.' };
export function UserForm({ projects, user, self, mayOwner }: { projects: Option[]; user?: { id: string; name: string; role: string; projectIds: string[] }; self?: boolean; mayOwner: boolean }) {
  const [role, setRole] = useState(user?.role ?? 'support');
  const limited = role === 'developer' || role === 'support';
  return (
    <ActionForm action={user ? updateUser : createUser} fields={user ? { id: user.id } : undefined}>
      <TextField label="Name" name="name" autoComplete="off" defaultValue={user?.name} />
      {!user && <TextField label="E-Mail" name="email" type="email" autoComplete="off" />}
      {self ? <p className="text-[14px] text-muted">Deine eigene Rolle kannst du nicht ändern.</p> : <Choices label="Rolle" name="role" single value={[role]} options={mayOwner ? ROLES : ROLES.slice(1)} hint={ROLE_TEXT[role]} onChange={setRole} />}
      {limited && (projects.length ? <Choices label="Projekte" name="projectIds[]" options={projects} value={user?.projectIds} hint="Nur diese Projekte sind sichtbar." /> : <p className="text-[14px] text-muted">Es gibt noch kein Projekt, das du zuweisen kannst.</p>)}
      {!user && <TextField label="Startpasswort" name="password" type="password" autoComplete="new-password" hint="Mindestens 12 Zeichen. Gib es persönlich weiter, danach ändert die Person es im Konto." />}
      <FormEnd submit={user ? 'Speichern' : 'Person anlegen'} />
    </ActionForm>
  );
}
