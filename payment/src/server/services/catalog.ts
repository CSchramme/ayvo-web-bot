import type { Prisma, Project } from '@/generated/prisma/client';
import { assertProject, color, email, like, need, optText, order, paging, projectScope, search, text, webUrl } from '../access';
import type { Actor, ApiKeyRow, Env, ProductInput, ProjectInput, ProjectRow, Services } from '../contract';
import { encrypt, randomId, randomToken, sha256 } from '../crypto';
import { db, isUnique } from '../db';
import { AppError, conflict, notFound } from '../errors';
import { assertCurrency, assertMinor } from '../money';
import { checkUrl } from '../net/safe-request';
import { API_SCOPES, WEBHOOK_EVENTS } from '../permissions';
import { SETTLED } from '../states';
import { audit } from '../support';
import { parseBound, parseInterval } from '../time';
import { buildPayload, deliverNow } from './outbox';
import { deliveryInclude, iso, productInclude, ref, toDelivery, toProduct, toWebhook, webhookInclude } from './rows';

const ENVS: Env[] = ['DEMO', 'TEST', 'LIVE'];
const assertEnv = (e: Env) => { if (!ENVS.includes(e)) throw new AppError('validation_error', 'Unbekannte Umgebung.', 400, { environment: 'Unbekannt' }); return e; };
function subset(list: unknown, allowed: readonly string[], field: string, label: string): string[] {
  const l = Array.isArray(list) ? [...new Set(list.map(String))] : [];
  if (!l.length || l.some((x) => !allowed.includes(x))) throw new AppError('validation_error', l.length ? `${label}: unbekannter Wert.` : `${label}: bitte mindestens eins wählen.`, 400, { [field]: 'Auswahl prüfen' });
  return l;
}
async function liveProject(a: Actor, id: string): Promise<Project> {
  assertProject(a, String(id), 'Projekt');
  const p = await db.project.findFirst({ where: { id: String(id), deletedAt: null } });
  if (!p) throw notFound('Projekt');
  return p;
}

// ---------------------------------------------------------------- Produkte
function productData(i: Partial<ProductInput>, before?: { type: string; interval: string | null }) {
  const type = i.type ?? before?.type;
  if (type !== 'ONE_TIME' && type !== 'RECURRING') throw new AppError('validation_error', 'Unbekannte Abrechnungsart.', 400, { type: 'Unbekannt' });
  return {
    ...(i.name !== undefined ? { name: text(i.name, 'name', { max: 120, label: 'Der Name' }) } : {}), ...(i.description !== undefined ? { description: optText(i.description, 'description', { max: 1000, label: 'Die Beschreibung' }) ?? '' } : {}),
    ...(i.amountMinor !== undefined ? { amountMinor: assertMinor(i.amountMinor) } : {}), ...(i.currency !== undefined ? { currency: assertCurrency(i.currency) } : {}),
    type: type as 'ONE_TIME' | 'RECURRING', interval: type === 'RECURRING' ? parseInterval(i.interval ?? before?.interval ?? '1 month').text : null,
  };
}
async function myProduct(a: Actor, id: string) {
  const p = await db.product.findFirst({ where: { id: String(id), deletedAt: null }, include: productInclude });
  if (!p) throw notFound('Produkt');
  assertProject(a, p.projectId, 'Produkt');
  return p;
}
export const products: Services['products'] = {
  async list(a, q) {
    need(a, 'products.read');
    const s = search(q.q), p = paging(q);
    const where: Prisma.ProductWhereInput = { deletedAt: null, ...projectScope(a, q.projectId), ...(s ? { OR: [{ id: like(s) }, { name: like(s) }, { description: like(s) }] } : {}) };
    const [rows, total] = await Promise.all([db.product.findMany({ where, include: productInclude, orderBy: order(q, ['createdAt', 'name', 'amountMinor', 'type', 'active'], 'createdAt'), skip: p.skip, take: p.take }), db.product.count({ where })]);
    return { items: rows.map(toProduct), total, page: p.page, pageSize: p.pageSize };
  },
  async create(a, i) {
    need(a, 'products.write');
    const project = await liveProject(a, i.projectId), d = productData({ ...i, name: i.name ?? '', amountMinor: i.amountMinor ?? NaN, currency: i.currency ?? 'EUR' });
    const p = await db.product.create({ data: { id: `prod_${randomId(20)}`, projectId: project.id, name: d.name!, description: d.description ?? '', amountMinor: d.amountMinor!, currency: d.currency!, type: d.type, interval: d.interval }, include: productInclude });
    await audit(db, a.id, 'product.created', p.id, { betrag: p.amountMinor, waehrung: p.currency });
    return toProduct(p);
  },
  async update(a, id, i) {
    need(a, 'products.write');
    const before = await myProduct(a, id);
    if (i.projectId !== undefined && i.projectId !== before.projectId) throw conflict('project_fixed', 'Ein Produkt bleibt in seinem Projekt.');
    // Laufende Abos und angelegte Zahlungen behalten ihren Preis, er steht dort als Kopie
    const p = await db.product.update({ where: { id: before.id }, data: { ...productData(i, before), ...(typeof i.active === 'boolean' ? { active: i.active } : {}) }, include: productInclude });
    await audit(db, a.id, 'product.updated', p.id, { betrag: p.amountMinor, aktiv: p.active });
    return toProduct(p);
  },
  async remove(a, id) { need(a, 'products.write'); const p = await myProduct(a, id); await db.product.update({ where: { id: p.id }, data: { deletedAt: new Date(), active: false } }); await audit(db, a.id, 'product.removed', p.id); },
};

