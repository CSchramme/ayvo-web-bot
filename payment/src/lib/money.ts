// Geld ohne Gleitkomma: Eingaben wie "4,99" werden als Text in Cent umgerechnet.
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'DKK', 'NOK', 'SEK', 'PLN', 'CZK', 'HUF', 'RON', 'CAD', 'AUD'] as const;
const ZERO_DECIMALS = new Set(['JPY', 'ISK', 'KRW', 'CLP', 'VND', 'XAF', 'XOF']);
export const decimalsOf = (currency: string) => (ZERO_DECIMALS.has(currency) ? 0 : 2);

/** "1.234,50", "1234.5", "12" → Cent. null bei ungültiger Eingabe. */
export function parseMoney(input: string, currency = 'EUR'): number | null {
  let text = input.replace(/[\s\u00a0€$£]/g, '');
  if (!/^\d[\d.,]*$/.test(text)) return null;
  const digits = decimalsOf(currency);
  // Letztes Trennzeichen mit 1 bis 2 folgenden Ziffern ist das Komma, alles andere sind Tausenderpunkte.
  const match = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const whole = match[1];
  const fraction = match[2] ?? '';
  if (!/^\d+$/.test(whole) && !/^\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(whole)) return null;
  if (fraction.length > digits) return null;
  text = whole.replace(/[.,]/g, '') + fraction.padEnd(digits, '0');
  if (text.length > 10) return null;
  const value = Number.parseInt(text, 10);
  return Number.isSafeInteger(value) ? value : null;
}

/** Cent → "4,99" für Eingabefelder */
export function moneyInput(minor: number, currency = 'EUR'): string {
  const digits = decimalsOf(currency);
  const text = String(Math.abs(minor)).padStart(digits + 1, '0');
  return digits ? `${text.slice(0, -digits)},${text.slice(-digits)}` : text;
}

export function money(minor: number, currency = 'EUR', compact = false): string {
  const digits = decimalsOf(currency);
  const value = minor / 10 ** digits;
  try {
    return new Intl.NumberFormat('de-DE', compact && Math.abs(value) >= 1000
      ? { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }
      : { style: 'currency', currency, minimumFractionDigits: compact ? 0 : digits, maximumFractionDigits: digits }).format(value);
  } catch {
    return `${moneyInput(minor, currency)} ${currency}`;
  }
}
