'use client';
import { useState } from 'react';
import { createPayment, createSubscription } from '@/app/_actions/money';
import { INTERVALS } from '@/lib/format';
import { CURRENCIES } from '@/lib/money';
import { ActionForm, Choices, FormEnd, SelectField, TextField, type Option } from './form';

export const currencyOptions = CURRENCIES.map((c) => ({ value: c, label: c }));
type Linked = Option & { projectId: string };

export function MoneyFields({ amount, currency = 'EUR' }: { amount?: string; currency?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-3">
      <TextField label="Betrag" name="amount" inputMode="decimal" placeholder="4,99" autoComplete="off" defaultValue={amount} />
      <SelectField label="Währung" name="currency" options={currencyOptions} defaultValue={currency} />
    </div>
  );
}

function useProject(projects: Option[], fixed?: string) {
  const [project, setProject] = useState(fixed ?? (projects.length === 1 ? projects[0].value : ''));
  const field = fixed || projects.length === 1
    ? <input type="hidden" name="projectId" value={project} />
    : <SelectField label="Projekt" name="projectId" placeholder="Projekt wählen" options={projects} value={project} onChange={(e) => setProject(e.target.value)} />;
  return { project, field };
}

export function PaymentForm({ projects, products, customer }: { projects: Option[]; products: Linked[]; customer?: { projectId: string; email: string; name: string } }) {
  const { project, field } = useProject(projects, customer?.projectId);
  const fitting = products.filter((p) => p.projectId === project);
  const [wish, setKind] = useState<string | null>(null);
  const kind = fitting.length ? wish ?? 'product' : 'free';
  return (
    <ActionForm action={createPayment}>
      {field}
      {fitting.length > 0 ? <Choices key={`k-${project}`} label="Wofür?" name="kind" single value={[kind]} onChange={setKind} options={[{ value: 'product', label: 'Produkt' }, { value: 'free', label: 'Freier Betrag' }]} /> : <input type="hidden" name="kind" value="free" />}
      {kind === 'product'
        ? <SelectField key={`s-${project}`} label="Produkt" name="productId" placeholder="Produkt wählen" options={fitting} hint="Der Preis kommt aus dem Produkt." />
        : <><MoneyFields /><TextField label="Beschreibung" name="description" maxLength={200} placeholder="Premium-Mitgliedschaft" hint="Steht auf der Bezahlseite." /></>}
      <TextField label="Bestellnummer" name="orderId" optional maxLength={100} autoComplete="off" />
      {customer
        ? <><input type="hidden" name="email" value={customer.email} /><input type="hidden" name="name" value={customer.name} /></>
        : <div className="grid gap-4 sm:grid-cols-2"><TextField label="E-Mail" name="email" type="email" optional autoComplete="off" /><TextField label="Name" name="name" optional autoComplete="off" /></div>}
      <TextField label="Rückkehr-Adresse" name="returnUrl" type="url" inputMode="url" optional placeholder="https://" hint="Dorthin führt der Knopf nach dem Bezahlen. Leer: Adresse aus dem Projekt." />
      <FormEnd submit="Zahlung anlegen" />
    </ActionForm>
  );
}

export function SubscriptionForm({ projects, products, customers, customer }: { projects: Option[]; products: Linked[]; customers: Linked[]; customer?: { id: string; projectId: string } }) {
  const { project, field } = useProject(projects, customer?.projectId);
  const fitting = products.filter((p) => p.projectId === project);
  const people = customers.filter((c) => c.projectId === project);
  const [wish, setKind] = useState<string | null>(null);
  const kind = fitting.length ? wish ?? 'product' : 'free';
  return (
    <ActionForm action={createSubscription}>
      {field}
      {customer ? <input type="hidden" name="customerId" value={customer.id} /> : <SelectField key={`p-${project}`} label="Kunde" name="customerId" placeholder={!project ? 'Erst ein Projekt wählen' : people.length ? 'Person wählen' : 'In diesem Projekt gibt es noch keine Kunden'} options={people} />}
      {fitting.length > 0 ? <Choices key={`k-${project}`} label="Wofür?" name="kind" single value={[kind]} onChange={setKind} options={[{ value: 'product', label: 'Produkt' }, { value: 'free', label: 'Freier Betrag' }]} /> : <input type="hidden" name="kind" value="free" />}
      {kind === 'product'
        ? <SelectField key={`s-${project}`} label="Produkt" name="productId" placeholder="Produkt wählen" options={fitting} hint="Preis und Abstand kommen aus dem Produkt." />
        : <><MoneyFields /><SelectField label="Abbuchung" name="interval" options={INTERVALS} /><TextField label="Beschreibung" name="description" maxLength={200} placeholder="Premium-Mitgliedschaft" /></>}
      <FormEnd submit="Abo anlegen" />
    </ActionForm>
  );
}
