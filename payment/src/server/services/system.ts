import { Prisma } from '@/generated/prisma/client';
import { dateRange, like, need, order, paging, projectScope, search as term } from '../access';
import type { Check, HealthState, NotificationRow, Overview, Services } from '../contract';
import { db } from '../db';
import { AppError } from '../errors';
import { formatMoney } from '../money';
import { SETTLED } from '../states';
import { berlinDay, DAY, MIN, nextDay, parseBound, ZONE } from '../time';
import { provider } from './provider';
import { iso, paymentInclude, ref, toPayment } from './rows';

const n = (v: unknown) => Number(v ?? 0);

export const overview: Services['overview'] = {
  async get(a, i) {
    need(a, 'overview.read');
    const from = parseBound(i.from, false), to = parseBound(i.to, true);
    if (!from || !to || from > to) throw new AppError('invalid_range', 'Der Zeitraum ist ungültig.');
    if (to.getTime() - from.getTime() > 3 * 366 * DAY) throw new AppError('invalid_range', 'Der Zeitraum darf höchstens drei Jahre umfassen.');
    const before = new Date(from.getTime() - (to.getTime() - from.getTime()) - 1), scope = { environment: i.env, ...projectScope(a, i.projectId) };
    const ids = i.projectId ? (a.projectIds && !a.projectIds.includes(i.projectId) ? [] : [i.projectId]) : a.projectIds;
    const inScope = ids === null ? Prisma.empty : ids.length ? Prisma.sql`AND "projectId" IN (${Prisma.join(ids)})` : Prisma.sql`AND false`;
    const created = { ...scope, createdAt: { gte: from, lte: to } }, paidIn = { ...scope, status: { in: SETTLED }, paidAt: { gte: from, lte: to } };
    // Beträge verschiedener Währungen werden nie addiert: gezeigt wird die mit dem meisten Umsatz
    const top = await db.payment.groupBy({ by: ['currency'], where: paidIn, _sum: { amountMinor: true }, orderBy: { _sum: { amountMinor: 'desc' } }, take: 1 });
    const currency = top[0]?.currency ?? (await db.payment.findFirst({ where: scope, orderBy: { createdAt: 'desc' }, select: { currency: true } }))?.currency ?? 'EUR';
    const [now, prev, refunded, states, subs, people, days, byProject, byMethod, latest] = await Promise.all([
      db.payment.aggregate({ where: { ...paidIn, currency }, _sum: { amountMinor: true }, _count: { _all: true } }),
      db.payment.aggregate({ where: { ...scope, currency, status: { in: SETTLED }, paidAt: { gte: before, lt: from } }, _sum: { amountMinor: true } }),
      db.refund.aggregate({ where: { environment: i.env, currency, status: { not: 'FAILED' }, createdAt: { gte: from, lte: to }, payment: projectScope(a, i.projectId) }, _sum: { amountMinor: true } }),
      db.payment.groupBy({ by: ['status'], where: created, _count: { _all: true } }),
      db.subscription.count({ where: { ...scope, status: { in: ['ACTIVE', 'PAST_DUE'] } } }),
      db.payment.findMany({ where: { ...created, customerId: { not: null } }, distinct: ['customerId'], select: { customerId: true } }),
      db.$queryRaw<{ day: string; sum: bigint; count: bigint }[]>`SELECT to_char("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE ${ZONE}, 'YYYY-MM-DD') AS day, sum("amountMinor") AS sum, count(*) AS count FROM "Payment" WHERE "environment" = ${i.env}::"Environment" AND "currency" = ${currency} AND "status" IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED') AND "paidAt" >= ${from}::timestamp AND "paidAt" <= ${to}::timestamp ${inScope} GROUP BY 1`,
      db.payment.groupBy({ by: ['projectId'], where: { ...paidIn, currency }, _sum: { amountMinor: true }, _count: { _all: true } }),
      db.payment.groupBy({ by: ['method'], where: { ...paidIn, currency }, _sum: { amountMinor: true }, _count: { _all: true } }),
      db.payment.findMany({ where: scope, include: paymentInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 8 }),
    ]);
    const count = (...s: string[]) => states.filter((x) => s.includes(x.status)).reduce((t, x) => t + x._count._all, 0);
    const paid = count(...SETTLED), failed = count('FAILED'), ended = paid + failed + count('CANCELED', 'EXPIRED'), sum = n(now._sum.amountMinor);
    const map = new Map(days.map((d) => [d.day, d])), series: Overview['series'] = [];
    for (let d = berlinDay(from); d <= berlinDay(to); d = nextDay(d)) series.push({ date: d, revenueMinor: n(map.get(d)?.sum), count: n(map.get(d)?.count) });
    const names = new Map((await db.project.findMany({ where: { id: { in: byProject.map((p) => p.projectId) } }, select: { id: true, name: true } })).map((p) => [p.id, p]));
    return {
      environment: i.env, range: { from: from.toISOString(), to: to.toISOString() }, currency, revenueMinor: sum, previousRevenueMinor: n(prev._sum.amountMinor), refundedMinor: n(refunded._sum.amountMinor), payments: states.reduce((t, x) => t + x._count._all, 0), paid, failed, open: count('CREATED', 'PENDING', 'AUTHORIZED'),
      successRate: ended ? paid / ended : null, averageMinor: now._count._all ? Math.round(sum / now._count._all) : 0, activeSubscriptions: subs, customers: people.length, series,
      byProject: byProject.map((p) => ({ project: names.get(p.projectId) ?? { id: p.projectId, name: 'Unbekannt' }, revenueMinor: n(p._sum.amountMinor), count: p._count._all })).sort((x, y) => y.revenueMinor - x.revenueMinor),
      byMethod: byMethod.map((m) => ({ method: m.method ?? 'unbekannt', revenueMinor: n(m._sum.amountMinor), count: m._count._all })).sort((x, y) => y.revenueMinor - x.revenueMinor), latest: latest.map(toPayment),
    };
  },
};

