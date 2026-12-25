import type { Prisma } from '@/generated/prisma/client';
import { assertProject, dateRange, email, like, need, optText, order, paging, projectScope, search } from '../access';
import type { Actor, Env, Services } from '../contract';
import { sha256 } from '../crypto';
import { db, isUnique } from '../db';
import { AppError, conflict, notFound } from '../errors';
import { assertCurrency, assertMinor } from '../money';
import { audit } from '../support';
import { DAY, parseInterval } from '../time';
import { cancelSubscription, createPayment, demoRenewal, newId, providerCustomer } from './core';
import { emitSubscription } from './outbox';
import { activeMode, assertUsable, providerAppError } from './provider';
import { ref, subscriptionInclude, toCustomers, toPayment, paymentInclude, toSubscription } from './rows';
import { checkoutUrl } from './serialize';

async function mine(a: Actor, id: string) {
  const c = await db.customer.findUnique({ where: { id: String(id) }, include: { project: ref } });
  if (!c) throw notFound('Kunde');
  assertProject(a, c.projectId, 'Kunde');
  return c;
}
const fields = (i: { name?: string; phone?: string; company?: string }) => ({
  ...(i.name !== undefined ? { name: optText(i.name, 'name', { max: 120, label: 'Der Name' }) } : {}), ...(i.phone !== undefined ? { phone: optText(i.phone, 'phone', { max: 40, label: 'Die Telefonnummer' }) } : {}), ...(i.company !== undefined ? { company: optText(i.company, 'company', { max: 120, label: 'Die Firma' }) } : {}),
});
export async function createCustomer(i: { projectId: string; environment: Env; email: string; name?: string; phone?: string; company?: string; metadata?: Prisma.InputJsonObject }) {
  try { return await db.customer.create({ data: { id: newId(i.environment, 'cus'), projectId: i.projectId, environment: i.environment, email: email(i.email), ...fields(i), ...(i.metadata ? { metadata: i.metadata } : {}) }, include: { project: true } }); } catch (e) {
    if (isUnique(e)) throw new AppError('customer_exists', 'Einen Kunden mit dieser E-Mail-Adresse gibt es in diesem Projekt schon.', 409, { email: 'Schon vorhanden' });
    throw e;
  }
}
export const customers: Services['customers'] = {
  async list(a, e, q) {
    need(a, 'customers.read');
    const s = search(q.q), p = paging(q);
    const where: Prisma.CustomerWhereInput = { environment: e, deletedAt: null, ...projectScope(a, q.projectId), ...dateRange(q), ...(s ? { OR: [{ id: like(s) }, { email: like(s) }, { name: like(s) }, { company: like(s) }] } : {}) };
    const [rows, total] = await Promise.all([db.customer.findMany({ where, include: { project: ref }, orderBy: order(q, ['createdAt', 'name', 'email', 'company'], 'createdAt'), skip: p.skip, take: p.take }), db.customer.count({ where })]);
    return { items: await toCustomers(rows), total, page: p.page, pageSize: p.pageSize };
  },
  async get(a, id) {
    need(a, 'customers.read');
    const c = await mine(a, id);
    const [[row], pays, subs] = await Promise.all([toCustomers([c]), db.payment.findMany({ where: { customerId: c.id }, include: paymentInclude, orderBy: { createdAt: 'desc' }, take: 100 }), db.subscription.findMany({ where: { customerId: c.id }, include: subscriptionInclude, orderBy: { createdAt: 'desc' }, take: 100 })]);
    return { ...row!, payments: pays.map(toPayment), subscriptions: subs.map(toSubscription) };
  },
  async create(a, i) {
    need(a, 'customers.write');
    assertProject(a, i.projectId, 'Projekt');
    if (!(await db.project.count({ where: { id: i.projectId, deletedAt: null } }))) throw notFound('Projekt');
    const c = await createCustomer({ ...i, environment: await activeMode() });
    await audit(db, a.id, 'customer.created', c.id);
    return (await toCustomers([await mine(a, c.id)]))[0]!;
  },
  async update(a, id, i) {
    need(a, 'customers.write');
    const c = await mine(a, id);
    if (c.deletedAt) throw conflict('customer_deleted', 'Dieser Kunde wurde gelöscht.');
    try { await db.customer.update({ where: { id: c.id }, data: { ...(i.email !== undefined ? { email: email(i.email) } : {}), ...fields(i) } }); } catch (e) { if (isUnique(e)) throw new AppError('customer_exists', 'Diese E-Mail-Adresse hat schon ein anderer Kunde.', 409, { email: 'Schon vergeben' }); throw e; }
    await audit(db, a.id, 'customer.updated', c.id, { felder: Object.keys(i) });
    return (await toCustomers([await mine(a, c.id)]))[0]!;
  },
  /** Löschung nach DSGVO: Personendaten weg, Zahlungen bleiben wegen der Aufbewahrungspflicht ohne Personenbezug stehen. */
  async erase(a, id) {
    need(a, 'customers.write');
    const c = await mine(a, id);
    if (c.deletedAt) return;
    if (await db.subscription.count({ where: { customerId: c.id, status: { in: ['ACTIVE', 'PAST_DUE', 'PENDING'] } } })) throw conflict('has_subscriptions', 'Der Kunde hat noch ein laufendes Abo. Kündige es zuerst.');
    if (await db.payment.count({ where: { customerId: c.id, status: { in: ['CREATED', 'PENDING', 'AUTHORIZED'] } } })) throw conflict('has_open_payments', 'Der Kunde hat noch eine offene Zahlung. Brich sie zuerst ab oder warte, bis sie beendet ist.');
    await db.$transaction(async (tx) => {
      await tx.customer.update({ where: { id: c.id }, data: { email: `geloescht-${c.id}@anonym.invalid`, name: null, phone: null, company: null, metadata: {}, deletedAt: new Date() } });
      // Gespeicherte API-Antworten können die Adresse enthalten
      await tx.$executeRaw`DELETE FROM "IdempotencyKey" WHERE "projectId" = ${c.projectId} AND strpos("responseBody"::text, ${c.id}) > 0`;
      await audit(tx, a.id, 'customer.erased', c.id);
    });
  },
};

