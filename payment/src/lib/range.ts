import { dayKey } from './format';
const ZONE = 'Europe/Berlin';
const DAY = 864e5;
export const RANGES = [
  { key: 'heute', label: 'Heute', days: 1 }, { key: '7', label: '7 Tage', days: 7 }, { key: '30', label: '30 Tage', days: 30 }, { key: '90', label: '90 Tage', days: 90 },
] as const;

/** Mitternacht (deutsche Zeit) eines Tages "2026-12-24" als Zeitpunkt */
export function midnight(day: string): Date {
  const guess = new Date(`${day}T00:00:00Z`);
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'medium' }).format(guess);
  const offset = new Date(`${local.replace(' ', 'T')}Z`).getTime() - guess.getTime();
  return new Date(guess.getTime() - offset);
}
const nextDay = (day: string) => dayKey(new Date(midnight(day).getTime() + DAY + DAY / 6));
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** Beginn eines Tages bzw. letzter Augenblick eines Tages als ISO */
export const dayStart = (day?: string) => (isDay(day) ? midnight(day).toISOString() : undefined);
export const dayEnd = (day?: string) => (isDay(day) ? new Date(midnight(nextDay(day)).getTime() - 1).toISOString() : undefined);

export function resolveRange(q: { zeitraum?: string; von?: string; bis?: string }) {
  const today = dayKey(new Date());
  if (q.zeitraum === 'eigen' && isDay(q.von) && isDay(q.bis)) {
    const [a, b] = q.von <= q.bis ? [q.von, q.bis] : [q.bis, q.von];
    return { key: 'eigen', fromDay: a, toDay: b, from: dayStart(a)!, to: dayEnd(b)! };
  }
  const preset = RANGES.find((r) => r.key === q.zeitraum) ?? RANGES[2];
  const fromDay = dayKey(new Date(midnight(today).getTime() - (preset.days - 1) * DAY + DAY / 6));
  return { key: q.zeitraum === 'eigen' ? 'eigen' : preset.key, fromDay, toDay: today, from: dayStart(fromDay)!, to: dayEnd(today)! };
}
