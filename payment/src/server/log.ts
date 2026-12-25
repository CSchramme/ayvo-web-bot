// Strukturierte Logs als JSON-Zeilen. Geheimnisse und Personendaten werden geschwärzt.
type Level = 'debug' | 'info' | 'warn' | 'error';
const RANK: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const SECRET_KEY = /pass|secret|token|authorization|cookie|api.?key|csrf|totp|iban|card|cvv|^email$|^phone$/i;

export function redactText(s: string) {
  return s
    .replace(/\b(ayvo_(?:demo|test|live)_)[A-Za-z0-9_-]{20,}/g, '$1[geschwärzt]')
    .replace(/\b((?:test|live|access|whsec)_)[A-Za-z0-9_-]{16,}/g, '$1[geschwärzt]')
    .replace(/(postgres(?:ql)?:\/\/[^:/\s]+:)[^@\s]+@/g, '$1[geschwärzt]@')
    .replace(/Bearer\s+\S+/gi, 'Bearer [geschwärzt]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[E-Mail]');
}
export function redact(v: unknown, depth = 0): unknown {
  if (typeof v === 'string') return redactText(v).slice(0, 2000);
  if (v === null || typeof v !== 'object') return typeof v === 'bigint' ? String(v) : v;
  if (depth > 4) return '[…]';
  if (v instanceof Error) return { name: v.name, message: redactText(v.message).slice(0, 1000), code: (v as { code?: unknown }).code, stack: process.env.NODE_ENV === 'production' ? undefined : redactText(v.stack ?? '').slice(0, 2000) };
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => redact(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) && typeof x !== 'boolean' ? '[geschwärzt]' : redact(x, depth + 1)]));
}
function write(level: Level, msg: string, data?: Record<string, unknown>) {
  const min = (process.env.LOG_LEVEL as Level) in RANK ? (process.env.LOG_LEVEL as Level) : 'info';
  if (RANK[level] < RANK[min]) return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg: redactText(msg), ...(data ? (redact(data) as object) : {}) });
  (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(`${line}\n`);
}
export const log = {
  debug: (m: string, d?: Record<string, unknown>) => write('debug', m, d),
  info: (m: string, d?: Record<string, unknown>) => write('info', m, d),
  warn: (m: string, d?: Record<string, unknown>) => write('warn', m, d),
  error: (m: string, d?: Record<string, unknown>) => write('error', m, d),
};
