import type { Payment, Project, Refund, Subscription, Customer } from '@/generated/prisma/client';
import type { PaymentStatus, SubscriptionStatus } from '../contract';
import { env } from '../env';
import { formatValue } from '../money';

// Form nach außen (REST und Webhooks). Eine angelegte, noch offene Zahlung heißt außen "pending".
export const outStatus = (s: PaymentStatus) => (s === 'CREATED' ? 'pending' : s.toLowerCase());
export const checkoutUrl = (token: string) => `${env().APP_URL}/checkout/${token}`;
const amount = (minor: number, currency: string) => ({ currency, value: formatValue(minor) });

export function publicPayment(p: Payment & { project: Pick<Project, 'slug'> }) {
  return {
    paymentId: p.id, environment: p.environment.toLowerCase(), livemode: p.environment === 'LIVE', projectId: p.project.slug, orderId: p.orderId, status: outStatus(p.status),
    amount: amount(p.amountMinor, p.currency), amountRefunded: amount(p.refundedMinor, p.currency), description: p.description, method: p.method, customerId: p.customerId, productId: p.productId, subscriptionId: p.subscriptionId,
    failureReason: p.failureReason, metadata: p.metadata ?? null, returnUrl: p.returnUrl, checkoutUrl: ['CREATED', 'PENDING', 'AUTHORIZED'].includes(p.status) ? checkoutUrl(p.checkoutToken) : null,
    createdAt: p.createdAt.toISOString(), paidAt: p.paidAt?.toISOString() ?? null, expiresAt: p.expiresAt?.toISOString() ?? null,
  };
}
export const publicRefund = (r: Refund) => ({ refundId: r.id, paymentId: r.paymentId, status: r.status.toLowerCase(), amount: amount(r.amountMinor, r.currency), reason: r.reason, createdAt: r.createdAt.toISOString() });
export function publicSubscription(s: Subscription & { project: Pick<Project, 'slug'> }) {
  return {
    subscriptionId: s.id, environment: s.environment.toLowerCase(), livemode: s.environment === 'LIVE', projectId: s.project.slug, customerId: s.customerId, productId: s.productId, status: (s.status as SubscriptionStatus).toLowerCase(),
    amount: amount(s.amountMinor, s.currency), interval: s.interval, description: s.description, nextPaymentAt: s.nextPaymentAt?.toISOString() ?? null, createdAt: s.createdAt.toISOString(), canceledAt: s.canceledAt?.toISOString() ?? null,
  };
}
export function publicCustomer(c: Customer & { project: Pick<Project, 'slug'> }) {
  return { customerId: c.id, environment: c.environment.toLowerCase(), livemode: c.environment === 'LIVE', projectId: c.project.slug, email: c.email, name: c.name, phone: c.phone, company: c.company, metadata: c.metadata ?? null, createdAt: c.createdAt.toISOString() };
}
export function publicProject(p: Project) {
  return { projectId: p.slug, id: p.id, name: p.name, description: p.description, websiteUrl: p.websiteUrl, active: p.active, createdAt: p.createdAt.toISOString() };
}
