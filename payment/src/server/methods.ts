// Zahlungsarten mit den Kennungen von Mollie. Ohne Serverzugriff, darf auch die Oberfläche benutzen.
export const PAYMENT_METHODS = [
  { id: 'creditcard', label: 'Kreditkarte' },
  { id: 'paypal', label: 'PayPal' },
  { id: 'applepay', label: 'Apple Pay' },
  { id: 'googlepay', label: 'Google Pay' },
  { id: 'klarna', label: 'Klarna' },
  { id: 'ideal', label: 'iDEAL' },
  { id: 'eps', label: 'eps' },
  { id: 'bancontact', label: 'Bancontact' },
  { id: 'directdebit', label: 'SEPA-Lastschrift' },
  { id: 'banktransfer', label: 'SEPA-Überweisung' },
] as const;
export const methodLabel = (id: string | null) => PAYMENT_METHODS.find((m) => m.id === id)?.label ?? id ?? 'Offen';
