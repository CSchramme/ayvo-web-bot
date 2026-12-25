import type { Env, PaymentStatus, SubscriptionStatus } from '../contract';

export type Money = { amountMinor: number; currency: string };
export type ProviderPayment = {
  id: string; status: PaymentStatus; method: string | null; checkoutUrl: string | null; cancelable: boolean; failureReason: string | null;
  paidAt: Date | null; amount: Money; refundedMinor: number; chargedBackMinor: number;
  /** interne Zahlungsnummer aus den Metadaten */
  internalId: string | null; subscriptionId: string | null; customerId: string | null; environment: Env;
};
export type ProviderRefund = { id: string; status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; amountMinor: number; internalId: string | null };
export type ProviderMethod = { id: string; label: string };
export type ProviderCustomer = { id: string; name: string | null; email: string | null };
export type ProviderSubscription = { id: string; status: SubscriptionStatus; nextPaymentAt: Date | null };
export type CreatePaymentInput = Money & {
  internalId: string; description: string; redirectUrl: string; cancelUrl?: string; webhookUrl?: string; method?: string; allowedMethods?: string[];
  /** first: erste Zahlung eines Abos, richtet das Mandat ein */
  sequence?: 'oneoff' | 'first'; customerId?: string; idempotencyKey: string;
};

/** Alles, was mit Geld zu tun hat, läuft über diese Schnittstelle. Die übrige Anwendung kennt kein Mollie. */
export interface PaymentProvider {
  readonly name: 'DEMO' | 'MOLLIE';
  readonly environment: Env;
  createPayment(i: CreatePaymentInput): Promise<ProviderPayment>;
  getPayment(id: string): Promise<ProviderPayment>;
  cancelPayment(id: string): Promise<ProviderPayment>;
  refundPayment(i: Money & { paymentId: string; internalId: string; description?: string; idempotencyKey: string }): Promise<ProviderRefund>;
  listRefunds(paymentId: string): Promise<ProviderRefund[]>;
  getPaymentMethods(i?: Partial<Money> & { sequence?: 'oneoff' | 'first' }): Promise<ProviderMethod[]>;
  createCustomer(i: { name?: string | null; email: string; internalId: string; idempotencyKey: string }): Promise<ProviderCustomer>;
  getCustomer(id: string): Promise<ProviderCustomer>;
  /** gültiges Mandat für Abbuchungen vorhanden? */
  hasMandate(customerId: string): Promise<boolean>;
  createSubscription(i: Money & { customerId: string; interval: string; description: string; startDate: Date; webhookUrl?: string; internalId: string; idempotencyKey: string }): Promise<ProviderSubscription>;
  cancelSubscription(customerId: string, id: string): Promise<ProviderSubscription>;
  getSubscription(customerId: string, id: string): Promise<ProviderSubscription>;
}

/**
 * Fehler eines Anbieters. uncertain: Es ist offen, ob die Anfrage gewirkt hat (Zeitüberschreitung, 5xx).
 * Dann wird nichts zurückgebucht, sondern später mit demselben Idempotenz-Schlüssel abgeglichen.
 */
export class ProviderError extends Error {
  readonly name = 'ProviderError';
  constructor(message: string, readonly kind: 'auth' | 'not_found' | 'rejected' | 'unavailable', readonly uncertain = false, readonly detail?: string) { super(message); }
}
