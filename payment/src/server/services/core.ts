// Zahlungskern: Anlegen, Zustandswechsel, Abgleich mit dem Anbieter, Rückerstattung, Abo-Zahlungen.
// Alle Wege (Dashboard, REST, Bezahlseite, Mollie-Webhook, Hintergrundaufgaben) enden hier.
import type { Customer, Environment, Payment, Prisma, Product, Project, ProviderAttempt, Refund, Subscription } from '@/generated/prisma/client';
import type { PaymentStatus } from '../contract';
import { randomId, randomToken, sha256 } from '../crypto';
import { db, isUnique, lock, lockPayment, type Tx } from '../db';
import { env } from '../env';
import { AppError, conflict } from '../errors';
import { log } from '../log';
import { assertCurrency, assertMinor, formatMoney } from '../money';
import { ProviderError, type ProviderPayment } from '../providers/types';
import { canMove, isOpen, isSettled, OPEN, settledStatus } from '../states';
import { notify, systemEvent } from '../support';
import { addInterval, DAY, HOUR, MIN } from '../time';
import { emitPayment, emitSubscription, kick, type EventType } from './outbox';
import { assertUsable, providerAppError, withProvider } from './provider';

const prefix = (e: Environment) => `ayvo_${e.toLowerCase()}`;
export const newId = (e: Environment, kind: '' | 're' | 'cus' | 'sub' = '') => `${prefix(e)}_${kind ? `${kind}_` : ''}${randomId(20)}`;
const EVENT: Partial<Record<PaymentStatus, EventType>> = { PENDING: 'payment.pending', PAID: 'payment.paid', FAILED: 'payment.failed', CANCELED: 'payment.canceled', EXPIRED: 'payment.expired' };