export const logs: Services['logs'] = {
  async requests(a, q) {
    need(a, 'logs.read');
    const s = term(q.q), p = paging(q);
    // Anfragen ohne gültigen Key haben kein Projekt, die sehen nur Personen mit Zugriff auf alles
    const where: Prisma.ApiRequestLogWhereInput = { ...projectScope(a, q.projectId), ...dateRange(q), ...(q.env ? { environment: q.env } : {}), ...(q.status === 'ok' ? { status: { lt: 400 } } : q.status === 'error' ? { status: { gte: 400 } } : {}), ...(s ? { OR: [{ path: like(s) }, { errorCode: like(s) }, { method: like(s) }] } : {}) };
    const [rows, total] = await Promise.all([db.apiRequestLog.findMany({ where, include: { project: ref, apiKey: { select: { prefix: true, last4: true } } }, orderBy: order(q, ['createdAt', 'status', 'durationMs', 'path'], 'createdAt'), skip: p.skip, take: p.take }), db.apiRequestLog.count({ where })]);
    return { items: rows.map((r) => ({ id: r.id, project: r.project, keyDisplay: r.apiKey ? `${r.apiKey.prefix}…${r.apiKey.last4}` : null, environment: r.environment, method: r.method, path: r.path, status: r.status, durationMs: r.durationMs, errorCode: r.errorCode, createdAt: r.createdAt.toISOString() })), total, page: p.page, pageSize: p.pageSize };
  },
  async audit(a, q) {
    need(a, 'audit.read');
    const s = term(q.q), p = paging(q);
    const where: Prisma.AuditLogWhereInput = { ...dateRange(q), ...(s ? { OR: [{ action: like(s) }, { target: like(s) }, { user: { is: { name: like(s) } } }] } : {}) };
    const [rows, total] = await Promise.all([db.auditLog.findMany({ where, include: { user: { select: { name: true } } }, orderBy: order(q, ['createdAt', 'action'], 'createdAt'), skip: p.skip, take: p.take }), db.auditLog.count({ where })]);
    return { items: rows.map((r) => ({ id: r.id, user: r.user?.name ?? null, action: r.action, target: r.target, details: r.details, createdAt: r.createdAt.toISOString() })), total, page: p.page, pageSize: p.pageSize };
  },
};

