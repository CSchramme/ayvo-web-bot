import type { Prisma } from '@/generated/prisma/client';
import { assertProject, dateRange, email, like, need, optText, order, paging, projectScope, search, webUrl } from '../access';
import type { Actor, Env, ListQuery, PaymentDetail, PaymentStatus, Services } from '../contract';
import { db } from '../db';
import { env } from '../env';
import { notFound } from '../errors';
import { methodLabel } from '../methods';
import { formatValue } from '../money';
import { isOpen } from '../states';
import { audit } from '../support';
import { DAY, ZONE } from '../time';
import { cancelPayment, createPayment, refund, syncPayment } from './core';
import { activeMode, providerAppError } from './provider';
import { creators, iso, paymentInclude, toPayment, toRefund } from './rows';

type Q = ListQuery & { status?: PaymentStatus[]; method?: string; customerId?: string };
export function paymentWhere(a: Actor, e: Env, q: Q): Prisma.PaymentWhereInput {
  const s = search(q.q);
  return {
    environment: e, ...projectScope(a, q.projectId), ...dateRange(q), ...(q.status?.length ? { status: { in: q.status } } : {}), ...(q.method ? { method: q.method } : {}), ...(q.customerId ? { customerId: q.customerId } : {}),
    ...(s ? { OR: [{ id: like(s) }, { providerPaymentId: like(s) }, { orderId: like(s) }, { description: like(s) }, { customer: { is: { email: like(s) } } }, { customer: { is: { name: like(s) } } }] } : {}),
  };
}
const SORT = ['createdAt', 'paidAt', 'amountMinor', 'status', 'description', 'method'] as const;

