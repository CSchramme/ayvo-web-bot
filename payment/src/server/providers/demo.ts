import { randomId } from '../crypto';
import { db } from '../db';
import { PAYMENT_METHODS } from '../methods';
import { addInterval } from '../time';
import { ProviderError, type CreatePaymentInput, type PaymentProvider, type ProviderPayment } from './types';

/**
 * Eigener Anbieter für DEMO. Er kennt keine Netzadresse und kann deshalb nie etwas Echtes auslösen.
 * Seine Zahlungen stehen in unserer Datenbank, das Ergebnis wählt man auf der Bezahlseite.
 */
export class DemoPaymentProvider implements PaymentProvider {
  readonly name = 'DEMO' as const;
  readonly environment = 'DEMO' as const;
  async createPayment(i: CreatePaymentInput): Promise<ProviderPayment> {
    return { id: `demo_tr_${randomId(16)}`, status: 'CREATED', method: i.method ?? null, checkoutUrl: null, cancelable: true, failureReason: null, paidAt: null, amount: { amountMinor: i.amountMinor, currency: i.currency }, refundedMinor: 0, chargedBackMinor: 0, internalId: i.internalId, subscriptionId: null, customerId: i.customerId ?? null, environment: 'DEMO' };
  }
  async getPayment(id: string): Promise<ProviderPayment> {
    const p = await db.payment.findFirst({ where: { provider: 'DEMO', environment: 'DEMO', providerPaymentId: id } });
    if (!p) throw new ProviderError('Demo-Zahlung nicht gefunden.', 'not_found');
    return { id, status: p.status, method: p.method, checkoutUrl: null, cancelable: true, failureReason: p.failureReason, paidAt: p.paidAt, amount: { amountMinor: p.amountMinor, currency: p.currency }, refundedMinor: p.refundedMinor, chargedBackMinor: 0, internalId: p.id, subscriptionId: null, customerId: p.customerId, environment: 'DEMO' };
  }
  async cancelPayment(id: string) { return { ...(await this.getPayment(id)), status: 'CANCELED' as const, cancelable: false }; }
  async refundPayment(i: { amountMinor: number; internalId: string }) { return { id: `demo_re_${randomId(16)}`, status: 'SUCCEEDED' as const, amountMinor: i.amountMinor, internalId: i.internalId }; }
  async listRefunds() { return []; }
  async getPaymentMethods(i: { sequence?: 'oneoff' | 'first' } = {}) {
    const recurring = ['creditcard', 'paypal', 'directdebit'];
    return PAYMENT_METHODS.filter((m) => i.sequence !== 'first' || recurring.includes(m.id)).map((m) => ({ ...m }));
  }
  async createCustomer(i: { name?: string | null; email: string }) { return { id: `demo_cst_${randomId(16)}`, name: i.name ?? null, email: i.email }; }
  async getCustomer(id: string) { return { id, name: null, email: null }; }
  async hasMandate() { return true; }
  async createSubscription(i: { startDate: Date }) { return { id: `demo_sub_${randomId(16)}`, status: 'ACTIVE' as const, nextPaymentAt: i.startDate }; }
  async cancelSubscription(_customer: string, id: string) { return { id, status: 'CANCELED' as const, nextPaymentAt: null }; }
  async getSubscription(_customer: string, id: string) {
    const s = await db.subscription.findFirst({ where: { provider: 'DEMO', providerSubscriptionId: id } });
    if (!s) throw new ProviderError('Demo-Abo nicht gefunden.', 'not_found');
    return { id, status: s.status, nextPaymentAt: s.nextPaymentAt ?? addInterval(new Date(), s.interval) };
  }
}
