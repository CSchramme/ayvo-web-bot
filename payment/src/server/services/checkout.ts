import { email, optText } from '../access';
import type { CheckoutSession, DemoOutcome, Services } from '../contract';
import { db, lockPayment } from '../db';
import { AppError, conflict, notFound } from '../errors';
import { log } from '../log';
import { hit } from '../ratelimit';
import { clientIp } from '../request';
import { isOpen } from '../states';
import { MIN } from '../time';
import { cancelPayment, move, sessionMethods, startMollie, syncAttempt, transition, upsertCustomer, type Change } from './core';
import { kick } from './outbox';
import { providerAppError } from './provider';
import type { PaymentStatus } from '../contract';

const load = (token: string) => (/^[A-Za-z0-9_-]{20,64}$/.test(String(token ?? '')) ? db.payment.findUnique({ where: { checkoutToken: token }, include: { project: true, customer: true, attempts: { orderBy: { createdAt: 'desc' } } } }) : Promise.resolve(null));
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

/** Hängt nur die Zahlungsnummer an. Ob bezahlt ist, muss der Shop per API oder Webhook erfragen. */
function withId(url: string | null, id: string) {
  if (!url) return null;
  try { const u = new URL(url); u.searchParams.set('paymentId', id); return u.href; } catch { return null; }
}
async function toSession(p: Loaded): Promise<CheckoutSession> {
  const open = isOpen(p.status);
  const methods = open ? await sessionMethods({ environment: p.environment, amountMinor: p.amountMinor, currency: p.currency, first: !!p.subscriptionId, allowed: p.project.allowedMethods }).catch((e) => { log.warn('Zahlungsarten nicht abrufbar', { payment: p.id, error: e }); return []; }) : [];
  const attempt = p.attempts.find((a) => a.provider === 'MOLLIE' && isOpen(a.status));
  return {
    token: p.checkoutToken, paymentId: p.id, environment: p.environment, provider: p.provider, status: p.status, description: p.description, amountMinor: p.amountMinor, refundedMinor: p.refundedMinor, currency: p.currency, methods,
    customer: p.customer && !p.customer.deletedAt ? { name: p.customer.name, email: p.customer.email } : null,
    project: { name: p.project.name, description: p.project.description, logoUrl: p.project.logoUrl, primaryColor: p.project.primaryColor, accentColor: p.project.accentColor, supportEmail: p.project.supportEmail, websiteUrl: p.project.websiteUrl },
    returnUrl: withId(p.returnUrl, p.id), cancelUrl: withId(p.cancelUrl, p.id), providerCheckoutUrl: open ? (attempt?.checkoutUrl ?? null) : null, expiresAt: p.expiresAt?.toISOString() ?? null,
  };
}
async function session(token: string) { const p = await load(token); if (!p) throw notFound('Zahlung'); return toSession(p); }
const overdue = (p: { expiresAt: Date | null }) => !!p.expiresAt && p.expiresAt < new Date();
async function openPayment(token: string): Promise<Loaded> {
  const ip = await clientIp();
  if (ip && !(await hit(`checkout:${ip}`, 60, MIN)).ok) throw new AppError('rate_limited', 'Zu viele Anfragen. Bitte warte kurz.', 429);
  const p = await load(token);
  if (!p) throw notFound('Zahlung');
  if (isOpen(p.status) && overdue(p) && !p.attempts.some((a) => a.provider === 'MOLLIE' && isOpen(a.status))) { await transition(p.id, 'EXPIRED', { message: 'Zeit zum Bezahlen abgelaufen' }); throw conflict('payment_expired', 'Die Zeit zum Bezahlen ist abgelaufen.'); }
  if (!isOpen(p.status)) throw conflict('payment_closed', 'Diese Zahlung ist bereits abgeschlossen.');
  return p;
}
const OUTCOME: Record<DemoOutcome, { to: PaymentStatus; c: Change }> = {
  paid: { to: 'PAID', c: { message: 'Demo: erfolgreich bezahlt' } }, failed: { to: 'FAILED', c: { failureReason: 'Die Zahlung wurde abgelehnt (Demo)' } }, canceled: { to: 'CANCELED', c: { message: 'Demo: vom Kunden abgebrochen' } },
  pending: { to: 'PENDING', c: { message: 'Demo: Zahlung ausstehend' } }, paid_later: { to: 'PENDING', c: { message: 'Demo: wird in etwa einer Minute bezahlt' } }, expired: { to: 'EXPIRED', c: { message: 'Demo: abgelaufen' } },
};