export async function paymentDetail(id: string): Promise<PaymentDetail> {
  const p = await db.payment.findUniqueOrThrow({ where: { id }, include: { ...paymentInclude, product: { select: { id: true, name: true } }, events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }, refunds: { orderBy: { createdAt: 'desc' }, include: { payment: { select: { project: { select: { id: true, name: true } } } } } } } });
  const names = await creators(p.refunds.map((r) => r.createdById));
  return {
    ...toPayment(p), product: p.product, subscriptionId: p.subscriptionId, failureReason: p.failureReason, returnUrl: p.returnUrl, checkoutUrl: isOpen(p.status) ? `${env().APP_URL}/checkout/${p.checkoutToken}` : null, metadata: (p.metadata as Record<string, unknown> | null) ?? null, expiresAt: iso(p.expiresAt),
    events: p.events.map((e) => ({ id: e.id, type: e.type, status: e.status, message: e.message, createdAt: e.createdAt.toISOString() })), refunds: p.refunds.map((r) => toRefund(r, names)),
    canRefund: (p.status === 'PAID' || p.status === 'PARTIALLY_REFUNDED') && p.refundedMinor < p.amountMinor, canCancel: isOpen(p.status),
  };
}
async function mine(a: Actor, id: string) {
  const p = await db.payment.findUnique({ where: { id: String(id) } });
  if (!p) throw notFound('Zahlung');
  assertProject(a, p.projectId, 'Zahlung');
  return p;
}
const cell = (v: string | null | undefined) => {
  let s = v ?? '';
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = `'${s}`; // Tabellenprogramme würden das sonst als Formel ausführen
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const payments: Services['payments'] = {
  async list(a, e, q) {
    need(a, 'payments.read');
    const where = paymentWhere(a, e, q), p = paging(q);
    const [rows, total] = await Promise.all([db.payment.findMany({ where, include: paymentInclude, orderBy: order(q, SORT, 'createdAt'), skip: p.skip, take: p.take }), db.payment.count({ where })]);
    return { items: rows.map(toPayment), total, page: p.page, pageSize: p.pageSize };
  },
  async get(a, id) { need(a, 'payments.read'); return paymentDetail((await mine(a, id)).id); },
  async create(a, i) {
    need(a, 'payments.write');
    assertProject(a, i.projectId, 'Projekt');
    const project = await db.project.findFirst({ where: { id: i.projectId, deletedAt: null } });
    if (!project) throw notFound('Projekt');
    const product = i.productId ? await db.product.findFirst({ where: { id: i.productId, projectId: project.id, deletedAt: null } }) : null;
    if (i.productId && !product) throw notFound('Produkt');
    const p = await createPayment({
      project, product, environment: await activeMode(), amountMinor: i.amountMinor, currency: i.currency, description: optText(i.description, 'description', { max: 255, label: 'Die Beschreibung' }), orderId: optText(i.orderId, 'orderId', { max: 100, label: 'Die Bestellnummer' }),
      customer: i.customer?.email ? { email: email(i.customer.email), name: optText(i.customer.name, 'name', { max: 120, label: 'Der Name' }) } : null, returnUrl: webUrl(i.returnUrl, 'returnUrl', 'Die Rücksprungadresse'), ttlMs: 7 * DAY,
    });
    await audit(db, a.id, 'payment.created', p.id, { betrag: formatValue(p.amountMinor), waehrung: p.currency });
    return paymentDetail(p.id);
  },
  async cancel(a, id) {
    need(a, 'payments.write');
    const p = await mine(a, id);
    try { await cancelPayment(p.id); } catch (e) { throw providerAppError(e); }
    await audit(db, a.id, 'payment.canceled', p.id);
    return paymentDetail(p.id);
  },
  async refresh(a, id) {
    need(a, 'payments.read');
    const p = await mine(a, id);
    try { await syncPayment(p.id); } catch (e) { throw providerAppError(e); }
    return paymentDetail(p.id);
  },
  async csv(a, e, q) {
    need(a, 'payments.read');
    const rows = await db.payment.findMany({ where: paymentWhere(a, e, q), include: paymentInclude, orderBy: order(q, SORT, 'createdAt'), take: 50_000 });
    const time = new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'medium' }), money = (n: number) => formatValue(n).replace('.', ',');
    const head = ['Zahlung', 'Umgebung', 'Demo-Daten', 'Anbieter', 'Anbieter-Nummer', 'Projekt', 'Bestellung', 'Beschreibung', 'Kunde', 'E-Mail', 'Betrag', 'Erstattet', 'Währung', 'Zahlungsart', 'Status', 'Angelegt', 'Bezahlt'];
    const lines = rows.map((p) => [cell(p.id), p.environment, p.isDemoData ? 'ja' : 'nein', p.provider, cell(p.providerPaymentId), cell(p.project.name), cell(p.orderId), cell(p.description), cell(p.customer?.name), cell(p.customer?.email), money(p.amountMinor), money(p.refundedMinor), p.currency, p.method ? cell(methodLabel(p.method)) : '', p.status, time.format(p.createdAt), p.paidAt ? time.format(p.paidAt) : ''].join(';'));
    await audit(db, a.id, 'payments.exported', e, { zeilen: rows.length });
    return `\ufeff${[head.join(';'), ...lines].join('\r\n')}\r\n`;
  },
};

export const refunds: Services['refunds'] = {
  async list(a, e, q) {
    need(a, 'refunds.read');
    const s = search(q.q), p = paging(q);
    const where: Prisma.RefundWhereInput = { environment: e, payment: projectScope(a, q.projectId), ...dateRange(q), ...(s ? { OR: [{ id: like(s) }, { paymentId: like(s) }, { reason: like(s) }] } : {}) };
    const [rows, total] = await Promise.all([db.refund.findMany({ where, include: { payment: { select: { project: { select: { id: true, name: true } } } } }, orderBy: order(q, ['createdAt', 'amountMinor', 'status'], 'createdAt'), skip: p.skip, take: p.take }), db.refund.count({ where })]);
    const names = await creators(rows.map((r) => r.createdById));
    return { items: rows.map((r) => toRefund(r, names)), total, page: p.page, pageSize: p.pageSize };
  },
  async create(a, i) {
    need(a, 'refunds.create');
    const p = await mine(a, i.paymentId);
    const r = await refund({ paymentId: p.id, amountMinor: i.amountMinor, reason: optText(i.reason, 'reason', { max: 255, label: 'Der Grund' }), idempotencyKey: `ui:${i.idempotencyKey ?? ''}`, createdById: a.id });
    await audit(db, a.id, 'refund.created', p.id, { rueckerstattung: r.id, betrag: formatValue(r.amountMinor), status: r.status });
    const names = await creators([r.createdById]);
    return toRefund(await db.refund.findUniqueOrThrow({ where: { id: r.id }, include: { payment: { select: { project: { select: { id: true, name: true } } } } } }), names);
  },
};
