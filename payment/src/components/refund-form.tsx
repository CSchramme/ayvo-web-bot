'use client';
import { useState } from 'react';
import { refundPayment } from '@/app/_actions/money';
import { money, moneyInput } from '@/lib/money';
import { ActionForm, Choices, FormEnd, TextField } from './form';

export function RefundForm({ paymentId, rest, currency }: { paymentId: string; rest: number; currency: string }) {
  // Ein Schlüssel je geöffnetem Dialog: doppeltes Absenden erstattet nur einmal.
  const [key] = useState(() => crypto.randomUUID());
  const [mode, setMode] = useState('full');
  return (
    <ActionForm action={refundPayment} fields={{ paymentId, currency, max: String(rest), idempotencyKey: key }}>
      <Choices label="Wie viel?" name="mode" single value={['full']} options={[{ value: 'full', label: `Alles, ${money(rest, currency)}` }, { value: 'part', label: 'Teilbetrag' }]} onChange={setMode} />
      {mode === 'part' && <TextField label={`Betrag in ${currency}`} name="amount" inputMode="decimal" autoComplete="off" placeholder={moneyInput(rest, currency)} hint={`Höchstens ${money(rest, currency)}`} autoFocus />}
      <TextField label="Grund" name="reason" optional maxLength={300} placeholder="Zum Beispiel: Bestellung storniert" hint="Steht nur in der Verwaltung und im Protokoll." />
      <FormEnd submit="Geld erstatten" />
    </ActionForm>
  );
}