// ---------------------------------------------------------------- Projekte
const slugify = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'projekt';
function projectData(i: Partial<ProjectInput>) {
  const methods = i.allowedMethods?.map(String);
  if (methods?.some((m) => !/^[a-z0-9]{2,30}$/.test(m)) || (methods && methods.length > 40)) throw new AppError('validation_error', 'Unbekannte Zahlungsart.', 400, { allowedMethods: 'Unbekannt' });
  return {
    ...(i.name !== undefined ? { name: text(i.name, 'name', { max: 80, label: 'Der Name' }) } : {}), ...(i.description !== undefined ? { description: optText(i.description, 'description', { max: 500, label: 'Die Beschreibung' }) ?? '' } : {}),
    ...(i.websiteUrl !== undefined ? { websiteUrl: webUrl(i.websiteUrl, 'websiteUrl', 'Die Website') } : {}), ...(i.supportEmail !== undefined ? { supportEmail: i.supportEmail ? email(i.supportEmail, 'supportEmail') : null } : {}),
    ...(i.logoUrl !== undefined ? { logoUrl: webUrl(i.logoUrl, 'logoUrl', 'Das Logo', true) } : {}), ...(i.primaryColor ? { primaryColor: color(i.primaryColor, 'primaryColor') } : {}), ...(i.accentColor ? { accentColor: color(i.accentColor, 'accentColor') } : {}),
    ...(i.successUrl !== undefined ? { successUrl: webUrl(i.successUrl, 'successUrl', 'Die Erfolgsadresse') } : {}), ...(i.cancelUrl !== undefined ? { cancelUrl: webUrl(i.cancelUrl, 'cancelUrl', 'Die Abbruchadresse') } : {}),
    ...(methods ? { allowedMethods: [...new Set(methods)] } : {}),
  };
}
async function toProjects(list: Project[], e: Env): Promise<ProjectRow[]> {
  const ids = list.map((p) => p.id), where = { projectId: { in: ids }, environment: e };
  if (!ids.length) return [];
  const [sum, pays, cust, keys] = await Promise.all([
    db.payment.groupBy({ by: ['projectId', 'currency'], where: { ...where, status: { in: SETTLED } }, _sum: { amountMinor: true, refundedMinor: true } }), db.payment.groupBy({ by: ['projectId'], where, _count: { _all: true } }),
    db.customer.groupBy({ by: ['projectId'], where: { ...where, deletedAt: null }, _count: { _all: true } }), db.apiKey.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, active: true, revokedAt: null }, _count: { _all: true } }),
  ]);
  const n = (rows: { projectId: string; _count: { _all: number } }[], id: string) => rows.find((r) => r.projectId === id)?._count._all ?? 0;
  return list.map((p) => ({
    id: p.id, slug: p.slug, name: p.name, description: p.description, websiteUrl: p.websiteUrl, supportEmail: p.supportEmail, logoUrl: p.logoUrl, primaryColor: p.primaryColor, accentColor: p.accentColor, successUrl: p.successUrl, cancelUrl: p.cancelUrl, allowedMethods: p.allowedMethods, active: p.active, isDemoData: p.isDemoData,
    stats: { paidMinor: Math.max(0, ...sum.filter((s) => s.projectId === p.id).map((s) => (s._sum.amountMinor ?? 0) - (s._sum.refundedMinor ?? 0))), payments: n(pays, p.id), customers: n(cust, p.id), apiKeys: n(keys, p.id) }, createdAt: p.createdAt.toISOString(),
  }));
}
export async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let k = 1; k < 50; k++) { const s = k === 1 ? base : `${base}-${k}`; if (!(await db.project.count({ where: { slug: s } }))) return s; }
  return `${base}-${randomId(6)}`;
}
export const projects: Services['projects'] = {
  async list(a, e) { need(a, 'projects.read'); return toProjects(await db.project.findMany({ where: { deletedAt: null, ...(a.projectIds ? { id: { in: a.projectIds } } : {}) }, orderBy: { createdAt: 'asc' } }), assertEnv(e)); },
  async get(a, id, e) { need(a, 'projects.read'); return (await toProjects([await liveProject(a, id)], assertEnv(e)))[0]!; },
  async create(a, i) {
    need(a, 'projects.write');
    const d = projectData({ ...i, name: i.name ?? '' });
    for (let k = 0; ; k++) {
      try {
        const p = await db.project.create({ data: { ...d, name: d.name!, slug: await uniqueSlug(d.name!), ...(a.projectIds ? { members: { create: { userId: a.id } } } : {}) } });
        await audit(db, a.id, 'project.created', p.id, { name: p.name });
        return (await toProjects([p], 'DEMO'))[0]!;
      } catch (e) { if (!isUnique(e) || k > 3) throw e; }
    }
  },
  async update(a, id, i) {
    need(a, 'projects.write');
    const before = await liveProject(a, id);
    const p = await db.project.update({ where: { id: before.id }, data: { ...projectData(i), ...(typeof i.active === 'boolean' ? { active: i.active } : {}) } });
    await audit(db, a.id, 'project.updated', p.id, { felder: Object.keys(i) });
    return (await toProjects([p], 'DEMO'))[0]!;
  },
  async remove(a, id) {
    need(a, 'projects.write');
    const p = await liveProject(a, id);
    if (await db.subscription.count({ where: { projectId: p.id, environment: { not: 'DEMO' }, status: { in: ['ACTIVE', 'PAST_DUE', 'PENDING'] } } })) throw conflict('has_subscriptions', 'Das Projekt hat noch laufende Abos. Kündige sie zuerst.');
    if (await db.payment.count({ where: { projectId: p.id, environment: { not: 'DEMO' }, status: { in: ['CREATED', 'PENDING', 'AUTHORIZED'] } } })) throw conflict('has_open_payments', 'Das Projekt hat noch offene Zahlungen. Warte, bis sie beendet sind.');
    const now = new Date();
    await db.$transaction(async (tx) => {
      await tx.project.update({ where: { id: p.id }, data: { deletedAt: now, active: false, slug: `${p.slug}-geloescht-${randomId(6)}` } });
      await tx.apiKey.updateMany({ where: { projectId: p.id }, data: { active: false, revokedAt: now } });
      await tx.webhookEndpoint.updateMany({ where: { projectId: p.id }, data: { active: false, deletedAt: now } });
      await tx.subscription.updateMany({ where: { projectId: p.id, environment: 'DEMO', status: { in: ['ACTIVE', 'PAST_DUE', 'PENDING'] } }, data: { status: 'CANCELED', canceledAt: now, nextPaymentAt: null } });
      await audit(tx, a.id, 'project.removed', p.id, { name: p.name });
    });
  },
};

