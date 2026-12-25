// Rahmen der REST-API: Schlüssel prüfen, Limit, Rechte, Idempotenz, einheitliche Fehler, Protokoll.
import { z } from 'zod';
import type { ApiKey, Prisma, Project } from '@/generated/prisma/client';
import { sha256 } from './crypto';
import { db, isUnique } from './db';
import { env } from './env';
import { AppError, isAppError } from './errors';
import { log } from './log';
import type { API_SCOPES } from './permissions';
import { hit } from './ratelimit';
import { ipFrom, shortIp } from './request';
import { MIN } from './time';

export type Scope = (typeof API_SCOPES)[number];
export type ApiContext = { key: ApiKey; project: Project; environment: ApiKey['environment']; url: URL; params: Record<string, string>; body: unknown; /** gleichbleibend bei Wiederholung mit demselben Idempotency-Key */ seed: string | null; idempotencyKey: string | null };
type Result = { status?: number; body: Record<string, unknown> };
type Options = { scope: Scope; body?: boolean; run: (c: ApiContext) => Promise<Result> };

const MAX_BODY = 64 * 1024;
const err = (code: string, message: string, status: number) => new AppError(code, message, status);

async function readJson(req: Request): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) throw err('unsupported_media_type', 'Bitte Content-Type: application/json senden.', 415);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) throw err('payload_too_large', 'Die Anfrage ist zu groß (höchstens 64 KB).', 413);
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) for await (const c of req.body as unknown as AsyncIterable<Uint8Array>) { size += c.length; if (size > MAX_BODY) throw err('payload_too_large', 'Die Anfrage ist zu groß (höchstens 64 KB).', 413); chunks.push(c); }
  if (!size) return {};
  try { const v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); if (v === null || typeof v !== 'object' || Array.isArray(v)) throw 0; return v; } catch { throw err('invalid_json', 'Der Inhalt ist kein gültiges JSON-Objekt.', 400); }
}
const stable = (v: unknown): unknown => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, stable(x)])) : v);

async function authenticate(req: Request, ip: string): Promise<{ key: ApiKey; project: Project }> {
  const m = /^Bearer (ayvo_(demo|test|live)_[A-Za-z0-9_-]{43,100})$/.exec(req.headers.get('authorization') ?? '');
  const row = m ? await db.apiKey.findUnique({ where: { hash: sha256(m[1]!) }, include: { project: true } }) : null;
  const bad = !row || row.revokedAt || row.project.deletedAt || row.environment.toLowerCase() !== m![2];
  if (bad) {
    if (!(await hit(`api-fail:${ip}`, 30, MIN)).ok) throw err('rate_limited', 'Zu viele Anfragen mit ungültigem Schlüssel.', 429);
    throw req.headers.has('authorization') ? err('invalid_api_key', 'Der API-Key ist ungültig.', 401) : err('missing_api_key', 'Der API-Key fehlt. Erwartet wird: Authorization: Bearer ayvo_…', 401);
  }
  if (!row.active) throw err('api_key_disabled', 'Der API-Key ist abgeschaltet.', 401);
  if (row.expiresAt && row.expiresAt <= new Date()) throw err('api_key_expired', 'Der API-Key ist abgelaufen.', 401);
  if (!row.project.active) throw err('project_inactive', 'Das Projekt ist deaktiviert.', 403);
  const { project, ...key } = row;
  return { key, project };
}
/** projectId in Anfragen ist nur eine Gegenprobe. Welches Projekt gilt, bestimmt allein der Schlüssel. */
export function assertOwnProject(c: ApiContext, wanted: string | null | undefined) {
  if (wanted != null && wanted !== c.project.id && wanted !== c.project.slug) throw err('project_mismatch', 'Der API-Key gehört zu einem anderen Projekt.', 403);
}