/** Mollie ruft nur öffentliche https-Adressen auf. Lokal fragt der Abgleich selbst nach. */
export function mollieWebhookUrl(e: Environment): string | undefined {
  const base = env().HOOKS_URL;
  return base.startsWith('https:') && !/^https:\/\/(localhost|127\.|\[)/.test(base) ? `${base}/hooks/mollie/${e.toLowerCase()}` : undefined;
}

// ---------------------------------------------------------------- Kunden
export async function upsertCustomer(tx: Tx, i: { projectId: string; environment: Environment; email: string; name?: string | null; isDemoData?: boolean }): Promise<Customer> {
  await lock(tx, `customer:${i.projectId}:${i.environment}:${i.email}`);
  const where = { projectId_environment_email: { projectId: i.projectId, environment: i.environment, email: i.email } };
  const found = await tx.customer.findUnique({ where });
  if (found) return found.name || !i.name ? found : tx.customer.update({ where, data: { name: i.name } });
  return tx.customer.create({ data: { id: newId(i.environment, 'cus'), projectId: i.projectId, environment: i.environment, email: i.email, name: i.name ?? null, isDemoData: i.isDemoData ?? false } });
}
/** Kundennummer beim Anbieter, wird beim ersten Bedarf angelegt */
export async function providerCustomer(c: Customer): Promise<string> {
  if (c.providerCustomerId) return c.providerCustomerId;
  const r = await withProvider(c.environment, (p) => p.createCustomer({ name: c.name, email: c.email, internalId: c.id, idempotencyKey: `cus-${c.id}` }), { retired: false });
  await db.customer.updateMany({ where: { id: c.id, providerCustomerId: null }, data: { providerCustomerId: r.id } });
  return (await db.customer.findUniqueOrThrow({ where: { id: c.id } })).providerCustomerId!;
}

// ---------------------------------------------------------------- Anlegen
export type NewPayment = {
  project: Project; environment: Environment; product?: Product | null; amountMinor?: number; currency?: string; description?: string | null; orderId?: string | null;
  customer?: { email: string; name?: string | null } | null; customerId?: string | null; metadata?: Prisma.InputJsonObject | null; returnUrl?: string | null; cancelUrl?: string | null;
  subscriptionId?: string; ttlMs?: number; /** gleicher Wert = dieselbe Zahlung (Wiederaufnahme nach einem Absturz) */ seed?: string;
};
export async function createPayment(i: NewPayment): Promise<Payment> {
  if (!i.project.active || i.project.deletedAt) throw conflict('project_inactive', 'Das Projekt ist deaktiviert.');
  if (i.product && (!i.product.active || i.product.deletedAt || i.product.projectId !== i.project.id)) throw new AppError('product_unavailable', 'Das Produkt gibt es nicht oder es ist deaktiviert.', 404);
  // Mit Produkt gilt nur der Preis aus der Datenbank
  const amountMinor = assertMinor(i.product ? i.product.amountMinor : (i.amountMinor ?? NaN));
  const currency = assertCurrency(i.product ? i.product.currency : (i.currency ?? 'EUR'));
  const environment = i.environment;
  await assertUsable(environment);
  const id = i.seed ? `${prefix(environment)}_${sha256(i.seed).slice(0, 24)}` : newId(environment);
  if (i.seed) { const done = await db.payment.findUnique({ where: { id } }); if (done) return done; }
  // Ist der Anbieter nicht erreichbar, wird schon hier abgelehnt statt den Kunden auf eine tote Bezahlseite zu schicken.
  const methods = await sessionMethods({ environment, amountMinor, currency, first: !!i.subscriptionId, allowed: i.project.allowedMethods, fresh: true }).catch((e) => { throw providerAppError(e); });
  if (!methods.length) throw new AppError('no_payment_method', 'Für diesen Betrag ist keine Zahlungsart verfügbar. Prüfe die Zahlungsarten im Projekt und bei Mollie.', 422);
  const demo = environment === 'DEMO' ? await withProvider('DEMO', (p) => p.createPayment({ internalId: id, amountMinor, currency, description: '', redirectUrl: '', idempotencyKey: id })) : null;
  try {
    const p = await db.$transaction(async (tx) => {
      const customer = i.customerId ? await tx.customer.findFirst({ where: { id: i.customerId, projectId: i.project.id, environment, deletedAt: null } }) : i.customer ? await upsertCustomer(tx, { projectId: i.project.id, environment, ...i.customer }) : null;
      if (i.customerId && !customer) throw new AppError('customer_not_found', 'Den Kunden gibt es in diesem Projekt und dieser Umgebung nicht.', 404);
      const row = await tx.payment.create({
        data: {
          id, projectId: i.project.id, environment, provider: environment === 'DEMO' ? 'DEMO' : 'MOLLIE', providerPaymentId: demo?.id ?? null, customerId: customer?.id ?? null, productId: i.product?.id ?? null, subscriptionId: i.subscriptionId ?? null,
          orderId: i.orderId ?? null, description: i.description || i.product?.name || `Zahlung an ${i.project.name}`, amountMinor, currency, returnUrl: i.returnUrl ?? i.project.successUrl, cancelUrl: i.cancelUrl ?? i.project.cancelUrl,
          checkoutToken: randomToken(24), ...(i.metadata ? { metadata: i.metadata } : {}), expiresAt: new Date(Date.now() + (i.ttlMs ?? DAY)),
          events: { create: { type: 'payment.created', status: 'CREATED', message: 'Zahlung angelegt' } }, ...(demo ? { attempts: { create: { provider: 'DEMO', environment, providerPaymentId: demo.id } } } : {}),
        },
      });
      await emitPayment(tx, id, 'payment.created');
      return row;
    });
    kick();
    return p;
  } catch (e) {
    if (i.seed && isUnique(e)) return db.payment.findUniqueOrThrow({ where: { id } });
    throw e;
  }
}

// Zahlungsarten kurz merken, damit nicht jeder Aufruf der Bezahlseite bei Mollie nachfragt
const methodCache = new Map<string, { at: number; list: { id: string; label: string }[] }>();
export function clearMethodCache() { methodCache.clear(); }
export async function sessionMethods(i: { environment: Environment; amountMinor: number; currency: string; first: boolean; allowed: string[]; fresh?: boolean }) {
  const key = `${i.environment}:${i.currency}:${i.amountMinor}:${i.first}`;
  let hit = methodCache.get(key);
  if (!hit || i.fresh || Date.now() - hit.at > 5 * MIN) {
    if (methodCache.size > 500) methodCache.clear();
    hit = { at: Date.now(), list: await withProvider(i.environment, (p) => p.getPaymentMethods({ amountMinor: i.amountMinor, currency: i.currency, sequence: i.first ? 'first' : 'oneoff' }), { retired: false }) };
    methodCache.set(key, hit);
  }
  return i.allowed.length ? hit.list.filter((m) => i.allowed.includes(m.id)) : hit.list;
}

// ---------------------------------------------------------------- Zustandswechsel
export type Change = { method?: string | null; failureReason?: string | null; message?: string; paidAt?: Date | null; providerPaymentId?: string; demoSettleAt?: Date | null };
/** Einziger Weg, den Zustand einer Zahlung zu ändern. Sperrt die Zeile, prüft den Übergang, schreibt Verlauf und Webhook. false = nichts zu tun. */
export async function move(tx: Tx, id: string, to: PaymentStatus, c: Change = {}): Promise<boolean> {
  await lockPayment(tx, id);
  const p = await tx.payment.findUniqueOrThrow({ where: { id } });
  if (p.status === to || !canMove(p.status, to)) return false;
  const late = !isOpen(p.status);
  await tx.payment.update({
    where: { id },
    data: {
      status: to, demoSettleAt: c.demoSettleAt ?? null, ...(c.method ? { method: c.method } : {}), ...(c.providerPaymentId ? { providerPaymentId: c.providerPaymentId } : {}),
      failureReason: to === 'FAILED' ? (c.failureReason ?? 'Die Zahlung ist fehlgeschlagen') : null, ...(to === 'PAID' ? { paidAt: c.paidAt ?? new Date() } : {}),
    },
  });
  const type = EVENT[to];
  await tx.paymentEvent.create({ data: { paymentId: id, type: type ?? `payment.${to.toLowerCase()}`, status: to, message: c.message ?? (to === 'FAILED' ? c.failureReason : late ? 'Zahlung ist nachträglich eingegangen' : null) ?? null } });
  if (type) await emitPayment(tx, id, type);
  if (late) await notify(tx, { permission: 'payments.read', projectId: p.projectId, kind: 'warning', title: 'Zahlung nachträglich eingegangen', body: `${p.description}, ${formatMoney(p.amountMinor, p.currency)}. Sie galt vorher als beendet.`, href: `/payments/${id}` });
  if (p.subscriptionId) await subscriptionPaymentMoved(tx, { ...p, status: to }, to);
  return true;
}
/** Wechsel mit eigener Transaktion, danach Zustellung und Folgearbeiten beim Anbieter */
export async function transition(id: string, to: PaymentStatus, c: Change = {}): Promise<boolean> {
  const moved = await db.$transaction((tx) => move(tx, id, to, c));
  if (moved) { kick(); if (to === 'PAID') await afterPaid(id); }
  return moved;
}
async function afterPaid(id: string) {
  const p = await db.payment.findUniqueOrThrow({ where: { id } });
  if (p.subscriptionId) await activateSubscription(p.subscriptionId).catch((e) => log.error('Abo-Aktivierung verschoben', { subscription: p.subscriptionId, error: e }));
}

// ---------------------------------------------------------------- Abgleich mit Mollie
/** Fragt den echten Stand einer Anbieter-Zahlung ab und übernimmt ihn. Beliebig oft aufrufbar. */
export async function syncAttempt(a: ProviderAttempt): Promise<void> {
  if (a.provider === 'DEMO') return;
  const pp = await withProvider(a.environment, (p) => p.getPayment(a.providerPaymentId));
  const p = await db.payment.findUniqueOrThrow({ where: { id: a.paymentId } });
  await adopt(p, a, pp);
}
async function adopt(p: Payment, a: ProviderAttempt, pp: ProviderPayment) {
  if (pp.environment !== a.environment || pp.id !== a.providerPaymentId || (pp.internalId && pp.internalId !== p.id)) { await systemEvent('error', `Antwort von Mollie passt nicht zur Zahlung ${p.id} und wurde verworfen`); return; }
  if (pp.amount.amountMinor !== p.amountMinor || pp.amount.currency !== p.currency) {
    if (a.status !== pp.status && pp.status === 'PAID') await systemEvent('error', `Betrag bei Mollie weicht von Zahlung ${p.id} ab, bitte prüfen`);
    await db.providerAttempt.update({ where: { id: a.id }, data: { lastCheckedAt: new Date(), status: pp.status } });
    return;
  }
  const moved = await db.$transaction(async (tx) => {
    await lockPayment(tx, p.id);
    const now = await tx.providerAttempt.findUniqueOrThrow({ where: { id: a.id } });
    await tx.providerAttempt.update({ where: { id: a.id }, data: { status: now.status === 'PAID' ? 'PAID' : pp.status, lastCheckedAt: new Date(), checkoutUrl: isOpen(pp.status) ? (pp.checkoutUrl ?? now.checkoutUrl) : null } });
    const cur = await tx.payment.findUniqueOrThrow({ where: { id: p.id } });
    if (pp.chargedBackMinor > 0 && !(await tx.paymentEvent.findFirst({ where: { paymentId: p.id, type: 'payment.charged_back' } }))) {
      await tx.paymentEvent.create({ data: { paymentId: p.id, type: 'payment.charged_back', status: cur.status, message: `Rückbuchung über ${formatMoney(pp.chargedBackMinor, p.currency)}` } });
      await notify(tx, { permission: 'payments.read', projectId: p.projectId, kind: 'error', title: 'Rückbuchung', body: `${p.description}: Die Bank des Kunden hat ${formatMoney(pp.chargedBackMinor, p.currency)} zurückgeholt.`, href: `/payments/${p.id}` });
    }
    if (pp.status === 'PAID') {
      if (isSettled(cur.status)) {
        // Zweite bezahlte Anbieter-Zahlung zur selben internen Zahlung: nichts überschreiben, aber laut melden
        if (cur.providerPaymentId !== a.providerPaymentId && now.status !== 'PAID') {
          await tx.paymentEvent.create({ data: { paymentId: p.id, type: 'payment.duplicate', status: cur.status, message: `Doppelt bezahlt: ${a.providerPaymentId}. Bitte den zweiten Betrag bei Mollie zurückerstatten.` } });
          await notify(tx, { permission: 'refunds.create', projectId: p.projectId, kind: 'error', title: 'Zahlung doppelt eingegangen', body: `${p.description}: Der Kunde hat zweimal bezahlt (${a.providerPaymentId}). Bitte bei Mollie zurückerstatten.`, href: `/payments/${p.id}` });
        }
        return false;
      }
      return move(tx, p.id, 'PAID', { method: pp.method, paidAt: pp.paidAt, providerPaymentId: a.providerPaymentId });
    }
    if (!isOpen(cur.status)) return false;
    if (isOpen(pp.status)) return pp.status === 'CREATED' ? false : move(tx, p.id, pp.status, { method: pp.method, providerPaymentId: a.providerPaymentId });
    // Gescheitert, abgebrochen oder abgelaufen beendet die interne Zahlung nur, wenn kein anderer Versuch mehr offen ist
    if (await tx.providerAttempt.count({ where: { paymentId: p.id, id: { not: a.id }, status: { in: OPEN } } })) return false;
    return move(tx, p.id, pp.status, { method: pp.method, failureReason: pp.failureReason, providerPaymentId: a.providerPaymentId });
  });
  if (moved) kick();
  const after = await db.payment.findUniqueOrThrow({ where: { id: p.id } });
  if (moved && after.status === 'PAID') { await afterPaid(p.id); await cancelOtherAttempts(p.id, a.id); }
  if (isSettled(after.status) && after.providerPaymentId === a.providerPaymentId && (pp.refundedMinor !== after.refundedMinor || (await db.refund.count({ where: { paymentId: p.id, status: 'PENDING' } })))) await syncRefunds(after);
}
/** Nach der Bezahlung andere offene Versuche schließen, damit niemand zweimal zahlt. Misslingt das, fällt es beim Abgleich auf. */
async function cancelOtherAttempts(paymentId: string, exceptId?: string) {
  const open = await db.providerAttempt.findMany({ where: { paymentId, provider: 'MOLLIE', status: { in: OPEN }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  for (const a of open) {
    try {
      const pp = await withProvider(a.environment, async (p) => { const s = await p.getPayment(a.providerPaymentId); return s.cancelable ? p.cancelPayment(a.providerPaymentId) : s; });
      if (pp.status === 'PAID') await syncAttempt(a);
      else await db.providerAttempt.update({ where: { id: a.id }, data: { status: pp.status, lastCheckedAt: new Date() } });
    } catch (e) { log.warn('Versuch ließ sich nicht schließen', { attempt: a.id, error: e }); }
  }
}
/** Alle Versuche einer Zahlung abgleichen, auch beendete Zahlungen: spätes Geld zählt. */
export async function syncPayment(id: string): Promise<void> {
  const p = await db.payment.findUniqueOrThrow({ where: { id }, include: { attempts: { orderBy: { createdAt: 'desc' } } } });
  if (p.provider === 'DEMO') return;
  for (const a of p.attempts) if (isOpen(a.status) || a.providerPaymentId === p.providerPaymentId || a.status === 'EXPIRED') await syncAttempt(a);
}

/** Mollie-Webhook: geglaubt wird nur die Nummer, alles andere wird abgefragt. */
export async function handleMollieWebhook(providerPaymentId: string, hint?: Environment): Promise<'ok' | 'unknown'> {
  const known = await db.providerAttempt.findMany({ where: { provider: 'MOLLIE', providerPaymentId } });
  if (known.length) { for (const a of known) await syncAttempt(a); return 'ok'; }
  // Unbekannt: Abbuchung eines Abos oder eine Zahlung, deren Anlage wir wegen einer Zeitüberschreitung nicht gesehen haben
  for (const e of hint && hint !== 'DEMO' ? [hint] : (['TEST', 'LIVE'] as const)) {
    let pp: ProviderPayment;
    try { pp = await withProvider(e, (p) => p.getPayment(providerPaymentId)); } catch (x) {
      if (x instanceof ProviderError && (x.kind === 'not_found' || x.kind === 'rejected')) continue;
      if (x instanceof ProviderError && x.kind === 'auth' && !hint) continue;
      throw x;
    }
    if (pp.environment !== e) continue;
    if (pp.subscriptionId) { if (await adoptRenewal(e, pp)) return 'ok'; continue; }
    if (pp.internalId) {
      const p = await db.payment.findFirst({ where: { id: pp.internalId, provider: 'MOLLIE', environment: e } });
      if (p) { await adopt(p, await trackAttempt(p, pp), pp); return 'ok'; }
    }
  }
  return 'unknown';
}
async function trackAttempt(p: Payment, pp: ProviderPayment, method?: string | null): Promise<ProviderAttempt> {
  return db.providerAttempt.upsert({
    where: { provider_environment_providerPaymentId: { provider: 'MOLLIE', environment: p.environment, providerPaymentId: pp.id } },
    create: { paymentId: p.id, provider: 'MOLLIE', environment: p.environment, providerPaymentId: pp.id, method: method ?? null, checkoutUrl: pp.checkoutUrl, lastCheckedAt: new Date() }, update: {},
  });
}
async function adoptRenewal(e: Environment, pp: ProviderPayment): Promise<boolean> {
  const s = await db.subscription.findFirst({ where: { provider: 'MOLLIE', environment: e, providerSubscriptionId: pp.subscriptionId }, include: { project: true } });
  if (!s) return false;
  const id = `${prefix(e)}_${sha256(`renewal:${e}:${pp.id}`).slice(0, 24)}`;
  const data = { id, projectId: s.projectId, environment: e, provider: 'MOLLIE' as const, providerPaymentId: pp.id, customerId: s.customerId, productId: s.productId, subscriptionId: s.id, description: s.description, amountMinor: pp.amount.amountMinor, currency: pp.amount.currency, method: pp.method, checkoutToken: randomToken(24), isDemoData: false };
  try {
    await db.$transaction(async (tx) => {
      await tx.payment.create({ data: { ...data, events: { create: { type: 'payment.created', status: 'CREATED', message: 'Abbuchung des Abos' } }, attempts: { create: { provider: 'MOLLIE', environment: e, providerPaymentId: pp.id } } } });
      await emitPayment(tx, id, 'payment.created');
    });
  } catch (x) { if (!isUnique(x)) throw x; }
  const p = await db.payment.findUniqueOrThrow({ where: { id }, include: { attempts: true } });
  await adopt(p, p.attempts[0]!, pp);
  await syncSubscription(s.id).catch((x) => log.warn('Abo-Abgleich', { subscription: s.id, error: x }));
  return true;
}

// ---------------------------------------------------------------- Bezahlseite (Mollie)
export async function startMollie(p: Payment & { project: Project; attempts: ProviderAttempt[] }, method?: string): Promise<string> {
  // Offene Anbieter-Zahlung wiederverwenden. Vorher nachfragen, sie könnte längst bezahlt sein.
  for (const a of p.attempts.filter((x) => isOpen(x.status) && (!method || x.method === method))) {
    await syncAttempt(a);
    const [now, pay] = await Promise.all([db.providerAttempt.findUniqueOrThrow({ where: { id: a.id } }), db.payment.findUniqueOrThrow({ where: { id: p.id } })]);
    if (!isOpen(pay.status)) throw conflict('payment_closed', 'Diese Zahlung ist bereits abgeschlossen.');
    if (isOpen(now.status) && now.checkoutUrl) return now.checkoutUrl;
  }
  await assertUsable(p.environment);
  const sub = p.subscriptionId ? await db.subscription.findUniqueOrThrow({ where: { id: p.subscriptionId }, include: { customer: true } }) : null;
  const page = `${env().APP_URL}/checkout/${p.checkoutToken}`;
  const pp = await withProvider(p.environment, async (m) => m.createPayment({
    internalId: p.id, amountMinor: p.amountMinor, currency: p.currency, description: p.description, redirectUrl: `${page}?zurueck=1`, cancelUrl: `${page}?zurueck=1`, webhookUrl: mollieWebhookUrl(p.environment), method, allowedMethods: p.project.allowedMethods,
    ...(sub ? { sequence: 'first' as const, customerId: await providerCustomer(sub.customer) } : {}),
    // Zwei gleichzeitige Aufrufe haben dieselbe Anzahl Versuche und bekommen von Mollie dieselbe Zahlung
    idempotencyKey: `pay-${p.id}-${p.attempts.length}-${method ?? 'auswahl'}`,
  }), { retired: false });
  if (pp.amount.amountMinor !== p.amountMinor || pp.amount.currency !== p.currency || pp.environment !== p.environment) throw new AppError('provider_mismatch', 'Die Antwort des Zahlungsanbieters passt nicht zur Zahlung.', 502);
  await trackAttempt(p, pp, method);
  await db.payment.updateMany({ where: { id: p.id, status: { in: OPEN } }, data: { providerPaymentId: pp.id, providerCheckoutUrl: pp.checkoutUrl } });
  if (!pp.checkoutUrl) throw new AppError('provider_unavailable', 'Der Zahlungsanbieter hat keine Bezahlseite geliefert.', 502);
  return pp.checkoutUrl;
}

export async function cancelPayment(id: string): Promise<void> {
  const p = await db.payment.findUniqueOrThrow({ where: { id }, include: { attempts: true } });
  if (!isOpen(p.status)) throw conflict('not_cancelable', 'Diese Zahlung ist bereits abgeschlossen und lässt sich nicht mehr abbrechen.');
  if (p.provider === 'MOLLIE') {
    for (const a of p.attempts.filter((x) => isOpen(x.status))) {
      const pp = await withProvider(a.environment, async (m) => { const s = await m.getPayment(a.providerPaymentId); return isOpen(s.status) && s.cancelable ? m.cancelPayment(a.providerPaymentId) : s; });
      if (isOpen(pp.status)) throw conflict('not_cancelable', 'Der Kunde ist gerade beim Bezahlen, Mollie lässt den Abbruch nicht mehr zu. Die Zahlung läuft von selbst ab, wenn sie nicht abgeschlossen wird.');
      await adopt(p, a, pp);
    }
  }
  if (!(await transition(id, 'CANCELED', { message: 'Abgebrochen' }))) {
    const now = await db.payment.findUniqueOrThrow({ where: { id } });
    if (now.status !== 'CANCELED') throw conflict('not_cancelable', 'Diese Zahlung wurde inzwischen abgeschlossen.');
  }
}

// ---------------------------------------------------------------- Rückerstattung
/**
 * Betrag wird zuerst unter Sperre reserviert, dann geht die Anfrage an den Anbieter. So kann parallel nie mehr als bezahlt zurückgehen.
 * Abgelehnt: Reservierung zurück. Offen (Zeitüberschreitung): bleibt PENDING und wird mit demselben Schlüssel abgeglichen.
 */
export async function refund(i: { paymentId: string; amountMinor?: number; reason?: string | null; idempotencyKey: string; createdById: string }): Promise<Refund> {
  const key = i.idempotencyKey.trim();
  if (!key || key.length > 200) throw new AppError('validation_error', 'Der Idempotenz-Schlüssel fehlt oder ist zu lang.');
  const same = (r: Refund) => { if (i.amountMinor !== undefined && r.amountMinor !== i.amountMinor) throw conflict('idempotency_conflict', 'Dieser Idempotenz-Schlüssel wurde schon für einen anderen Betrag benutzt.'); return r; };
  const res = await db.$transaction(async (tx) => {
    await lockPayment(tx, i.paymentId);
    const old = await tx.refund.findUnique({ where: { paymentId_idempotencyKey: { paymentId: i.paymentId, idempotencyKey: key } } });
    if (old && old.status !== 'FAILED') return { row: same(old), fresh: false };
    // Sicher gescheitert, es ist kein Geld geflossen: derselbe Schlüssel darf es noch einmal versuchen
    if (old) await tx.refund.update({ where: { id: old.id }, data: { idempotencyKey: `${key}#${old.id}` } });
    const p = await tx.payment.findUniqueOrThrow({ where: { id: i.paymentId } });
    if (p.status !== 'PAID' && p.status !== 'PARTIALLY_REFUNDED') throw conflict('not_refundable', p.status === 'REFUNDED' ? 'Diese Zahlung ist bereits vollständig erstattet.' : 'Nur bezahlte Zahlungen lassen sich erstatten.');
    const left = p.amountMinor - p.refundedMinor, amount = i.amountMinor ?? left;
    if (!Number.isSafeInteger(amount) || amount < 1) throw new AppError('invalid_amount', 'Der Betrag ist ungültig.', 400, { amount: 'Ungültig' });
    if (amount > left) throw new AppError('refund_too_high', left > 0 ? `Es lassen sich höchstens noch ${formatMoney(left, p.currency)} erstatten.` : 'Es ist nichts mehr zu erstatten.', 409, { amount: 'Zu hoch' });
    const row = await tx.refund.create({ data: { id: newId(p.environment, 're'), paymentId: p.id, environment: p.environment, provider: p.provider, amountMinor: amount, currency: p.currency, reason: i.reason ?? null, idempotencyKey: key, createdById: i.createdById } });
    await tx.payment.update({ where: { id: p.id }, data: { refundedMinor: { increment: amount } } });
    return { row, fresh: true };
  });
  if (!res.fresh) return res.row;
  try { await sendRefund(res.row); } catch (e) { throw providerAppError(e); }
  return db.refund.findUniqueOrThrow({ where: { id: res.row.id } });
}
async function sendRefund(r: Refund) {
  const p = await db.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
  try {
    const x = await withProvider(r.environment, (m) => m.refundPayment({ paymentId: p.providerPaymentId!, internalId: r.id, amountMinor: r.amountMinor, currency: r.currency, description: r.reason ?? undefined, idempotencyKey: `refund-${r.id}` }));
    await settleRefund(r.id, x.status, x.id);
  } catch (e) {
    if (e instanceof ProviderError && e.uncertain) { await systemEvent('warn', `Rückerstattung ${r.id}: Ergebnis bei Mollie noch offen, wird abgeglichen`); return; }
    await settleRefund(r.id, 'FAILED', null, e instanceof ProviderError ? e.message : 'Interner Fehler');
    throw e;
  }
}
/** Ergebnis einer Rückerstattung verbuchen, beliebig oft aufrufbar */
export async function settleRefund(id: string, status: 'PENDING' | 'SUCCEEDED' | 'FAILED', providerRefundId: string | null, why?: string) {
  const { paymentId } = await db.refund.findUniqueOrThrow({ where: { id } });
  await db.$transaction(async (tx) => {
    await lockPayment(tx, paymentId);
    const r = await tx.refund.findUniqueOrThrow({ where: { id } }), p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (r.status === 'FAILED') { if (providerRefundId && !r.providerRefundId) await tx.refund.update({ where: { id }, data: { providerRefundId } }); return; }
    const accepted = !!(r.providerRefundId ?? providerRefundId);
    const first = accepted && !r.providerRefundId;
    if (status === r.status && !first) return;
    await tx.refund.update({ where: { id }, data: { status, ...(providerRefundId ? { providerRefundId } : {}) } });
    const refunded = status === 'FAILED' ? p.refundedMinor - r.amountMinor : p.refundedMinor;
    // Reservierte, aber noch nicht angenommene Beträge zählen nicht zum sichtbaren Zustand
    const open = await tx.refund.aggregate({ where: { paymentId, status: 'PENDING', providerRefundId: null }, _sum: { amountMinor: true } });
    const next = settledStatus(p.amountMinor, refunded - (open._sum.amountMinor ?? 0));
    await tx.payment.update({ where: { id: paymentId }, data: { refundedMinor: refunded, status: next } });
    if (status === 'FAILED') {
      await tx.paymentEvent.create({ data: { paymentId, type: 'payment.refund_failed', status: next, message: `Rückerstattung über ${formatMoney(r.amountMinor, r.currency)} fehlgeschlagen${why ? `: ${why}` : ''}` } });
      await notify(tx, { permission: 'refunds.read', projectId: p.projectId, kind: 'error', title: 'Rückerstattung fehlgeschlagen', body: `${p.description}: ${formatMoney(r.amountMinor, r.currency)}${why ? `. ${why}` : ''}`, href: `/payments/${paymentId}` });
    } else if (first) {
      await tx.paymentEvent.create({ data: { paymentId, type: 'payment.refunded', status: next, message: `${formatMoney(r.amountMinor, r.currency)} erstattet${r.reason ? `: ${r.reason}` : ''}` } });
      await emitPayment(tx, paymentId, 'payment.refunded');
    }
  });
  kick();
}
/** Rückerstattungen mit Mollie abgleichen: offene klären, im Mollie-Dashboard angelegte übernehmen. */
export async function syncRefunds(p: Payment) {
  if (p.provider === 'DEMO' || !p.providerPaymentId) return;
  const remote = await withProvider(p.environment, (m) => m.listRefunds(p.providerPaymentId!));
  for (const x of remote) {
    const mine = await db.refund.findFirst({ where: { paymentId: p.id, OR: [{ providerRefundId: x.id }, ...(x.internalId ? [{ id: x.internalId }] : [])] } });
    if (mine) { await settleRefund(mine.id, x.status, x.id); continue; }
    if (x.status === 'FAILED' || x.amountMinor < 1) continue;
    const id = `${prefix(p.environment)}_re_${sha256(`ext:${p.environment}:${x.id}`).slice(0, 20)}`;
    try {
      await db.$transaction(async (tx) => {
        await lockPayment(tx, p.id);
        const cur = await tx.payment.findUniqueOrThrow({ where: { id: p.id } });
        if (cur.refundedMinor + x.amountMinor > cur.amountMinor) throw new AppError('refund_mismatch', 'Summe der Rückerstattungen bei Mollie ist höher als erwartet.');
        await tx.refund.create({ data: { id, paymentId: p.id, environment: p.environment, provider: 'MOLLIE', amountMinor: x.amountMinor, currency: p.currency, reason: 'Direkt bei Mollie erstattet', idempotencyKey: `mollie:${x.id}`, createdById: null } });
        await tx.payment.update({ where: { id: p.id }, data: { refundedMinor: { increment: x.amountMinor } } });
      });
      await settleRefund(id, x.status, x.id);
    } catch (e) { if (e instanceof AppError) await systemEvent('error', `Zahlung ${p.id}: ${e.message}`); else if (!isUnique(e)) throw e; }
  }
  for (const r of await db.refund.findMany({ where: { paymentId: p.id, status: 'PENDING', providerRefundId: null, createdAt: { lt: new Date(Date.now() - MIN) } } })) {
    // Nicht angekommen: Mollie merkt sich Idempotenz-Schlüssel eine Stunde, so lange ist ein zweiter Versuch gefahrlos
    if (Date.now() - r.createdAt.getTime() < 50 * MIN) await sendRefund(r).catch((e) => log.warn('Rückerstattung erneut fehlgeschlagen', { refund: r.id, error: e }));
    else await settleRefund(r.id, 'FAILED', null, 'Bei Mollie nicht angekommen');
  }
}

// ---------------------------------------------------------------- Abos
async function subscriptionPaymentMoved(tx: Tx, p: Payment, to: PaymentStatus) {
  const s = await tx.subscription.findUniqueOrThrow({ where: { id: p.subscriptionId! } });
  if (s.status === 'CANCELED' || s.status === 'COMPLETED') return;
  if (s.status === 'PENDING') {
    // Erste Zahlung. Demo-Abos laufen sofort, Mollie-Abos erst nach dem Anlegen bei Mollie (activateSubscription).
    if (to === 'PAID' && s.provider === 'DEMO') { await tx.subscription.update({ where: { id: s.id }, data: { status: 'ACTIVE', nextPaymentAt: addInterval(new Date(), s.interval), providerSubscriptionId: s.providerSubscriptionId ?? `demo_sub_${randomId(16)}` } }); await emitSubscription(tx, s.id, 'subscription.updated'); }
    else if (to === 'FAILED' || to === 'CANCELED' || to === 'EXPIRED') {
      if (await tx.payment.count({ where: { subscriptionId: s.id, id: { not: p.id }, status: { in: [...OPEN, 'PAID'] } } })) return;
      await tx.subscription.update({ where: { id: s.id }, data: { status: 'CANCELED', canceledAt: new Date(), ...(to === 'FAILED' ? { failedPayments: 1 } : {}) } });
      await emitSubscription(tx, s.id, 'subscription.canceled');
    }
    return;
  }
  if (to === 'PAID' && (s.status !== 'ACTIVE' || s.failedPayments)) { await tx.subscription.update({ where: { id: s.id }, data: { status: 'ACTIVE', failedPayments: 0 } }); await emitSubscription(tx, s.id, 'subscription.updated'); }
  if (to === 'FAILED') {
    await tx.subscription.update({ where: { id: s.id }, data: { status: 'PAST_DUE', failedPayments: { increment: 1 } } });
    await emitSubscription(tx, s.id, 'subscription.updated');
    await notify(tx, { permission: 'subscriptions.read', projectId: s.projectId, kind: 'warning', title: 'Abbuchung fehlgeschlagen', body: `${s.description}, ${formatMoney(s.amountMinor, s.currency)}`, href: `/subscriptions/${s.id}` });
  }
}
/** Nach der bezahlten ersten Zahlung das Abo bei Mollie anlegen. Die erste Abbuchung kommt einen Abstand später. */
export async function activateSubscription(id: string) {
  const s = await db.subscription.findUniqueOrThrow({ where: { id }, include: { customer: true } });
  if (s.provider === 'DEMO' || s.status !== 'PENDING' || s.providerSubscriptionId) return;
  const first = await db.payment.findFirst({ where: { subscriptionId: id, status: { in: ['PAID', 'PARTIALLY_REFUNDED'] } }, orderBy: { paidAt: 'asc' } });
  if (!first) return;
  const customerId = await providerCustomer(s.customer);
  const r = await withProvider(s.environment, async (m) => {
    if (!(await m.hasMandate(customerId))) throw new ProviderError('Der Kunde hat noch kein gültiges Mandat.', 'rejected');
    return m.createSubscription({ customerId, amountMinor: s.amountMinor, currency: s.currency, interval: s.interval, description: s.description, startDate: addInterval(first.paidAt ?? new Date(), s.interval), webhookUrl: mollieWebhookUrl(s.environment), internalId: s.id, idempotencyKey: `sub-${s.id}` });
  });
  const kept = await db.$transaction(async (tx) => {
    const n = await tx.subscription.updateMany({ where: { id, status: 'PENDING', providerSubscriptionId: null }, data: { status: 'ACTIVE', providerSubscriptionId: r.id, nextPaymentAt: r.nextPaymentAt ?? addInterval(first.paidAt ?? new Date(), s.interval) } });
    if (n.count) { await emitSubscription(tx, id, 'subscription.updated'); return true; }
    return false;
  });
  // Zwischendurch gekündigt: das gerade angelegte Abo gleich wieder beenden
  if (!kept) { const now = await db.subscription.findUniqueOrThrow({ where: { id } }); if (now.status === 'CANCELED') await withProvider(s.environment, (m) => m.cancelSubscription(customerId, r.id)); }
  kick();
}
export async function syncSubscription(id: string) {
  const s = await db.subscription.findUniqueOrThrow({ where: { id }, include: { customer: true } });
  if (s.provider === 'DEMO' || !s.providerSubscriptionId || !s.customer.providerCustomerId || s.status === 'CANCELED' || s.status === 'COMPLETED') return;
  const r = await withProvider(s.environment, (m) => m.getSubscription(s.customer.providerCustomerId!, s.providerSubscriptionId!));
  await db.$transaction(async (tx) => {
    const ended = r.status === 'CANCELED' || r.status === 'COMPLETED';
    await tx.subscription.update({ where: { id }, data: { nextPaymentAt: ended ? null : r.nextPaymentAt, ...(ended ? { status: r.status, canceledAt: r.status === 'CANCELED' ? new Date() : null } : r.status === 'PAST_DUE' ? { status: 'PAST_DUE' } : {}) } });
    if (ended) { await emitSubscription(tx, id, r.status === 'CANCELED' ? 'subscription.canceled' : 'subscription.updated'); await notify(tx, { permission: 'subscriptions.read', projectId: s.projectId, kind: 'warning', title: r.status === 'CANCELED' ? 'Abo bei Mollie beendet' : 'Abo abgeschlossen', body: s.description, href: `/subscriptions/${id}` }); }
  });
  kick();
}
/** Demo-Abbuchung. Erzeugt nur eine Demo-Zahlung, es gibt keinen Weg zu echtem Geld. */
export async function demoRenewal(s: Subscription, outcome: 'paid' | 'failed', planned: boolean) {
  await db.$transaction(async (tx) => {
    await lock(tx, `sub:${s.id}`);
    const now = await tx.subscription.findUniqueOrThrow({ where: { id: s.id } });
    if (now.provider !== 'DEMO' || (now.status !== 'ACTIVE' && now.status !== 'PAST_DUE')) throw conflict('subscription_inactive', 'Das Abo läuft nicht.');
    if (planned && (!now.nextPaymentAt || now.nextPaymentAt > new Date())) return;
    const id = newId('DEMO'), pid = `demo_tr_${randomId(16)}`;
    await tx.payment.create({ data: { id, projectId: s.projectId, environment: 'DEMO', provider: 'DEMO', providerPaymentId: pid, customerId: s.customerId, productId: s.productId, subscriptionId: s.id, description: s.description, amountMinor: s.amountMinor, currency: s.currency, method: 'directdebit', checkoutToken: randomToken(24), isDemoData: s.isDemoData, events: { create: { type: 'payment.created', status: 'CREATED', message: 'Simulierte Abbuchung des Abos' } }, attempts: { create: { provider: 'DEMO', environment: 'DEMO', providerPaymentId: pid } } } });
    await emitPayment(tx, id, 'payment.created');
    await move(tx, id, outcome === 'paid' ? 'PAID' : 'FAILED', { message: outcome === 'paid' ? 'Simulierte Abbuchung' : undefined, failureReason: 'Konto nicht gedeckt (Demo)' });
    let next = addInterval(now.nextPaymentAt ?? new Date(), s.interval);
    while (next <= new Date()) next = addInterval(next, s.interval);
    await tx.subscription.update({ where: { id: s.id }, data: { nextPaymentAt: next } });
  });
  kick();
}
export async function cancelSubscription(id: string) {
  const s = await db.subscription.findUniqueOrThrow({ where: { id }, include: { customer: true, payments: { where: { status: { in: OPEN } } } } });
  if (s.status === 'CANCELED' || s.status === 'COMPLETED') throw conflict('subscription_ended', 'Das Abo ist bereits beendet.');
  if (s.providerSubscriptionId && s.customer.providerCustomerId && s.provider === 'MOLLIE') {
    try { await withProvider(s.environment, (m) => m.cancelSubscription(s.customer.providerCustomerId!, s.providerSubscriptionId!)); } catch (e) {
      if (!(e instanceof ProviderError && e.kind === 'not_found')) throw providerAppError(e); // bei Mollie schon weg ist in Ordnung
    }
  }
  await db.$transaction(async (tx) => {
    const n = await tx.subscription.updateMany({ where: { id, status: { notIn: ['CANCELED', 'COMPLETED'] } }, data: { status: 'CANCELED', canceledAt: new Date(), nextPaymentAt: null } });
    if (n.count) await emitSubscription(tx, id, 'subscription.canceled');
  });
  if (s.status === 'PENDING') for (const p of s.payments) await cancelPayment(p.id).catch((e) => log.warn('Erste Zahlung blieb offen', { payment: p.id, error: e }));
  // Während der Kündigung kann die Aktivierung durchgelaufen sein
  const now = await db.subscription.findUniqueOrThrow({ where: { id } });
  if (now.providerSubscriptionId && !s.providerSubscriptionId && s.provider === 'MOLLIE') await withProvider(s.environment, (m) => m.cancelSubscription(s.customer.providerCustomerId!, now.providerSubscriptionId!)).catch((e) => log.error('Abo-Kündigung bei Mollie offen', { subscription: id, error: e }));
  kick();
}

// ---------------------------------------------------------------- Aufgaben im Hintergrund
export async function expireDue() {
  const due = await db.payment.findMany({ where: { status: { in: ['CREATED', 'PENDING'] }, expiresAt: { lt: new Date() }, demoSettleAt: null }, include: { attempts: true }, orderBy: { expiresAt: 'asc' }, take: 100 });
  for (const p of due) {
    try {
      if (p.provider === 'MOLLIE') {
        // Erst nachfragen. Solange bei Mollie noch etwas offen ist (z.B. Überweisung), bleibt die Zahlung offen.
        for (const a of p.attempts.filter((x) => isOpen(x.status) && (!x.lastCheckedAt || Date.now() - x.lastCheckedAt.getTime() > 5 * MIN))) await syncAttempt(a);
        if (await db.providerAttempt.count({ where: { paymentId: p.id, status: { in: OPEN } } })) continue;
      }
      await transition(p.id, 'EXPIRED', { message: 'Zeit zum Bezahlen abgelaufen' });
    } catch (e) { log.warn('Ablauf verschoben', { payment: p.id, error: e }); }
  }
}
export async function settleDemoLater() {
  for (const p of await db.payment.findMany({ where: { provider: 'DEMO', status: 'PENDING', demoSettleAt: { lte: new Date() } }, take: 100 })) await transition(p.id, 'PAID', { message: 'Später bezahlt (Simulation)' });
}
export async function renewDemoSubscriptions() {
  for (const s of await db.subscription.findMany({ where: { provider: 'DEMO', status: { in: ['ACTIVE', 'PAST_DUE'] }, nextPaymentAt: { lte: new Date() } }, take: 100 })) await demoRenewal(s, 'paid', true).catch((e) => log.warn('Demo-Abbuchung', { subscription: s.id, error: e }));
}
export async function reconcileMollie() {
  const old = new Date(Date.now() - 10 * MIN);
  // Offene Versuche, dazu abgebrochene und abgelaufene der letzten Tage: spätes Geld auf eine frühere Nummer wird so auch ohne Webhook gefunden
  const list = await db.providerAttempt.findMany({ where: { provider: 'MOLLIE', OR: [{ status: { in: OPEN }, OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: old } }] }, { status: { in: ['EXPIRED', 'CANCELED'] }, createdAt: { gt: new Date(Date.now() - 3 * DAY) }, lastCheckedAt: { lt: new Date(Date.now() - 12 * HOUR) } }] }, orderBy: { lastCheckedAt: { sort: 'asc', nulls: 'first' } }, take: 50 });
  for (const a of list) {
    try { await syncAttempt(a); } catch (e) {
      if (e instanceof ProviderError && e.kind !== 'not_found') { if (e.kind === 'unavailable') break; continue; }
      if (!(e instanceof ProviderError)) throw e;
      await db.providerAttempt.update({ where: { id: a.id }, data: { lastCheckedAt: new Date() } });
    }
  }
  const pending = await db.payment.findMany({ where: { provider: 'MOLLIE', refunds: { some: { status: 'PENDING', updatedAt: { lt: new Date(Date.now() - 2 * MIN) } } } }, take: 25 });
  for (const p of pending) await syncRefunds(p).catch((e) => log.warn('Rückerstattungen abgleichen', { payment: p.id, error: e }));
  for (const s of await db.subscription.findMany({ where: { provider: 'MOLLIE', status: 'PENDING', providerSubscriptionId: null, payments: { some: { status: 'PAID' } } }, take: 25 })) await activateSubscription(s.id).catch(async (e) => {
    log.warn('Abo-Aktivierung', { subscription: s.id, error: e });
    const href = `/subscriptions/${s.id}`, title = 'Abo noch nicht aktiv';
    if (!(await db.notification.count({ where: { title, href } }))) await notify(db, { permission: 'subscriptions.write', projectId: s.projectId, kind: 'warning', title, body: `Die erste Zahlung ist da, aber Mollie hat das Abo noch nicht angelegt: ${e instanceof ProviderError ? e.message : 'interner Fehler'} Es wird weiter versucht.`, href });
  });
}
