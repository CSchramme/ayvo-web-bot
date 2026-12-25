'use client';
import { useState } from 'react';
import { createProduct, createProject, updateCheckout, updateProduct, updateProject } from '@/app/_actions/catalog';
import { INTERVALS } from '@/lib/format';
import { moneyInput } from '@/lib/money';
import { ActionForm, AreaField, Choices, FormEnd, SelectField, Submit, TextField, type Option } from './form';
import { MoneyFields } from './money-forms';

type ProductValues = { id: string; name: string; description: string; type: 'ONE_TIME' | 'RECURRING'; amountMinor: number; currency: string; interval: string | null };
export function ProductForm({ projects = [], product }: { projects?: Option[]; product?: ProductValues }) {
  const [type, setType] = useState<string>(product?.type ?? 'ONE_TIME');
  const intervals = product?.interval && !INTERVALS.some((i) => i.value === product.interval) ? [{ value: product.interval, label: product.interval }, ...INTERVALS] : INTERVALS;
  return (
    <ActionForm action={product ? updateProduct : createProduct} fields={product ? { id: product.id } : projects.length === 1 ? { projectId: projects[0].value } : undefined}>
      {!product && projects.length > 1 && <SelectField label="Projekt" name="projectId" placeholder="Projekt wählen" options={projects} />}
      <TextField label="Name" name="name" maxLength={120} defaultValue={product?.name} placeholder="Premium-Mitgliedschaft" />
      <AreaField label="Beschreibung" name="description" optional maxLength={500} defaultValue={product?.description} />
      <Choices label="Abrechnung" name="type" single value={[type]} onChange={setType} options={[{ value: 'ONE_TIME', label: 'Einmalig' }, { value: 'RECURRING', label: 'Wiederkehrend' }]} />
      <MoneyFields amount={product && moneyInput(product.amountMinor, product.currency)} currency={product?.currency} />
      {type === 'RECURRING' && <SelectField label="Abbuchung" name="interval" options={intervals} defaultValue={product?.interval ?? '1 month'} />}
      {product && <p className="text-[13.5px] text-muted">Ein neuer Preis gilt für neue Zahlungen. Laufende Abos behalten ihren Betrag.</p>}
      <FormEnd submit={product ? 'Speichern' : 'Produkt anlegen'} />
    </ActionForm>
  );
}

export function ProjectForm() {
  return (
    <ActionForm action={createProject}>
      <TextField label="Name" name="name" maxLength={80} placeholder="Online-Shop" hint="Steht auf der Bezahlseite." autoFocus />
      <TextField label="Beschreibung" name="description" optional maxLength={300} />
      <TextField label="Website" name="websiteUrl" type="url" inputMode="url" optional placeholder="https://" />
      <FormEnd submit="Projekt anlegen" />
    </ActionForm>
  );
}
function ColorField({ label, name, value, hint }: { label: string; name: string; value: string; hint: string }) {
  const [v, setV] = useState(value);
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-2">
      <label className="grid gap-1.5"><span className="text-[14.5px] font-semibold">&nbsp;</span><input type="color" className="input" aria-label={`${label} auswählen`} value={/^#[0-9a-fA-F]{6}$/.test(v) ? v : '#ffffff'} onChange={(e) => setV(e.target.value)} /></label>
      <TextField label={label} name={name} value={v} onChange={(e) => setV(e.target.value)} hint={hint} maxLength={7} spellCheck={false} autoComplete="off" />
    </div>
  );
}
type ProjectValues = { id: string; name: string; description: string; websiteUrl: string | null; supportEmail: string | null; logoUrl: string | null; primaryColor: string; accentColor: string; successUrl: string | null; cancelUrl: string | null; allowedMethods: string[] };
export function BrandingForm({ project: p }: { project: ProjectValues }) {
  return (
    <ActionForm action={updateProject} fields={{ id: p.id }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" name="name" maxLength={80} defaultValue={p.name} />
        <TextField label="Support-E-Mail" name="supportEmail" type="email" optional defaultValue={p.supportEmail ?? ''} hint="Für Fragen auf der Bezahlseite." />
      </div>
      <AreaField label="Beschreibung" name="description" optional maxLength={300} defaultValue={p.description} hint="Steht auf der Bezahlseite unter dem Namen." />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Website" name="websiteUrl" type="url" optional defaultValue={p.websiteUrl ?? ''} placeholder="https://" />
        <TextField label="Logo" name="logoUrl" type="url" optional defaultValue={p.logoUrl ?? ''} placeholder="https://" hint="Quadratisches Bild, Adresse mit https." />
        <ColorField label="Primärfarbe" name="primaryColor" value={p.primaryColor} hint="Knopf auf der Bezahlseite." />
        <ColorField label="Akzentfarbe" name="accentColor" value={p.accentColor} hint="Gewählte Methode und Logofläche." />
      </div>
      <p className="text-[13.5px] text-muted">Zu dunkle oder zu blasse Farben hellen wir auf der Bezahlseite so weit auf, dass alles lesbar bleibt.</p>
      <div className="flex justify-end"><Submit>Speichern</Submit></div>
    </ActionForm>
  );
}
export function CheckoutForm({ project: p, methods }: { project: ProjectValues; methods: Option[] }) {
  return (
    <ActionForm action={updateCheckout} fields={{ id: p.id }}>
      <Choices label="Zahlungsmethoden" name="allowedMethods[]" options={methods} value={p.allowedMethods} hint="Nichts gewählt heißt: alles, was der Zahlungsanbieter hergibt." />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Adresse nach Erfolg" name="successUrl" type="url" optional defaultValue={p.successUrl ?? ''} placeholder="https://" />
        <TextField label="Adresse nach Abbruch" name="cancelUrl" type="url" optional defaultValue={p.cancelUrl ?? ''} placeholder="https://" />
      </div>
      <div className="flex justify-end"><Submit>Speichern</Submit></div>
    </ActionForm>
  );
}
