import type { Env, PaymentStatus, SubscriptionStatus } from '@/server/contract';

const ZONE = 'Europe/Berlin';
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, ...o });
const DATE = fmt({ day: '2-digit', month: '2-digit', year: 'numeric' });
const DATE_TIME = fmt({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const TIME = fmt({ hour: '2-digit', minute: '2-digit' });
const DAY = fmt({ day: 'numeric', month: 'short' });
const KEY = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE });

export const date = (iso: string | null | undefined) => (iso ? DATE.format(new Date(iso)) : '–');
export const dateTime = (iso: string | null | undefined) => (iso ? `${DATE_TIME.format(new Date(iso)).replace(',', '')} Uhr` : '–');
export const dayKey = (d: Date) => KEY.format(d);
/** heute → Uhrzeit, sonst Datum */
export function when(iso: string | null | undefined): string {
  if (!iso) return '–';
  const d = new Date(iso);
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return `heute, ${TIME.format(d)}`;
  if (dayKey(d) === dayKey(new Date(now.getTime() - 864e5))) return `gestern, ${TIME.format(d)}`;
  return dayKey(d).slice(0, 4) === dayKey(now).slice(0, 4) ? `${DAY.format(d)}, ${TIME.format(d)}` : DATE_TIME.format(d).replace(',', '');
}
export const count = (n: number) => new Intl.NumberFormat('de-DE').format(n);
export const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
export const percent = (n: number) => new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 }).format(n);

