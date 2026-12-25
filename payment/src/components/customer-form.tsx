'use client';
import { createCustomer, updateCustomer } from '@/app/_actions/catalog';
import { ActionForm, FormEnd, SelectField, TextField, type Option } from './form';
type Values = { id: string; email: string; name: string | null; phone: string | null; company: string | null };
export function CustomerForm({ projects = [], customer }: { projects?: Option[]; customer?: Values }) {
  return (
    <ActionForm action={customer ? updateCustomer : createCustomer} fields={customer ? { id: customer.id } : projects.length === 1 ? { projectId: projects[0].value } : undefined}>
      {!customer && projects.length > 1 && <SelectField label="Projekt" name="projectId" placeholder="Projekt wählen" options={projects} />}
      <TextField label="E-Mail" name="email" type="email" autoComplete="off" defaultValue={customer?.email} />
      <TextField label="Name" name="name" optional autoComplete="off" defaultValue={customer?.name ?? ''} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Firma" name="company" optional autoComplete="off" defaultValue={customer?.company ?? ''} />
        <TextField label="Telefon" name="phone" type="tel" optional autoComplete="off" defaultValue={customer?.phone ?? ''} />
      </div>
      <FormEnd submit={customer ? 'Speichern' : 'Kunde anlegen'} />
    </ActionForm>
  );
}
