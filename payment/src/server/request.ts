import { headers } from 'next/headers';
import { env } from './env';

/** Adresse der anfragenden Person. Nur der Teil von X-Forwarded-For zählt, den der eigene Proxy angehängt hat. */
export function ipFrom(h: Headers): string {
  const hops = env().TRUSTED_PROXIES;
  const list = (h.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return (hops > 0 ? list.at(-Math.min(hops, list.length)) : list.at(-1))?.slice(0, 64) ?? 'unbekannt';
}
/** Für Protokolle gekürzt: letzter Block bei IPv4, letzte 80 Bit bei IPv6 */
export function shortIp(ip: string): string {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip.replace(/\d+$/, '0');
  if (ip.includes(':')) return `${ip.split(':').slice(0, 3).join(':')}::`;
  return ip;
}
export async function requestHeaders(): Promise<Headers | null> {
  try { return (await headers()) as unknown as Headers; } catch { return null; }
}
export async function clientIp(): Promise<string | null> { const h = await requestHeaders(); return h ? ipFrom(h) : null; }

/** Kommt die Aktion von der eigenen Seite? Ohne Origin gilt sie als fremd. */
export function sameOrigin(h: Headers): boolean {
  const origin = h.get('origin');
  if (!origin || origin === 'null') return false;
  if (origin === env().APP_URL) return true;
  if (env().NODE_ENV === 'production') return false;
  // Entwicklung: der Port darf von APP_URL abweichen
  try { return new URL(origin).host === (h.get('x-forwarded-host') ?? h.get('host')); } catch { return false; }
}
