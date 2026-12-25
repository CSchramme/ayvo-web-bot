import { AppError } from './errors';

// Nur Währungen mit zwei Nachkommastellen, die auch Mollie annimmt.
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'DKK', 'NOK', 'SEK', 'PLN', 'CZK', 'HUF', 'RON', 'CAD', 'AUD'] as const;
export const MAX_MINOR = 100_000_000; // eine Million

export function assertCurrency(c: string): string {
  if (!(CURRENCIES as readonly string[]).includes(c)) throw new AppError('invalid_currency', `Die Währung ${/^[A-Za-z]{3}$/.test(c) ? c : ''} wird nicht unterstützt.`.replace('  ', ' '), 400, { currency: 'Nicht unterstützt' });
  return c;
}
export function assertMinor(n: number): number {
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_MINOR) throw new AppError('invalid_amount', 'Der Betrag muss zwischen 0,01 und 1.000.000,00 liegen.', 400, { amount: 'Ungültiger Betrag' });
  return n;
}
/** "4.99" -> 499, ohne Gleitkomma. Alles andere als Ziffern, Punkt und genau zwei Stellen ist ein Fehler. */
export function parseValue(v: string): number {
  const m = /^(0|[1-9]\d{0,6})\.(\d{2})$/.exec(v);
  if (!m) throw new AppError('invalid_amount', 'amount.value muss ein Text mit genau zwei Nachkommastellen sein, z.B. "4.99".', 400, { 'amount.value': 'Format 4.99' });
  return assertMinor(Number(m[1]) * 100 + Number(m[2]));
}
export function formatValue(minor: number): string {
  const s = String(Math.abs(minor)).padStart(3, '0');
  return `${minor < 0 ? '-' : ''}${s.slice(0, -2)}.${s.slice(-2)}`;
}
export const formatMoney = (minor: number, currency: string) => new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(minor / 100);
