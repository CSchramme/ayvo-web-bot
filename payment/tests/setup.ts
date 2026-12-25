// Jede Testdatei bekommt ihre eigene, fertig migrierte Datenbank.
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, inject, vi } from 'vitest';
import { discordUrl } from './discord-mock';
import { request } from './request';

const base = inject('dbBase'), name = `t_${randomBytes(6).toString('hex')}`;
const admin = new pg.Client(`${base}/postgres`);
await admin.connect();
for (let k = 0; ; k++) { try { await admin.query(`CREATE DATABASE ${name} TEMPLATE vorlage`); break; } catch (e) { if (k > 30) throw e; await new Promise((r) => setTimeout(r, 200)); } }
await admin.end();
for (const k of Object.keys(process.env)) if (/^(MOLLIE_|DISCORD_|OWNER_|API_URL|HOOKS_URL|DOCS_URL)/.test(k)) delete process.env[k];
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: `${base}/${name}`, APP_URL: 'http://localhost:3200', HOOKS_URL: 'https://hooks.example.com', ENCRYPTION_KEY: randomBytes(32).toString('base64'), DISCORD_CLIENT_ID: '100000000000000001', DISCORD_CLIENT_SECRET: randomBytes(16).toString('hex'), DISCORD_URL: discordUrl, OWNER_DISCORD_IDS: '100000000000000002', DISABLE_JOBS: '1', ALLOW_INSECURE_WEBHOOKS: '1', LOG_LEVEL: 'error' });

vi.mock('next/headers', () => ({
  headers: async () => request.headers,
  cookies: async () => ({ get: (k: string) => (request.cookies.has(k) ? { name: k, value: request.cookies.get(k)! } : undefined), set: (k: string, v: string, o?: { maxAge?: number }) => { if (o?.maxAge === 0) request.cookies.delete(k); else request.cookies.set(k, v); request.lastCookie = { name: k, options: o ?? {} }; } }),
}));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); } }));
afterAll(async () => { await (await import('@/server/db')).closeDb(); });