export type NewSubscription = { projectId: string; environment: Env; customerId: string; productId?: string | null; amountMinor?: number; currency?: string; description?: string | null; interval?: string; returnUrl?: string | null; seed?: string };
/** Legt das Abo mit seiner ersten Zahlung an. Aktiv wird es erst, wenn sie bezahlt ist. */
export async function createSubscription(i: NewSubscription) {
  const project = await db.project.findFirst({ where: { id: i.projectId, deletedAt: null } });
  if (!project) throw notFound('Projekt');
  const customer = await db.customer.findFirst({ where: { id: i.customerId, projectId: project.id, environment: i.environment, deletedAt: null } });
  if (!customer) throw new AppError('customer_not_found', 'Den Kunden gibt es in diesem Projekt und dieser Umgebung nicht.', 404, { customerId: 'Nicht gefunden' });
  const product = i.productId ? await db.product.findFirst({ where: { id: i.productId, projectId: project.id, deletedAt: null, active: true } }) : null;
  if (i.productId && !product) throw new AppError('product_unavailable', 'Das Produkt gibt es nicht oder es ist deaktiviert.', 404, { productId: 'Nicht verfügbar' });
  if (product && product.type !== 'RECURRING') throw new AppError('product_not_recurring', 'Dieses Produkt ist eine Einmalzahlung.', 400, { productId: 'Kein Abo-Produkt' });
  const interval = parseInterval(product?.interval ?? i.interval ?? '').text;
  const amountMinor = assertMinor(product?.amountMinor ?? i.amountMinor ?? NaN), currency = assertCurrency(product?.currency ?? i.currency ?? 'EUR'), description = i.description || product?.name || `Abo bei ${project.name}`;
  await assertUsable(i.environment);
  if (i.environment !== 'DEMO') { try { await providerCustomer(customer); } catch (e) { throw providerAppError(e); } }
  const id = i.seed ? `ayvo_${i.environment.toLowerCase()}_sub_${sha256(`sub:${i.seed}`).slice(0, 20)}` : newId(i.environment, 'sub');
  if (i.seed) { const p = await db.payment.findFirst({ where: { subscriptionId: id } }); if (p) return { id, checkoutUrl: checkoutUrl(p.checkoutToken) }; await db.subscription.deleteMany({ where: { id, payments: { none: {} } } }); }
  await db.$transaction(async (tx) => {
    await tx.subscription.create({ data: { id, projectId: project.id, environment: i.environment, provider: i.environment === 'DEMO' ? 'DEMO' : 'MOLLIE', customerId: customer.id, productId: product?.id ?? null, description, amountMinor, currency, interval } });
    await emitSubscription(tx, id, 'subscription.created');
  });
  try {
    const p = await createPayment({ project, environment: i.environment, customerId: customer.id, product, amountMinor, currency, description, subscriptionId: id, returnUrl: i.returnUrl, ttlMs: 7 * DAY });
    return { id, checkoutUrl: checkoutUrl(p.checkoutToken) };
  } catch (e) {
    await db.$transaction(async (tx) => { await tx.subscription.update({ where: { id }, data: { status: 'CANCELED', canceledAt: new Date() } }); await emitSubscription(tx, id, 'subscription.canceled'); });
    throw e;
  }
}
async function mySub(a: Actor, id: string) {
  const s = await db.subscription.findUnique({ where: { id: String(id) }, include: subscriptionInclude });
  if (!s) throw notFound('Abo');
  assertProject(a, s.projectId, 'Abo');
  return s;
}
export const subscriptions: Services['subscriptions'] = {
  async list(a, e, q) {
    need(a, 'subscriptions.read');
    const s = search(q.q), p = paging(q);
    const where: Prisma.SubscriptionWhereInput = { environment: e, ...projectScope(a, q.projectId), ...dateRange(q), ...(q.status ? { status: q.status } : {}), ...(s ? { OR: [{ id: like(s) }, { description: like(s) }, { customer: { is: { email: like(s) } } }, { customer: { is: { name: like(s) } } }] } : {}) };
    const [rows, total] = await Promise.all([db.subscription.findMany({ where, include: subscriptionInclude, orderBy: order(q, ['createdAt', 'amountMinor', 'status', 'nextPaymentAt', 'description'], 'createdAt'), skip: p.skip, take: p.take }), db.subscription.count({ where })]);
    return { items: rows.map(toSubscription), total, page: p.page, pageSize: p.pageSize };
  },
  async get(a, id) { need(a, 'subscriptions.read'); const s = await mySub(a, id); return { ...toSubscription(s), payments: (await db.payment.findMany({ where: { subscriptionId: s.id }, include: paymentInclude, orderBy: { createdAt: 'desc' }, take: 100 })).map(toPayment) }; },
  async create(a, i) {
    need(a, 'subscriptions.write');
    assertProject(a, i.projectId, 'Projekt');
    // Die Umgebung gibt der Kunde vor, sonst passten Kunde und Abo nicht zusammen
    const c = await db.customer.findFirst({ where: { id: i.customerId, projectId: i.projectId }, select: { environment: true } });
    if (!c) throw notFound('Kunde');
    if (c.environment !== (await activeMode())) throw conflict('environment_mismatch', `Dieser Kunde gehört zu ${c.environment}. Aktiv ist gerade eine andere Umgebung.`);
    const r = await createSubscription({ ...i, environment: c.environment, description: optText(i.description, 'description', { max: 255, label: 'Die Beschreibung' }) });
    await audit(db, a.id, 'subscription.created', r.id);
    return { subscription: toSubscription(await mySub(a, r.id)), checkoutUrl: r.checkoutUrl };
  },
  async cancel(a, id) { need(a, 'subscriptions.write'); const s = await mySub(a, id); await cancelSubscription(s.id); await audit(db, a.id, 'subscription.canceled', s.id); return toSubscription(await mySub(a, id)); },
  async simulateRenewal(a, id, outcome) {
    need(a, 'subscriptions.write');
    const s = await mySub(a, id);
    if (s.provider !== 'DEMO' || s.environment !== 'DEMO') throw new AppError('not_demo', 'Nur Demo-Abos lassen sich simulieren.', 403);
    if (outcome !== 'paid' && outcome !== 'failed') throw new AppError('validation_error', 'Unbekanntes Ergebnis.');
    await demoRenewal(s, outcome, false);
    await audit(db, a.id, 'subscription.simulated', s.id, { ergebnis: outcome });
    return toSubscription(await mySub(a, id));
  },
};
