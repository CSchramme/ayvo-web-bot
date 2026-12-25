import pg from 'pg';
import { db } from './db';
import { env } from './env';
import { log, redactText } from './log';
import { expireDue, reconcileMollie, renewDemoSubscriptions, settleDemoLater } from './services/core';
import { deliverDue } from './services/outbox';
import { checkConnections } from './services/provider';
import { DAY, HOUR, MIN } from './time';

// Aufgaben im Hintergrund. Eine Sperre in der Datenbank sorgt dafür, dass bei mehreren Prozessen nur einer arbeitet.
const JOBS: { name: string; every: number; run: () => Promise<unknown> }[] = [
  { name: 'webhooks', every: 0, run: deliverDue },
  { name: 'demo-spaeter-bezahlt', every: 0, run: settleDemoLater },
  { name: 'ablauf', every: MIN, run: expireDue },
  { name: 'demo-abos', every: MIN, run: renewDemoSubscriptions },
  { name: 'mollie-abgleich', every: 2 * MIN, run: reconcileMollie },
  { name: 'mollie-verbindung', every: 5 * MIN, run: checkConnections },
  { name: 'aufraeumen', every: HOUR, run: cleanup },
];
/** Aufbewahrung: nur so lange wie nötig */
export async function cleanup() {
  const old = (days: number) => ({ lt: new Date(Date.now() - days * DAY) }), now = new Date();
  await db.idempotencyKey.deleteMany({ where: { createdAt: old(1) } });
  await db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { lastSeenAt: old(1) }] } });
  await db.passwordReset.deleteMany({ where: { expiresAt: old(1) } });
  await db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  await db.apiRequestLog.deleteMany({ where: { createdAt: old(90) } });
  await db.webhookDelivery.deleteMany({ where: { createdAt: old(90), status: { in: ['DELIVERED', 'FAILED'] } } });
  await db.systemEvent.deleteMany({ where: { createdAt: old(90) } });
  await db.notification.deleteMany({ where: { createdAt: old(180) } });
  await db.auditLog.updateMany({ where: { createdAt: old(180), ip: { not: null } }, data: { ip: null } });
}
const LOCK_ID = 7_261_020_001;
export async function runJobs(force = false): Promise<boolean> {
  const c = new pg.Client({ connectionString: env().DATABASE_URL, connectionTimeoutMillis: 8000 });
  c.on('error', () => { /* Verbindung verloren: die Sperre fällt damit von selbst */ });
  await c.connect();
  try {
    if (!(await c.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_ID])).rows[0].ok) return false;
    const states = new Map((await db.jobState.findMany()).map((s) => [s.name, s]));
    for (const j of JOBS) {
      const last = states.get(j.name)?.lastRunAt;
      if (!force && j.every && last && Date.now() - last.getTime() < j.every) continue;
      let lastError: string | null = null;
      try { await j.run(); } catch (e) { lastError = redactText(String((e as Error).message ?? e)).slice(0, 300); log.error(`Aufgabe ${j.name} fehlgeschlagen`, { error: e }); }
      const now = new Date(), data = { lastRunAt: now, lastError, ...(lastError ? {} : { lastOkAt: now }) };
      await db.jobState.upsert({ where: { name: j.name }, create: { name: j.name, ...data }, update: data });
    }
    return true;
  } finally { await c.end().catch(() => {}); }
}
const g = globalThis as unknown as { __ayvoJobs?: NodeJS.Timeout };
export function startJobs() {
  if (env().DISABLE_JOBS || g.__ayvoJobs) return;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await runJobs(); } catch (e) { log.error('Hintergrundaufgaben', { error: e }); } finally { busy = false; }
  };
  g.__ayvoJobs = setInterval(tick, 10_000);
  g.__ayvoJobs.unref();
  void tick();
}
