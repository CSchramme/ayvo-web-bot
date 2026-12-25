'use client';
import { useState } from 'react';
import { Building2, CreditCard, Landmark, Lock, Smartphone, Wallet, type LucideIcon } from 'lucide-react';
import { cancelCheckout, simulateCheckout, startCheckout } from '@/app/_actions/checkout';
import { ActionButton, ActionForm, Choices, Submit, TextField, useFormState } from './form';

type Method = { id: string; label: string };
const ICON: Record<string, LucideIcon> = { creditcard: CreditCard, paypal: Wallet, applepay: Smartphone, googlepay: Smartphone, directdebit: Landmark, banktransfer: Landmark, ideal: Building2, eps: Building2, bancontact: CreditCard };
const OUTCOMES = [
  { value: 'paid', label: 'Bezahlt' }, { value: 'failed', label: 'Fehlgeschlagen' }, { value: 'canceled', label: 'Abgebrochen' },
  { value: 'pending', label: 'Bleibt offen' }, { value: 'paid_later', label: 'Später bezahlt' }, { value: 'expired', label: 'Abgelaufen' },
];
function MethodList({ methods }: { methods: Method[] }) {
  const error = useFormState().fields.method;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-3 text-[17px] font-bold">Womit möchtest du bezahlen?</legend>
      {methods.map((m, i) => {
        const Icon = ICON[m.id] ?? Wallet;
        return (
          <label key={m.id} className="co-method">
            <input type="radio" name="method" value={m.id} defaultChecked={i === 0} className="sr-only" />
            <Icon className="size-5" aria-hidden /><span className="flex-1 font-semibold">{m.label}</span><span className="co-dot" aria-hidden />
          </label>
        );
      })}
      {error && <p className="text-[13.5px] font-medium text-danger-text">{error}</p>}
    </fieldset>
  );
}

export function CheckoutPay({ token, demo, methods, amount, customer }: { token: string; demo: boolean; methods: Method[]; amount: string; customer: { name: string | null; email: string } | null }) {
  const [outcome, setOutcome] = useState('paid');
  return (
    <div className="grid gap-3">
      <ActionForm action={demo ? simulateCheckout : startCheckout} fields={{ token }} className="grid gap-7">
        {customer ? (
          <div><h2 className="!text-[17px]">Rechnung an</h2><p className="mt-1.5 break-words text-text-2">{customer.name && <>{customer.name}<br /></>}{customer.email}</p></div>
        ) : demo && (
          <div className="grid gap-4"><h2 className="!text-[17px]">Deine Daten</h2><div className="grid gap-4 sm:grid-cols-2"><TextField label="E-Mail" name="email" type="email" optional autoComplete="email" /><TextField label="Name" name="name" optional autoComplete="name" /></div></div>
        )}
        {methods.length > 0 && <MethodList methods={methods} />}
        {demo && (
          <div className="rounded-[22px] bg-violet-soft p-4 [&_.choice]:min-h-11">
            <Choices label="Was soll in der Simulation passieren?" name="outcome" single value={[outcome]} options={OUTCOMES} onChange={setOutcome} />
            {outcome === 'paid_later' && <p className="mt-2 text-[13.5px] text-text-2">Die Zahlung bleibt erst offen und wird kurz darauf von selbst bezahlt.</p>}
          </div>
        )}
        <Submit className="btn co-pay w-full"><Lock className="ic" aria-hidden />{demo ? `${amount} bezahlen (Demo)` : `Weiter und ${amount} bezahlen`}</Submit>
      </ActionForm>
      <ActionButton action={cancelCheckout} fields={{ token }} className="btn btn-bare w-full text-muted">Zahlung abbrechen</ActionButton>
      {!demo && <p className="text-center text-[13.5px] text-muted">Deine Zahlungsdaten gibst du beim Zahlungsanbieter Mollie ein. Wir speichern sie nicht.</p>}
    </div>
  );
}