// ---------------------------------------------------------------- API-Keys
export function newApiKey(e: Env) {
  const secret = `ayvo_${e.toLowerCase()}_${randomToken(32)}`;
  return { secret, data: { hash: sha256(secret), prefix: secret.slice(0, `ayvo_${e.toLowerCase()}_`.length + 4), last4: secret.slice(-4) } };
}
type KeyWithProject = Prisma.ApiKeyGetPayload<{ include: { project: typeof ref } }>;
const toKey = (k: KeyWithProject): ApiKeyRow => ({ id: k.id, project: k.project, name: k.name, display: `${k.prefix}…${k.last4}`, environment: k.environment, permissions: k.permissions, active: k.active, lastUsedAt: iso(k.lastUsedAt), expiresAt: iso(k.expiresAt), createdAt: k.createdAt.toISOString() });
async function myKey(a: Actor, id: string) {
  const k = await db.apiKey.findFirst({ where: { id: String(id), revokedAt: null }, include: { project: ref } });
  if (!k) throw notFound('API-Key');
  assertProject(a, k.projectId, 'API-Key');
  return k;
}
export const apiKeys: Services['apiKeys'] = {
  async list(a, projectId) { need(a, 'apikeys.read'); return (await db.apiKey.findMany({ where: { revokedAt: null, project: { deletedAt: null }, ...projectScope(a, projectId) }, include: { project: ref }, orderBy: { createdAt: 'desc' } })).map(toKey); },
  async create(a, i) {
    need(a, 'apikeys.write');
    const project = await liveProject(a, i.projectId), e = assertEnv(i.environment), permissions = subset(i.permissions, API_SCOPES, 'permissions', 'Rechte');
    const expiresAt = parseBound(i.expiresAt || undefined, true) ?? null;
    if (expiresAt && expiresAt <= new Date()) throw new AppError('validation_error', 'Das Ablaufdatum liegt in der Vergangenheit.', 400, { expiresAt: 'In der Vergangenheit' });
    const { secret, data } = newApiKey(e);
    const k = await db.apiKey.create({ data: { projectId: project.id, name: text(i.name, 'name', { max: 80, label: 'Der Name' }), environment: e, permissions, expiresAt, ...data }, include: { project: ref } });
    await audit(db, a.id, 'apikey.created', k.id, { environment: e, rechte: permissions });
    return { key: toKey(k), secret };
  },
  /** Der alte Wert gilt sofort nicht mehr */
  async rotate(a, id) {
    need(a, 'apikeys.write');
    const before = await myKey(a, id), { secret, data } = newApiKey(before.environment);
    const k = await db.apiKey.update({ where: { id: before.id }, data: { ...data, active: true, lastUsedAt: null }, include: { project: ref } });
    await audit(db, a.id, 'apikey.rotated', k.id);
    return { key: toKey(k), secret };
  },
  async setActive(a, id, active) { need(a, 'apikeys.write'); const k = await myKey(a, id); const n = await db.apiKey.update({ where: { id: k.id }, data: { active: !!active }, include: { project: ref } }); await audit(db, a.id, active ? 'apikey.enabled' : 'apikey.disabled', k.id); return toKey(n); },
  async remove(a, id) { need(a, 'apikeys.write'); const k = await myKey(a, id); await db.apiKey.update({ where: { id: k.id }, data: { active: false, revokedAt: new Date(), hash: `gelöscht:${k.id}` } }); await audit(db, a.id, 'apikey.removed', k.id); },
};

