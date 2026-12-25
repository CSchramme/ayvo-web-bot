import type { Customer, Payment, Prisma, Product, Refund, Subscription, WebhookDelivery, WebhookEndpoint } from '@/generated/prisma/client';
import type { CustomerRow, DeliveryRow, PaymentRow, ProductRow, RefundRow, SubscriptionRow, WebhookRow } from '../contract';
import { db } from '../db';
import { SETTLED } from '../states';

export const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
export const ref = { select: { id: true, name: true } } as const;
export const paymentInclude = { project: ref, customer: { select: { id: true, name: true, email: true } } } as const satisfies Prisma.PaymentInclude;
type R = { id: string; name: string };
type C = { id: string; name: string | null; email: string };

export const toPayment = (p: Payment & { project: R; customer: C | null }): PaymentRow => ({
  id: p.id, environment: p.environment, provider: p.provider, providerPaymentId: p.providerPaymentId, project: p.project, customer: p.customer, description: p.description, orderId: p.orderId, amountMinor: p.amountMinor, refundedMinor: p.refundedMinor,
  currency: p.currency, method: p.method, status: p.status, isDemoData: p.isDemoData, createdAt: p.createdAt.toISOString(), paidAt: iso(p.paidAt),
});
/** Name der auslösenden Person, bei der API der Schlüsselname */
export async function creators(ids: (string | null)[]): Promise<Map<string, string>> {
  const all = [...new Set(ids.filter((x): x is string => !!x))], keys = all.filter((x) => x.startsWith('api:')).map((x) => x.slice(4)), people = all.filter((x) => !x.startsWith('api:'));
  const [u, k] = await Promise.all([people.length ? db.user.findMany({ where: { id: { in: people } }, select: { id: true, name: true } }) : [], keys.length ? db.apiKey.findMany({ where: { id: { in: keys } }, select: { id: true, name: true } }) : []]);
  return new Map([...u.map((x) => [x.id, x.name] as const), ...k.map((x) => [`api:${x.id}`, `API: ${x.name}`] as const)]);
}
export const toRefund = (r: Refund & { payment: { project: R } }, names: Map<string, string>): RefundRow => ({ id: r.id, paymentId: r.paymentId, environment: r.environment, project: r.payment.project, amountMinor: r.amountMinor, currency: r.currency, reason: r.reason, status: r.status, createdBy: r.createdById ? (names.get(r.createdById) ?? (r.createdById.startsWith('api:') ? 'API' : 'Entfernt')) : null, createdAt: r.createdAt.toISOString() });

export async function toCustomers(list: (Customer & { project: R })[]): Promise<CustomerRow[]> {
  const sums = list.length ? await db.payment.groupBy({ by: ['customerId', 'currency', 'status'], where: { customerId: { in: list.map((c) => c.id) } }, _count: { _all: true }, _sum: { amountMinor: true, refundedMinor: true } }) : [];
  return list.map((c) => {
    const mine = sums.filter((s) => s.customerId === c.id), paid = new Map<string, number>();
    for (const s of mine) if (SETTLED.includes(s.status)) paid.set(s.currency, (paid.get(s.currency) ?? 0) + (s._sum.amountMinor ?? 0) - (s._sum.refundedMinor ?? 0));
    const [currency, paidMinor] = [...paid].sort((a, b) => b[1] - a[1])[0] ?? [mine[0]?.currency ?? 'EUR', 0];
    return { id: c.id, environment: c.environment, project: c.project, email: c.email, name: c.name, phone: c.phone, company: c.company, paymentCount: mine.reduce((n, s) => n + s._count._all, 0), paidMinor, currency, deleted: !!c.deletedAt, createdAt: c.createdAt.toISOString() };
  });
}
export const subscriptionInclude = { project: ref, customer: { select: { id: true, name: true, email: true } }, product: ref } as const satisfies Prisma.SubscriptionInclude;
export const toSubscription = (s: Subscription & { project: R; customer: C; product: R | null }): SubscriptionRow => ({ id: s.id, environment: s.environment, project: s.project, customer: s.customer, product: s.product, description: s.description, amountMinor: s.amountMinor, currency: s.currency, interval: s.interval, status: s.status, failedPayments: s.failedPayments, nextPaymentAt: iso(s.nextPaymentAt), createdAt: s.createdAt.toISOString(), canceledAt: iso(s.canceledAt) });
export const productInclude = { project: ref, _count: { select: { payments: true } } } as const satisfies Prisma.ProductInclude;
export const toProduct = (p: Product & { project: R; _count: { payments: number } }): ProductRow => ({ id: p.id, project: p.project, name: p.name, description: p.description, type: p.type, amountMinor: p.amountMinor, currency: p.currency, interval: p.interval, active: p.active, paymentCount: p._count.payments, createdAt: p.createdAt.toISOString() });
export const webhookInclude = { project: ref, deliveries: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, createdAt: true, deliveredAt: true } } } as const satisfies Prisma.WebhookEndpointInclude;
export const toWebhook = (w: WebhookEndpoint & { project: R; deliveries: { status: string; createdAt: Date; deliveredAt: Date | null }[] }): WebhookRow => ({ id: w.id, project: w.project, environment: w.environment, url: w.url, events: w.events, active: w.active, lastDelivery: w.deliveries[0] ? { status: w.deliveries[0].status, at: (w.deliveries[0].deliveredAt ?? w.deliveries[0].createdAt).toISOString() } : null, createdAt: w.createdAt.toISOString() });
export const deliveryInclude = { endpoint: { select: { url: true, project: ref } } } as const satisfies Prisma.WebhookDeliveryInclude;
export const toDelivery = (d: WebhookDelivery & { endpoint: { url: string; project: R } }): DeliveryRow => ({ id: d.id, endpointId: d.endpointId, url: d.endpoint.url, project: d.endpoint.project, eventId: d.eventId, eventType: d.eventType, status: d.status, attempts: d.attempts, responseStatus: d.responseStatus, responseMs: d.responseMs, error: d.error, nextAttemptAt: iso(d.nextAttemptAt), createdAt: d.createdAt.toISOString(), payload: d.payload });