/** Führt etwas höchstens einmal je Idempotency-Key aus. Gleichzeitige Wiederholungen warten auf das erste Ergebnis. */
async function once(c: ApiContext, method: string, run: () => Promise<Result>): Promise<Result & { replayed?: boolean }> {
  if (!c.idempotencyKey) return run();
  const at = { projectId: c.project.id, environment: c.environment, key: c.idempotencyKey }, requestHash = sha256(JSON.stringify([method, c.url.pathname, stable(c.body)]));
  let id: string | null = null;
  for (let wait = 0; ; wait++) {
    try { id = (await db.idempotencyKey.create({ data: { ...at, requestHash } })).id; break; } catch (e) { if (!isUnique(e)) throw e; }
    const row = await db.idempotencyKey.findUnique({ where: { projectId_environment_key: at } });
    if (!row) continue; // erste Anfrage ist gescheitert und hat freigegeben
    if (row.requestHash !== requestHash) throw err('idempotency_conflict', 'Dieser Idempotency-Key wurde schon mit anderem Inhalt benutzt.', 409);
    if (row.statusCode !== null) return { status: row.statusCode, body: row.responseBody as Record<string, unknown>, replayed: true };
    if (Date.now() - row.createdAt.getTime() > 2 * MIN) {
      // Der Prozess ist mittendrin ausgefallen. Einer übernimmt, dank seed entsteht nichts doppelt.
      const took = await db.idempotencyKey.updateMany({ where: { id: row.id, createdAt: row.createdAt, statusCode: null }, data: { createdAt: new Date() } });
      if (took.count) { id = row.id; break; }
    }
    if (wait > 60) throw err('idempotency_in_progress', 'Eine Anfrage mit diesem Idempotency-Key läuft noch.', 409);
    await new Promise((r) => setTimeout(r, 200));
  }
  c.seed = `idem:${id}`;
  let r: Result;
  try { r = await run(); } catch (e) {
    // Eindeutige Ablehnungen merken, vorübergehende Fehler freigeben, damit ein neuer Versuch möglich ist
    const s = isAppError(e) ? e.status : 500;
    if (s >= 500 || s === 429 || s === 401) await db.idempotencyKey.delete({ where: { id } }).catch(() => {});
    else await db.idempotencyKey.update({ where: { id }, data: { statusCode: s, responseBody: errorBody(e as AppError) as Prisma.InputJsonObject } });
    throw e;
  }
  await db.idempotencyKey.update({ where: { id }, data: { statusCode: r.status ?? 200, responseBody: r.body as Prisma.InputJsonObject } });
  return r;
}
const errorBody = (e: AppError) => ({ success: false, error: { code: e.code, message: e.message, ...(e.fields ? { fields: e.fields } : {}) } });

