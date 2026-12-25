import { AppError } from './errors';

export const ZONE = 'Europe/Berlin';
export const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/** Tag in Berlin als JJJJ-MM-TT */
export const berlinDay = (d: Date) => fmt.format(d).slice(0, 10);
/** Beginn eines Berliner Tages als Zeitpunkt */
export function berlinStart(day: string): Date {
  const guess = Date.parse(`${day}T00:00:00Z`);
  const offset = (t: number) => Date.parse(`${fmt.format(new Date(t)).replace(', ', 'T')}Z`) - t;
  return new Date(guess - offset(guess - offset(guess)));
}
export function nextDay(day: string) { return new Date(Date.parse(`${day}T12:00:00Z`) + DAY).toISOString().slice(0, 10); }
/** Grenzen eines Zeitraums. Ein reines Datum meint den ganzen Berliner Tag. */
export function parseBound(v: string | undefined, end: boolean): Date | undefined {
  if (!v) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))) return end ? new Date(berlinStart(nextDay(v)).getTime() - 1) : berlinStart(v);
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new AppError('invalid_date', 'Das Datum ist ungültig.');
  return new Date(t);
}

const UNITS = { day: 'day', days: 'day', week: 'week', weeks: 'week', month: 'month', months: 'month', year: 'year', years: 'year' } as const;
/** Abo-Abstände wie bei Mollie: höchstens ein Jahr. "1 year" wird zu "12 months". */
export function parseInterval(v: string): { n: number; unit: 'day' | 'week' | 'month'; text: string } {
  const m = /^([1-9]\d{0,2}) (days?|weeks?|months?|years?)$/.exec(v.trim().toLowerCase());
  const bad = () => new AppError('invalid_interval', 'Der Abstand muss z.B. "1 month", "12 months" oder "14 days" sein, höchstens ein Jahr.', 400, { interval: 'Ungültig' });
  if (!m) throw bad();
  let n = Number(m[1]), unit: 'day' | 'week' | 'month' | 'year' = UNITS[m[2] as keyof typeof UNITS];
  if (unit === 'year') { n *= 12; unit = 'month'; }
  if ((unit === 'day' && n > 365) || (unit === 'week' && n > 52) || (unit === 'month' && n > 12)) throw bad();
  return { n, unit, text: `${n} ${unit}${n === 1 ? '' : 's'}` };
}
export function addInterval(from: Date, interval: string): Date {
  const { n, unit } = parseInterval(interval);
  const d = new Date(from);
  if (unit === 'day') d.setUTCDate(d.getUTCDate() + n);
  else if (unit === 'week') d.setUTCDate(d.getUTCDate() + 7 * n);
  else { const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); }
  return d;
}