export type Tone = 'green' | 'yellow' | 'violet' | 'blue' | 'danger' | 'none';
export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  CREATED: { label: 'Angelegt', tone: 'none' },
  PENDING: { label: 'Offen', tone: 'yellow' },
  AUTHORIZED: { label: 'Autorisiert', tone: 'blue' },
  PAID: { label: 'Bezahlt', tone: 'green' },
  FAILED: { label: 'Fehlgeschlagen', tone: 'danger' },
  CANCELED: { label: 'Abgebrochen', tone: 'none' },
  EXPIRED: { label: 'Abgelaufen', tone: 'none' },
  PARTIALLY_REFUNDED: { label: 'Teilweise erstattet', tone: 'violet' },
  REFUNDED: { label: 'Erstattet', tone: 'violet' },
};
export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Wartet auf Zahlung', tone: 'yellow' },
  ACTIVE: { label: 'Aktiv', tone: 'green' },
  PAST_DUE: { label: 'Zahlung überfällig', tone: 'danger' },
  CANCELED: { label: 'Gekündigt', tone: 'none' },
  COMPLETED: { label: 'Beendet', tone: 'none' },
};
export const REFUND_STATUS = {
  PENDING: { label: 'In Bearbeitung', tone: 'yellow' },
  SUCCEEDED: { label: 'Erstattet', tone: 'violet' },
  FAILED: { label: 'Fehlgeschlagen', tone: 'danger' },
} as const satisfies Record<string, { label: string; tone: Tone }>;
export const DELIVERY_STATUS = {
  PENDING: { label: 'Wartet', tone: 'yellow' },
  DELIVERED: { label: 'Zugestellt', tone: 'green' },
  RETRYING: { label: 'Wird wiederholt', tone: 'yellow' },
  FAILED: { label: 'Fehlgeschlagen', tone: 'danger' },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export const ENVS: Env[] = ['DEMO', 'TEST', 'LIVE'];
export const ENV_INFO: Record<Env, { label: string; tone: Tone; text: string }> = {
  DEMO: { label: 'DEMO', tone: 'violet', text: 'Simuliert, es fließt kein Geld' },
  TEST: { label: 'TEST', tone: 'blue', text: 'Mollie-Testumgebung, es fließt kein Geld' },
  LIVE: { label: 'LIVE', tone: 'green', text: 'Echte Zahlungen' },
};

export const METHODS: Record<string, string> = {
  creditcard: 'Kreditkarte', card: 'Kreditkarte', paypal: 'PayPal', directdebit: 'SEPA-Lastschrift', sepa: 'SEPA-Lastschrift', sepadirectdebit: 'SEPA-Lastschrift', banktransfer: 'Überweisung', applepay: 'Apple Pay', googlepay: 'Google Pay',
  ideal: 'iDEAL', bancontact: 'Bancontact', eps: 'eps', giropay: 'giropay', klarna: 'Klarna', klarnapaylater: 'Klarna Rechnung', klarnapaynow: 'Klarna Sofort', sofort: 'Sofort', trustly: 'Trustly', twint: 'TWINT', blik: 'BLIK', przelewy24: 'Przelewy24', paybybank: 'Bankzahlung', satispay: 'Satispay', belfius: 'Belfius', kbc: 'KBC', paysafecard: 'paysafecard', giftcard: 'Geschenkkarte', voucher: 'Gutschein', in3: 'in3', riverty: 'Riverty', alma: 'Alma', mybank: 'MyBank', billie: 'Billie',
};
export const methodLabel = (m: string | null | undefined) => (m ? METHODS[m.toLowerCase()] ?? m : 'Noch nicht gewählt');

export function interval(text: string | null | undefined): string {
  if (!text) return '';
  const m = /^(\d+)\s*(day|week|month|year)s?$/.exec(text.trim());
  if (!m) return text;
  const n = Number(m[1]);
  if (n === 12 && m[2] === 'month') return 'jährlich';
  const [one, many] = { day: ['täglich', 'Tage'], week: ['wöchentlich', 'Wochen'], month: ['monatlich', 'Monate'], year: ['jährlich', 'Jahre'] }[m[2] as 'day' | 'week' | 'month' | 'year'];
  return n === 1 ? one : `alle ${n} ${many}`;
}
export const INTERVALS = [
  { value: '1 month', label: 'Monatlich' }, { value: '3 months', label: 'Alle 3 Monate' }, { value: '6 months', label: 'Alle 6 Monate' },
  { value: '12 months', label: 'Jährlich' }, { value: '1 week', label: 'Wöchentlich' }, { value: '14 days', label: 'Alle 14 Tage' },
];

export const EVENT_LABEL: Record<string, string> = {
  'payment.created': 'Zahlung angelegt', 'payment.pending': 'Zahlung offen', 'payment.authorized': 'Zahlung autorisiert', 'payment.paid': 'Zahlung bezahlt', 'payment.failed': 'Zahlung fehlgeschlagen', 'payment.canceled': 'Zahlung abgebrochen', 'payment.expired': 'Zahlung abgelaufen', 'payment.refunded': 'Geld erstattet', 'payment.refund_failed': 'Erstattung fehlgeschlagen', 'payment.charged_back': 'Rückbuchung durch die Bank', 'payment.duplicate': 'Doppelt bezahlt', 'payment.partially_refunded': 'Teilweise erstattet',
  'subscription.created': 'Abo angelegt', 'subscription.updated': 'Abo geändert', 'subscription.canceled': 'Abo gekündigt', 'webhook.test': 'Testereignis',
};
export const eventLabel = (type: string) => EVENT_LABEL[type] ?? type;

export const SCOPE_LABEL: Record<string, string> = {
  'payments:read': 'Zahlungen lesen', 'payments:write': 'Zahlungen anlegen', 'refunds:write': 'Geld erstatten', 'customers:read': 'Kunden lesen', 'customers:write': 'Kunden anlegen',
  'subscriptions:read': 'Abos lesen', 'subscriptions:write': 'Abos anlegen', 'projects:read': 'Projekt lesen', 'webhooks:write': 'Webhooks anlegen',
};

/** Nur http(s)-Adressen als Verweis zulassen, sonst null */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}
/** Interne Ziele: nur eigene Pfade */
export const safePath = (path: string | null | undefined) => (path && /^\/(?![\/\\])/.test(path) ? path : null);