/** Baut den Handler für eine Route */
export function api(o: Options) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }): Promise<Response> => {
    const started = performance.now(), url = new URL(req.url), ip = ipFrom(req.headers), headers = new Headers({ 'cache-control': 'no-store' });
    let who: { key: ApiKey; project: Project } | null = null, status = 500, body: Record<string, unknown>, code: string | null = null;
    try {
      who = await authenticate(req, ip);
      const max = env().API_RATE_LIMIT, rate = await hit(`api:${who.key.id}`, max, MIN);
      headers.set('ratelimit-limit', String(max)); headers.set('ratelimit-remaining', String(rate.remaining)); headers.set('ratelimit-reset', String(Math.max(0, Math.ceil((rate.resetAt.getTime() - Date.now()) / 1000))));
      if (!rate.ok) { headers.set('retry-after', headers.get('ratelimit-reset')!); throw err('rate_limited', `Mehr als ${max} Anfragen pro Minute.`, 429); }
      if (!who.key.permissions.includes(o.scope)) throw err('insufficient_scope', `Dem API-Key fehlt das Recht ${o.scope}.`, 403);
      const idem = req.method === 'POST' ? req.headers.get('idempotency-key') : null;
      if (idem !== null && !/^[\x21-\x7e]{1,200}$/.test(idem)) throw err('invalid_idempotency_key', 'Der Idempotency-Key darf 1 bis 200 sichtbare ASCII-Zeichen haben.', 400);
      const c: ApiContext = { ...who, environment: who.key.environment, url, params: await ctx.params, body: o.body ? await readJson(req) : {}, seed: null, idempotencyKey: idem };
      const r = await once(c, req.method, () => o.run(c));
      if ('replayed' in r && r.replayed) headers.set('idempotent-replayed', 'true');
      status = r.status ?? 200; body = r.body; if (body.success === false) code = (body.error as { code?: string }).code ?? null;
      if (!who.key.lastUsedAt || Date.now() - who.key.lastUsedAt.getTime() > MIN) await db.apiKey.updateMany({ where: { id: who.key.id }, data: { lastUsedAt: new Date() } });
    } catch (e) {
      const known = e instanceof z.ZodError ? zodError(e) : isAppError(e) ? e : null;
      if (!known) log.error('API-Fehler', { method: req.method, path: url.pathname, error: e });
      const x = known ?? err('internal_error', 'Interner Fehler. Bitte später erneut versuchen.', 500);
      status = x.status; code = x.code; body = errorBody(x);
      if (status === 401) headers.set('www-authenticate', 'Bearer');
    }
    const durationMs = Math.round(performance.now() - started);
    log.info('api', { method: req.method, path: url.pathname, status, durationMs, code });
    // Nur Pfad ohne Suchwerte, kein Inhalt, gekürzte IP
    await db.apiRequestLog.create({ data: { projectId: who?.project.id ?? null, apiKeyId: who?.key.id ?? null, environment: who?.key.environment ?? null, method: req.method, path: url.pathname.slice(0, 300), status, durationMs, errorCode: code, ip: shortIp(ip) } }).catch(() => {});
    return Response.json(body, { status, headers });
  };
}
function zodError(e: z.ZodError) {
  const fields: Record<string, string> = {};
  for (const i of e.issues) fields[i.path.join('.') || (i.code === 'unrecognized_keys' ? i.keys.join(', ') : 'body')] ??= i.message;
  const [f, m] = Object.entries(fields)[0]!;
  return new AppError('validation_error', `${f}: ${m}`, 400, fields);
}

// ---------------------------------------------------------------- Bausteine für Anfragen
z.config(z.locales.de());
export const sAmount = z.strictObject({ currency: z.string().regex(/^[A-Z]{3}$/, 'Dreistelliger Code wie EUR'), value: z.string('Muss ein Text sein, z.B. "4.99"') });
export const sText = (max: number) => z.string().trim().min(1).max(max);
export const sEmail = z.string().trim().max(254).pipe(z.email('Ungültige E-Mail-Adresse')).transform((v) => v.toLowerCase());
export const sUrl = z.string().max(2000).refine((v) => { try { const u = new URL(v); return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username; } catch { return false; } }, 'Vollständige Adresse mit http(s) nötig');
export const sMeta = z.record(z.string().max(64), z.union([z.string().max(500), z.number(), z.boolean(), z.null()])).refine((m) => Object.keys(m).length <= 40, 'Höchstens 40 Einträge');

export function listQuery(url: URL, extra: string[] = []) {
  const known = new Set(['page', 'pageSize', 'limit', 'from', 'to', 'projectId', ...extra]);
  for (const k of url.searchParams.keys()) if (!known.has(k)) throw err('unknown_parameter', `Unbekannter Parameter: ${k.slice(0, 40)}`, 400);
  const num = (name: string, def: number, max: number) => { const v = url.searchParams.get(name); if (v === null) return def; if (!/^[1-9]\d{0,6}$/.test(v) || Number(v) > max) throw err('validation_error', `${name}: ganze Zahl zwischen 1 und ${max}`, 400); return Number(v); };
  const page = num('page', 1, 1_000_000), pageSize = num(url.searchParams.has('pageSize') ? 'pageSize' : 'limit', 25, 100);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize, from: url.searchParams.get('from') ?? undefined, to: url.searchParams.get('to') ?? undefined, get: (k: string) => url.searchParams.get(k) ?? undefined };
}
export const listBody = (c: ApiContext, q: { page: number; pageSize: number }, total: number, data: unknown[]) => ({ success: true, environment: c.environment.toLowerCase(), data, pagination: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) } });