export async function databaseCheck(): Promise<Check> {
  const t = performance.now();
  try { await db.$queryRaw`SELECT 1`; const ms = Math.round(performance.now() - t); return ms > 500 ? { state: 'warn', detail: `Antwortet langsam (${ms} ms)` } : { state: 'ok', detail: `Antwortet in ${ms} ms` }; } catch { return { state: 'down', detail: 'Nicht erreichbar' }; }
}
export const monitoring: Services['monitoring'] = {
  async state(): Promise<HealthState> {
    const database = await databaseCheck();
    if (database.state === 'down') {
      const off: Check = { state: 'off', detail: 'Ohne Datenbank nicht prüfbar' };
      return { api: { state: 'down', detail: 'Datenbank fehlt' }, database, provider: { ...off, mode: 'DEMO' }, webhooks: { ...off, pending: 0, failed24h: 0 }, jobs: { ...off, lastRunAt: null }, latencyMs: null, requests24h: 0, errors24h: 0, events: [] };
    }
    const day = new Date(Date.now() - DAY), real = { isDemoData: false, createdAt: { gte: day } };
    const [ps, pending, failed, jobs, reqs, errs, lat, events] = await Promise.all([
      provider.state(), db.webhookDelivery.count({ where: { status: { in: ['PENDING', 'RETRYING'] } } }), db.webhookDelivery.count({ where: { status: 'FAILED', createdAt: { gte: day } } }), db.jobState.findMany(),
      db.apiRequestLog.count({ where: real }), db.apiRequestLog.count({ where: { ...real, status: { gte: 500 } } }),
      db.$queryRaw<{ p50: number | null; p95: number | null }[]>`SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY "durationMs") AS p50, percentile_cont(0.95) WITHIN GROUP (ORDER BY "durationMs") AS p95 FROM "ApiRequestLog" WHERE NOT "isDemoData" AND "createdAt" >= ${day}::timestamp`,
      db.systemEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
    ]);
    const last = jobs.map((j) => j.lastRunAt).filter((d): d is Date => !!d).sort((x, y) => y.getTime() - x.getTime())[0] ?? null, broken = jobs.filter((j) => j.lastError);
    const jobState: Check = !last ? { state: 'warn', detail: 'Noch nicht gelaufen' } : Date.now() - last.getTime() > 5 * MIN ? { state: 'down', detail: 'Seit über fünf Minuten nicht gelaufen' } : broken.length ? { state: 'warn', detail: `Fehler in: ${broken.map((b) => b.name).join(', ')}` } : { state: 'ok', detail: `${jobs.length} Aufgaben laufen` };
    return {
      api: errs > 0 && errs / Math.max(1, reqs) > 0.05 ? { state: 'warn', detail: `${errs} Serverfehler in 24 Stunden` } : { state: 'ok', detail: 'Nimmt Anfragen an' }, database,
      provider: ps.mode === 'DEMO' ? { mode: 'DEMO', state: 'ok', detail: 'Demo-Anbieter, keine echte Verbindung nötig' } : { mode: ps.mode, state: ps.healthy ? 'ok' : 'down', detail: ps.error ?? `Mollie verbunden (${ps.mode})` },
      webhooks: { pending, failed24h: failed, ...(failed ? { state: 'warn' as const, detail: `${failed} in 24 Stunden nicht zustellbar` } : { state: 'ok' as const, detail: pending ? `${pending} warten auf Zustellung` : 'Alles zugestellt' }) },
      jobs: { ...jobState, lastRunAt: iso(last) }, latencyMs: lat[0]?.p50 != null ? { p50: Math.round(n(lat[0].p50)), p95: Math.round(n(lat[0].p95)) } : null, requests24h: reqs, errors24h: errs,
      events: events.map((e) => ({ at: e.createdAt.toISOString(), level: e.level as 'info' | 'warn' | 'error', text: e.text })),
    };
  },
};

