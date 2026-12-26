import type { CheckoutSession } from '@/server/contract';
import { dateTime, safeUrl } from './format';
import { money } from './money';

const STATE: Partial<Record<CheckoutSession['status'], string>> = {
  PENDING: 'Die Zahlung wird gerade geprüft.', AUTHORIZED: 'Die Zahlung ist vorgemerkt.', PAID: 'Schon bezahlt.', FAILED: 'Die Zahlung ist fehlgeschlagen.', CANCELED: 'Die Zahlung wurde abgebrochen.',
  EXPIRED: 'Der Link ist abgelaufen.', PARTIALLY_REFUNDED: 'Teilweise erstattet.', REFUNDED: 'Erstattet.',
};
/** Vorschau, wenn jemand den Bezahllink in Discord, WhatsApp und Co. teilt: Gegenstand, Preis, Verkäufer. Nie Angaben zum Kunden. */
export function checkoutPreview(s: Pick<CheckoutSession, 'status' | 'environment' | 'description' | 'amountMinor' | 'currency' | 'expiresAt' | 'project'>) {
  const item = s.description.length > 120 ? `${s.description.slice(0, 119).trimEnd()}…` : s.description;
  const state = STATE[s.status] ?? (s.expiresAt ? `Bezahlbar bis ${dateTime(s.expiresAt)}.` : 'Jetzt sicher bezahlen.');
  const test = s.environment === 'LIVE' ? '' : s.environment === 'DEMO' ? 'Demo, es wird nichts abgebucht. ' : 'Test, es wird nichts abgebucht. ';
  const logo = safeUrl(s.project.logoUrl);
  return {
    siteName: 'Ayvo Payment',
    title: `${item}: ${money(s.amountMinor, s.currency)}`,
    description: `${test}Verkauft von ${s.project.name}. ${state}`,
    image: logo?.startsWith('https:') && !/\.svg($|\?)/i.test(logo) ? logo : '/mark.png', // SVG zeigen Discord und WhatsApp nicht an
  };
}