export const checkout: Services['checkout'] = {
  async get(token) {
    let p = await load(token);
    if (!p) return null;
    if (isOpen(p.status)) {
      // Rückkehr von Mollie: der Webhook kann noch unterwegs sein, also selbst nachfragen (höchstens alle drei Sekunden)
      for (const a of p.attempts) if (a.provider === 'MOLLIE' && isOpen(a.status) && (!a.lastCheckedAt || Date.now() - a.lastCheckedAt.getTime() > 3000)) await syncAttempt(a).catch((e) => log.warn('Status nicht abrufbar', { payment: p!.id, error: e }));
      if (overdue(p) && !p.demoSettleAt && !(await db.providerAttempt.count({ where: { paymentId: p.id, provider: 'MOLLIE', status: { in: ['CREATED', 'PENDING', 'AUTHORIZED'] } } }))) await transition(p.id, 'EXPIRED', { message: 'Zeit zum Bezahlen abgelaufen' });
      p = (await load(token))!;
    }
    return toSession(p);
  },
  async simulate(token, i) {
    const p = await openPayment(token);
    if (p.provider !== 'DEMO' || p.environment !== 'DEMO') throw new AppError('not_demo', 'Nur Demo-Zahlungen lassen sich simulieren.', 403);
    const o = Object.hasOwn(OUTCOME, i.outcome) ? OUTCOME[i.outcome] : undefined;
    if (!o) throw new AppError('validation_error', 'Unbekanntes Ergebnis.');
    const { methods } = await toSession(p);
    if (!methods.some((m) => m.id === i.method)) throw new AppError('invalid_method', 'Diese Zahlungsart gibt es hier nicht.', 400, { method: 'Nicht verfügbar' });
    const mail = i.customer?.email ? email(i.customer.email) : null, name = optText(i.customer?.name, 'name', { max: 120, label: 'Der Name' });
    await db.$transaction(async (tx) => {
      await lockPayment(tx, p.id);
      const now = await tx.payment.findUniqueOrThrow({ where: { id: p.id } });
      if (!isOpen(now.status)) throw conflict('payment_closed', 'Diese Zahlung ist bereits abgeschlossen.');
      if (!now.customerId && mail) { const c = await upsertCustomer(tx, { projectId: p.projectId, environment: 'DEMO', email: mail, name, isDemoData: p.isDemoData }); await tx.payment.update({ where: { id: p.id }, data: { customerId: c.id } }); }
      const settle = i.outcome === 'paid_later' ? new Date(Date.now() + MIN) : null;
      // Schon ausstehend: nur Zahlungsart und Termin ändern
      if (now.status === 'PENDING' && o.to === 'PENDING') await tx.payment.update({ where: { id: p.id }, data: { method: i.method, demoSettleAt: settle } });
      else await move(tx, p.id, o.to, { ...o.c, method: i.method, demoSettleAt: settle });
      await tx.providerAttempt.updateMany({ where: { paymentId: p.id }, data: { status: o.to } });
    });
    kick();
    return session(token);
  },
  async start(token, i) {
    const p = await openPayment(token);
    if (p.provider !== 'MOLLIE') throw new AppError('is_demo', 'Das ist eine Demo-Zahlung, dafür gibt es keinen Zahlungsanbieter.', 409);
    try {
      if (i.method) {
        const list = await sessionMethods({ environment: p.environment, amountMinor: p.amountMinor, currency: p.currency, first: !!p.subscriptionId, allowed: p.project.allowedMethods });
        if (!list.some((m) => m.id === i.method)) throw new AppError('invalid_method', 'Diese Zahlungsart ist nicht verfügbar.', 400, { method: 'Nicht verfügbar' });
      }
      return { redirectUrl: await startMollie(p, i.method) };
    } catch (e) { throw providerAppError(e); }
  },
  async cancel(token) {
    const p = await openPayment(token);
    try { await cancelPayment(p.id); } catch (e) { throw providerAppError(e); }
    return session(token);
  },
};