// ---------------------------------------------------------------- Webhooks
const newSecret = () => `whsec_${randomToken(32)}`;
export async function createEndpoint(i: { projectId: string; environment: Env; url: string; events: string[] }) {
  const events = subset(i.events, WEBHOOK_EVENTS, 'events', 'Ereignisse');
  const { url } = await checkUrl(String(i.url ?? '').trim());
  if ((await db.webhookEndpoint.count({ where: { projectId: i.projectId, environment: i.environment, deletedAt: null } })) >= 20) throw conflict('too_many_webhooks', 'Mehr als 20 Endpunkte je Projekt und Umgebung sind nicht möglich.');
  const secret = newSecret();
  const row = await db.webhookEndpoint.create({ data: { projectId: i.projectId, environment: assertEnv(i.environment), url: url.href, events, secretEnc: encrypt(secret, 'webhook') }, include: webhookInclude });
  return { row, secret };
}
async function myHook(a: Actor, id: string) {
  const w = await db.webhookEndpoint.findFirst({ where: { id: String(id), deletedAt: null }, include: webhookInclude });
  if (!w) throw notFound('Webhook');
  assertProject(a, w.projectId, 'Webhook');
  return w;
}
export const webhooks: Services['webhooks'] = {
  async list(a, e) { need(a, 'webhooks.read'); return (await db.webhookEndpoint.findMany({ where: { environment: assertEnv(e), deletedAt: null, ...projectScope(a) }, include: webhookInclude, orderBy: { createdAt: 'desc' } })).map(toWebhook); },
  async create(a, i) { need(a, 'webhooks.write'); await liveProject(a, i.projectId); const { row, secret } = await createEndpoint(i); await audit(db, a.id, 'webhook.created', row.id, { url: new URL(row.url).host }); return { webhook: toWebhook(row), secret }; },
  async update(a, id, i) {
    need(a, 'webhooks.write');
    const w = await myHook(a, id);
    const data = { ...(i.url !== undefined ? { url: (await checkUrl(i.url.trim())).url.href } : {}), ...(i.events ? { events: subset(i.events, WEBHOOK_EVENTS, 'events', 'Ereignisse') } : {}), ...(typeof i.active === 'boolean' ? { active: i.active } : {}) };
    const n = await db.webhookEndpoint.update({ where: { id: w.id }, data, include: webhookInclude });
    await audit(db, a.id, 'webhook.updated', w.id, { felder: Object.keys(data) });
    return toWebhook(n);
  },
  async rotateSecret(a, id) { need(a, 'webhooks.write'); const w = await myHook(a, id), secret = newSecret(); await db.webhookEndpoint.update({ where: { id: w.id }, data: { secretEnc: encrypt(secret, 'webhook') } }); await audit(db, a.id, 'webhook.secret_rotated', w.id); return { secret }; },
  async remove(a, id) { need(a, 'webhooks.write'); const w = await myHook(a, id); await db.webhookEndpoint.update({ where: { id: w.id }, data: { active: false, deletedAt: new Date() } }); await audit(db, a.id, 'webhook.removed', w.id); },
  async sendTest(a, id) {
    need(a, 'webhooks.write');
    const w = await myHook(a, id);
    if (!w.active) throw conflict('webhook_inactive', 'Der Endpunkt ist abgeschaltet.');
    const payload = buildPayload('webhook.test', w.environment, { test: true, message: 'Testereignis von Ayvo Payment' });
    const d = await db.webhookDelivery.create({ data: { endpointId: w.id, eventId: payload.id, eventType: 'webhook.test', payload, nextAttemptAt: new Date() } });
    await deliverNow(d.id);
    return toDelivery(await db.webhookDelivery.findUniqueOrThrow({ where: { id: d.id }, include: deliveryInclude }));
  },
  async deliveries(a, e, q) {
    need(a, 'webhooks.read');
    const s = search(q.q), p = paging(q), states = ['PENDING', 'DELIVERED', 'RETRYING', 'FAILED'] as const, status = states.find((x) => x === q.status);
    const where: Prisma.WebhookDeliveryWhereInput = { endpoint: { environment: assertEnv(e), ...projectScope(a, q.projectId) }, ...(status ? { status } : {}), ...(q.endpointId ? { endpointId: q.endpointId } : {}), ...(s ? { OR: [{ eventId: like(s) }, { eventType: like(s) }, { endpoint: { url: like(s) } }] } : {}) };
    const [rows, total] = await Promise.all([db.webhookDelivery.findMany({ where, include: deliveryInclude, orderBy: order(q, ['createdAt', 'status', 'eventType', 'attempts'], 'createdAt'), skip: p.skip, take: p.take }), db.webhookDelivery.count({ where })]);
    return { items: rows.map(toDelivery), total, page: p.page, pageSize: p.pageSize };
  },
  async retry(a, deliveryId) {
    need(a, 'webhooks.write');
    const d = await db.webhookDelivery.findUnique({ where: { id: String(deliveryId) }, include: { endpoint: true } });
    if (!d) throw notFound('Zustellung');
    assertProject(a, d.endpoint.projectId, 'Zustellung');
    if (d.endpoint.deletedAt || !d.endpoint.active) throw conflict('webhook_inactive', 'Der Endpunkt ist abgeschaltet.');
    await db.webhookDelivery.update({ where: { id: d.id }, data: { status: 'PENDING', nextAttemptAt: new Date() } });
    await deliverNow(d.id);
    await audit(db, a.id, 'webhook.retried', d.id);
    return toDelivery(await db.webhookDelivery.findUniqueOrThrow({ where: { id: d.id }, include: deliveryInclude }));
  },
};
