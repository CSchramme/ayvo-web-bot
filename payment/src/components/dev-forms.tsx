'use client';
import { useState } from 'react';
import { createKey, createWebhook, updateWebhook } from '@/app/_actions/technik';
import { eventLabel, SCOPE_LABEL } from '@/lib/format';
import { ActionForm, Choices, FormEnd, SelectField, TextField, type Option } from './form';
import { API_SCOPES, WEBHOOK_EVENTS } from '@/server/permissions';

const envOptions = [{ value: 'DEMO', label: 'Demo' }, { value: 'TEST', label: 'Test' }, { value: 'LIVE', label: 'Live' }];
const ENV_HINT: Record<string, string> = { DEMO: 'Zahlungen werden nur simuliert.', TEST: 'Läuft über die Mollie-Testumgebung und braucht einen hinterlegten Mollie-Testschlüssel.', LIVE: 'Echte Zahlungen. Funktioniert erst, wenn ein Owner Live freigegeben hat.' };

export function KeyForm({ projects, env, project }: { projects: Option[]; env: string; project?: string }) {
  const [chosen, setChosen] = useState(env);
  return (
    <ActionForm action={createKey}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Projekt" name="projectId" options={projects} defaultValue={project ?? projects[0]?.value} />
        <TextField label="Name" name="name" maxLength={60} placeholder="Server Shop" autoComplete="off" />
      </div>
      <Choices label="Umgebung" name="environment" single value={[env]} options={envOptions} hint={ENV_HINT[chosen]} onChange={setChosen} />
      <Choices label="Rechte" name="permissions[]" value={['payments:read', 'payments:write']} options={API_SCOPES.map((s) => ({ value: s, label: SCOPE_LABEL[s] ?? s }))} hint="Gib nur, was der Server wirklich braucht." />
      <TextField label="Gültig bis" name="expiresAt" type="date" optional hint="Leer heißt: ohne Ablauf." />
      <FormEnd submit="Schlüssel anlegen" />
    </ActionForm>
  );
}
export function WebhookForm({ projects = [], env = 'DEMO', project, webhook }: { projects?: Option[]; env?: string; project?: string; webhook?: { id: string; url: string; events: string[] } }) {
  return (
    <ActionForm action={webhook ? updateWebhook : createWebhook} fields={webhook ? { id: webhook.id } : undefined}>
      {!webhook && <SelectField label="Projekt" name="projectId" options={projects} defaultValue={project ?? projects[0]?.value} />}
      <TextField label="Adresse" name="url" type="url" inputMode="url" placeholder="https://shop.example.com/webhooks/ayvo" defaultValue={webhook?.url} autoComplete="off" hint="Dein Server muss innerhalb von 10 Sekunden mit einem 2xx-Status antworten." />
      {!webhook && <Choices label="Umgebung" name="environment" single value={[env]} options={envOptions} />}
      <Choices label="Ereignisse" name="events[]" value={webhook?.events ?? ['payment.paid', 'payment.failed', 'payment.refunded']} options={WEBHOOK_EVENTS.map((e) => ({ value: e, label: eventLabel(e) }))} />
      <FormEnd submit={webhook ? 'Speichern' : 'Webhook anlegen'} />
    </ActionForm>
  );
}
