import { z } from 'zod';

// Umgebungsvariablen, streng geprüft. Erst beim ersten Zugriff, damit "next build" ohne Umgebung läuft.
const empty = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const opt = <T extends z.ZodType>(s: T) => z.preprocess(empty, s.optional());
const url = (name: string) => z.string().trim().refine((v) => { try { const u = new URL(v); return (u.protocol === 'https:' || u.protocol === 'http:') && u.pathname === '/' && !u.search && !u.hash; } catch { return false; } }, `${name} muss eine Adresse ohne Pfad sein, z.B. https://payment.example.com`).transform((v) => new URL(v).origin);
const flag = z.preprocess((v) => (v === undefined || v === '' ? false : v === '1' || v === 'true' ? true : v === '0' || v === 'false' ? false : v), z.boolean('nur 1 oder 0'));
const int = (def: number, min: number, max: number) => z.preprocess((v) => (v === undefined || v === '' ? def : Number(v)), z.number('keine Zahl').int('keine ganze Zahl').min(min, `mindestens ${min}`).max(max, `höchstens ${max}`));

export function decodeEncryptionKey(v: string): Buffer | null {
  if (/^[0-9a-f]{64}$/i.test(v)) return Buffer.from(v, 'hex');
  if (/^[A-Za-z0-9+/_-]{43}=?$/.test(v)) { const b = Buffer.from(v, 'base64'); return b.length === 32 ? b : null; }
  return null;
}

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  DATABASE_URL: z.string('fehlt').trim().regex(/^postgres(ql)?:\/\//, 'muss mit postgresql:// beginnen'),
  APP_URL: url('APP_URL').default('http://localhost:3200'),
  API_URL: opt(url('API_URL')),
  HOOKS_URL: opt(url('HOOKS_URL')),
  DOCS_URL: opt(url('DOCS_URL')),
  ENCRYPTION_KEY: z.string('fehlt').trim().refine((v) => decodeEncryptionKey(v) !== null, 'muss genau 32 Byte sein, als Base64 oder 64 Hexzeichen (openssl rand -base64 32)'),
  DISCORD_CLIENT_ID: opt(z.string().trim().regex(/^\d{17,20}$/, 'ist keine Discord-ID')),
  DISCORD_CLIENT_SECRET: opt(z.string().trim().min(16, 'ist zu kurz')),
  DISCORD_URL: url('DISCORD_URL').default('https://discord.com'),
  OWNER_DISCORD_IDS: z.string().default('').transform((v) => v.split(/[\s,]+/).filter(Boolean)).refine((l) => l.every((x) => /^\d{17,20}$/.test(x)), 'braucht Discord-IDs, mit Komma getrennt'),
  MOLLIE_TEST_KEY: opt(z.string().trim().regex(/^test_[A-Za-z0-9]{20,}$/, 'muss mit test_ beginnen')),
  MOLLIE_LIVE_KEY: opt(z.string().trim().regex(/^live_[A-Za-z0-9]{20,}$/, 'muss mit live_ beginnen')),
  MOLLIE_API_URL: opt(url('MOLLIE_API_URL')),
  ALLOW_INSECURE_WEBHOOKS: flag,
  TRUSTED_PROXIES: int(1, 0, 5),
  API_RATE_LIMIT: int(120, 1, 100000),
  DISABLE_JOBS: flag,
  LOG_LEVEL: z.preprocess(empty, z.enum(['debug', 'info', 'warn', 'error']).default('info')),
}).superRefine((v, ctx) => {
  const prod = v.NODE_ENV === 'production';
  const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/;
  for (const k of ['APP_URL', 'API_URL', 'HOOKS_URL', 'DOCS_URL'] as const) if (prod && v[k]?.startsWith('http:') && !local.test(v[k])) ctx.addIssue({ code: 'custom', path: [k], message: 'braucht im Produktivbetrieb https' });
  if (prod && v.ALLOW_INSECURE_WEBHOOKS) ctx.addIssue({ code: 'custom', path: ['ALLOW_INSECURE_WEBHOOKS'], message: 'ist nur in der Entwicklung erlaubt' });
  if (prod && v.MOLLIE_API_URL) ctx.addIssue({ code: 'custom', path: ['MOLLIE_API_URL'], message: 'ist nur für Tests erlaubt' });
  if (prod && v.DISCORD_URL !== 'https://discord.com') ctx.addIssue({ code: 'custom', path: ['DISCORD_URL'], message: 'ist nur für Tests erlaubt' });
});
export type AppEnv = Omit<z.infer<typeof schema>, 'API_URL' | 'HOOKS_URL' | 'DOCS_URL'> & { API_URL: string; HOOKS_URL: string; DOCS_URL: string };

let cached: AppEnv | undefined;
export function env(): AppEnv {
  if (cached) return cached;
  const r = schema.safeParse(process.env);
  if (!r.success) throw new Error(`Die Konfiguration ist unvollständig:\n${r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}\nVorlage: .env.example`);
  const v = r.data;
  return (cached = { ...v, API_URL: v.API_URL ?? v.APP_URL, HOOKS_URL: v.HOOKS_URL ?? v.APP_URL, DOCS_URL: v.DOCS_URL ?? v.APP_URL });
}
/** nur für Tests */
export function resetEnv() { cached = undefined; }
export const isHttps = () => env().APP_URL.startsWith('https:');