export const notifications: Services['notifications'] = {
  async list(a) {
    const [rows, unread] = await Promise.all([db.notification.findMany({ where: { userId: a.id }, orderBy: { createdAt: 'desc' }, take: 30 }), db.notification.count({ where: { userId: a.id, readAt: null } })]);
    return { unread, items: rows.map((r) => ({ id: r.id, kind: r.kind as NotificationRow['kind'], title: r.title, body: r.body, href: r.href, read: !!r.readAt, createdAt: r.createdAt.toISOString() })) };
  },
  async markRead(a, id) { await db.notification.updateMany({ where: { userId: a.id, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } }); },
};

export const search: Services['search'] = {
  async all(a, e, raw) {
    const s = term(raw);
    if (!s || s.length < 2) return [];
    const scope = { environment: e, ...projectScope(a) }, can = (p: Parameters<typeof need>[1]) => a.permissions.includes(p), latest = { orderBy: { createdAt: 'desc' as const }, take: 5 };
    const [pay, cus, pro, sub, prod] = await Promise.all([
      can('payments.read') ? db.payment.findMany({ where: { ...scope, OR: [{ id: like(s) }, { orderId: like(s) }, { providerPaymentId: like(s) }, { description: like(s) }, { customer: { is: { email: like(s) } } }] }, include: paymentInclude, ...latest }) : [],
      can('customers.read') ? db.customer.findMany({ where: { ...scope, deletedAt: null, OR: [{ id: like(s) }, { email: like(s) }, { name: like(s) }, { company: like(s) }] }, include: { project: ref }, ...latest }) : [],
      can('projects.read') ? db.project.findMany({ where: { deletedAt: null, ...(a.projectIds ? { id: { in: a.projectIds } } : {}), OR: [{ name: like(s) }, { slug: like(s) }] }, ...latest }) : [],
      can('subscriptions.read') ? db.subscription.findMany({ where: { ...scope, OR: [{ id: like(s) }, { description: like(s) }, { customer: { is: { email: like(s) } } }] }, include: { customer: true }, ...latest }) : [],
      can('products.read') ? db.product.findMany({ where: { deletedAt: null, ...projectScope(a), OR: [{ id: like(s) }, { name: like(s) }] }, include: { project: ref }, ...latest }) : [],
    ]);
    return [
      ...pay.map((p) => ({ type: 'payment' as const, id: p.id, title: p.description, subtitle: `${formatMoney(p.amountMinor, p.currency)}, ${p.project.name}`, href: `/payments/${p.id}` })), ...cus.map((c) => ({ type: 'customer' as const, id: c.id, title: c.name ?? c.email, subtitle: `${c.email}, ${c.project.name}`, href: `/customers/${c.id}` })),
      ...pro.map((p) => ({ type: 'project' as const, id: p.id, title: p.name, subtitle: p.slug, href: `/projects/${p.id}` })), ...sub.map((x) => ({ type: 'subscription' as const, id: x.id, title: x.description, subtitle: x.customer.name ?? x.customer.email, href: `/subscriptions/${x.id}` })),
      ...prod.map((p) => ({ type: 'product' as const, id: p.id, title: p.name, subtitle: `${formatMoney(p.amountMinor, p.currency)}, ${p.project.name}`, href: `/products?q=${encodeURIComponent(p.name)}` })),
    ];
  },
};
