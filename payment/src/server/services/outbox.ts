import type { Environment, Prisma, WebhookDelivery } from '@/generated/prisma/client';
import { decrypt, randomId, signWebhook } from '../crypto';
import { db, type Tx } from '../db';
import { AppError } from '../errors';
import { log, redactText } from '../log';
import { safePost } from '../net/safe-request';
import type { WEBHOOK_EVENTS } from '../permissions';
import { notify } from '../support';
import { HOUR, MIN } from '../time';
import { publicPayment, publicSubscription } from './serialize';

export type EventType = (typeof WEBHOOK_EVENTS)[number];
// Abstände bis zum nächsten Versuch: 8 Versuche über gut zwei Tage
export const RETRY_AFTER = [MIN, 5 * MIN, 30 * MIN, 2 * HOUR, 6 * HOUR, 12 * HOUR, 24 * HOUR];
export const MAX_ATTEMPTS = RETRY_AFTER.length + 1;

export function buildPayload(type: string, environment: Environment, data: Prisma.InputJsonObject) {
  // environment und livemode stehen immer dabei, damit ein Demo-Ereignis nie eine echte Bestellung freischaltet
  return { id: `evt_${randomId(24)}`, type, createdAt: new Date().toISOString(), environment: environment.toLowerCase(), livemode: environment === 'LIVE', data };
}
/** Legt Zustellungen in derselben Transaktion an wie die Änderung selbst. So geht kein Ereignis verloren und keines wird erfunden. */
export async function emit(tx: Tx, projectId: string, environment: Environment, type: EventType, data: Prisma.InputJsonObject) {
  const endpoints = await tx.webhookEndpoint.findMany({ where: { projectId, environment, active: true, deletedAt: null, events: { has: type } }, select: { id: true } });
  if (!endpoints.length) return;
  const payload = buildPayload(type, environment, data);
  await tx.webhookDelivery.createMany({ data: endpoints.map((e) => ({ endpointId: e.id, eventId: payload.id, eventType: type, payload, nextAttemptAt: new Date() })) });
}
export async function emitPayment(tx: Tx, id: string, type: EventType) {
  const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: { project: { select: { slug: true } } } });
  await emit(tx, p.projectId, p.environment, type, { payment: publicPayment(p) as Prisma.InputJsonObject });
}
export async function emitSubscription(tx: Tx, id: string, type: EventType) {
  const s = await tx.subscription.findUniqueOrThrow({ where: { id }, include: { project: { select: { slug: true } } } });
  await emit(tx, s.projectId, s.environment, type, { subscription: publicSubscription(s) as Prisma.InputJsonObject });
}

/** Ein Versuch. Der Auftrag muss vorher mit claim() reserviert worden sein. */
async function attempt(id: string): Promise<WebhookDelivery> {
  const d = await db.webhookDelivery.findUniqueOrThrow({ where: { id }, include: { endpoint: { include: { project: { select: { id: true, name: true } } } } } });
  const n = d.attempts + 1;
  let status = 0, ms: number | null = null, error: string | null = null;
  if (!d.endpoint.active || d.endpoint.deletedAt) error = 'Der Endpunkt ist abgeschaltet';
  else {
    const body = JSON.stringify(d.payload);
    try {
      const r = await safePost(d.endpoint.url, body, {
        'content-type': 'application/json', 'user-agent': 'AyvoPayment-Webhook/1.0', 'ayvo-event': d.eventType, 'ayvo-event-id': d.eventId, 'ayvo-environment': d.endpoint.environment.toLowerCase(), 'ayvo-delivery-attempt': String(n),
        'ayvo-signature': signWebhook(decrypt(d.endpoint.secretEnc, 'webhook'), body),
      });
      status = r.status; ms = r.ms;
      if (status < 200 || status > 299) error = status >= 300 && status < 400 ? `Antwort ${status}: Weiterleitungen werden nicht befolgt` : `Antwort ${status}`;
    } catch (e) { error = e instanceof AppError ? e.message : (e as { code?: string }).code === 'ECONNREFUSED' ? 'Verbindung abgelehnt' : redactText(String((e as Error).message ?? e)).slice(0, 200) || 'Verbindung fehlgeschlagen'; }
  }
  const wait = RETRY_AFTER[n - 1], off = !d.endpoint.active || !!d.endpoint.deletedAt;
  const failed = !!error && (off || wait === undefined);
  const done = await db.webhookDelivery.update({
    where: { id },
    data: error
      ? { status: failed ? 'FAILED' : 'RETRYING', attempts: n, responseStatus: status || null, responseMs: ms, error, nextAttemptAt: failed ? null : new Date(Date.now() + wait! * (0.9 + Math.random() * 0.2)) }
      : { status: 'DELIVERED', attempts: n, responseStatus: status, responseMs: ms, error: null, nextAttemptAt: null, deliveredAt: new Date() },
  });
  log[error ? 'warn' : 'info']('webhook', { delivery: id, event: d.eventType, attempt: n, status, ms, error });
  if (failed && !off) await notify(db, { permission: 'webhooks.read', projectId: d.endpoint.projectId, kind: 'error', title: 'Webhook nicht zustellbar', body: `${d.eventType} für ${d.endpoint.project.name}: ${error}. Nach ${n} Versuchen aufgegeben.`, href: '/webhooks' });
  return done;
}
/** Reserviert fällige Aufträge für zwei Minuten. Zwei Prozesse bekommen nie denselben. */
async function claim(limit: number, id?: string): Promise<string[]> {
  const lease = new Date(Date.now() + 2 * MIN), now = new Date();
  const rows = await db.$queryRaw<{ id: string }[]>`
    UPDATE "WebhookDelivery" SET "nextAttemptAt" = ${lease}
    WHERE "id" IN (SELECT "id" FROM "WebhookDelivery" WHERE "status" IN ('PENDING', 'RETRYING') AND "nextAttemptAt" <= ${now} AND (${id ?? null}::text IS NULL OR "id" = ${id ?? null}::text) ORDER BY "nextAttemptAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING "id"`;
  return rows.map((r) => r.id);
}
export async function deliverDue(): Promise<number> {
  let total = 0;
  for (let round = 0; round < 10; round++) {
    const ids = await claim(20);
    if (!ids.length) break;
    await Promise.all(ids.map((id) => attempt(id).catch((e) => log.error('Webhook-Zustellung abgebrochen', { id, error: e }))));
    total += ids.length;
  }
  return total;
}
/** Sofort zustellen (Test und erneuter Versuch von Hand) */
export async function deliverNow(id: string): Promise<WebhookDelivery> {
  const [got] = await claim(1, id);
  return got ? attempt(got) : db.webhookDelivery.findUniqueOrThrow({ where: { id } });
}
let kicking = false, again = false;
/** Nach einer Änderung anstoßen, ohne die Antwort aufzuhalten. Fällt der Prozess aus, übernimmt die Hintergrundaufgabe. */
export function kick() {
  if (process.env.DISABLE_JOBS === '1') return;
  if (kicking) { again = true; return; }
  kicking = true;
  setImmediate(async () => {
    try { do { again = false; await deliverDue(); } while (again); } catch (e) { log.error('Webhook-Zustellung', { error: e }); } finally { kicking = false; }
  });
}
