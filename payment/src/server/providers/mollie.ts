// Einzige Datei, die das Mollie-SDK kennt.
import { Client } from 'mollie-api-typescript';
import { ClientError, ConnectionError, HTTPClientError, RequestAbortedError, RequestTimeoutError, ResponseValidationError } from 'mollie-api-typescript/models/errors';
import { MethodEnum } from 'mollie-api-typescript/models';
import type { Env, PaymentStatus, SubscriptionStatus } from '../contract';
import { formatValue } from '../money';
import { berlinDay } from '../time';
import { ProviderError, type CreatePaymentInput, type PaymentProvider, type ProviderPayment, type ProviderRefund, type ProviderSubscription } from './types';

const STATUS: Record<string, PaymentStatus> = { open: 'CREATED', pending: 'PENDING', authorized: 'AUTHORIZED', paid: 'PAID', canceled: 'CANCELED', expired: 'EXPIRED', failed: 'FAILED' };
const SUB: Record<string, SubscriptionStatus> = { pending: 'PENDING', active: 'ACTIVE', suspended: 'PAST_DUE', canceled: 'CANCELED', completed: 'COMPLETED' };
const REASONS: Record<string, string> = {
  insufficient_funds: 'Nicht genug Guthaben auf dem Konto', card_declined: 'Die Karte wurde abgelehnt', card_expired: 'Die Karte ist abgelaufen', invalid_card_number: 'Die Kartennummer ist ungültig', invalid_cvv: 'Die Prüfziffer ist falsch',
  authentication_failed: 'Die Bestätigung bei der Bank ist fehlgeschlagen', possible_fraud: 'Aus Sicherheitsgründen abgelehnt', refused_by_issuer: 'Die Bank hat die Zahlung abgelehnt', invalid_card_holder_name: 'Der Karteninhaber stimmt nicht', inactive_card: 'Die Karte ist nicht aktiv',
};
type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const known = new Set<string>(Object.values(MethodEnum));
const minor = (v: unknown) => { const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String((v as Raw | undefined)?.value ?? '')); return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'))) : null; };
const date = (v: unknown) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : new Date(t); };
const metaId = (m: unknown, key: string) => { const v = (m as Raw | null | undefined)?.[key]; return typeof v === 'string' ? v : null; };

export class MolliePaymentProvider implements PaymentProvider {
  readonly name = 'MOLLIE' as const;
  readonly environment: Env;
  private readonly sdk: Client;
  constructor(apiKey: string, serverURL?: string) {
    this.environment = apiKey.startsWith('live_') ? 'LIVE' : 'TEST';
    this.sdk = new Client({ security: { apiKey }, timeoutMs: 15_000, retryConfig: { strategy: 'none' }, customUserAgent: 'AyvoPayment/1.0', ...(serverURL ? { serverURL } : {}) });
  }

  /**
   * Übersetzt SDK-Fehler. write: Bei einem schreibenden Aufruf ist nach einer Zeitüberschreitung offen, ob er gewirkt hat.
   * Passt nur das Antwortformat nicht mehr zum SDK, wird die Rohantwort benutzt: Ein bezahlter Betrag darf nicht an einem neuen Feld scheitern.
   */
  private async call(run: () => Promise<unknown>, write = false): Promise<Raw> {
    try { return ((await run()) ?? {}) as Raw; } catch (e) {
      if (e instanceof ResponseValidationError && e.statusCode < 300 && e.rawValue && typeof e.rawValue === 'object') return e.rawValue as Raw;
      if (e instanceof RequestTimeoutError || e instanceof RequestAbortedError) throw new ProviderError('Mollie hat nicht rechtzeitig geantwortet.', 'unavailable', write);
      if (e instanceof ConnectionError) throw new ProviderError('Mollie ist gerade nicht erreichbar.', 'unavailable', write);
      if (e instanceof ClientError) {
        const s = e.statusCode;
        let detail: string | undefined;
        try { const b = JSON.parse(e.body); detail = typeof b.detail === 'string' ? b.detail.slice(0, 300) : undefined; } catch { /* kein JSON */ }
        if (s === 401 || s === 403) throw new ProviderError('Mollie hat den API-Key abgelehnt.', 'auth', false, detail);
        if (s === 404 || s === 410) throw new ProviderError('Bei Mollie nicht gefunden.', 'not_found', false, detail);
        if (s === 429) throw new ProviderError('Mollie nimmt gerade keine weiteren Anfragen an.', 'unavailable', false, detail);
        if (s >= 500 || s < 300) throw new ProviderError('Mollie hat gerade eine Störung.', 'unavailable', write, detail);
        throw new ProviderError(`Mollie hat die Anfrage abgelehnt${detail ? `: ${detail}` : '.'}`, 'rejected', false, detail);
      }
      if (e instanceof HTTPClientError) throw new ProviderError('Mollie ist gerade nicht erreichbar.', 'unavailable', write);
      throw e;
    }
  }
  private payment(p: Raw): ProviderPayment {
    const status = STATUS[String(p.status)];
    const amount = minor(p.amount);
    if (typeof p.id !== 'string' || !status || amount === null) throw new ProviderError('Mollie hat eine unbekannte Antwort geschickt.', 'unavailable', true);
    const links = (p.links ?? p._links ?? {}) as Raw;
    const reason = (p.statusReason?.code ?? p.details?.failureReason) as string | undefined;
    return {
      id: p.id, status, method: p.method ?? null, checkoutUrl: links.checkout?.href ?? null, cancelable: p.isCancelable === true,
      failureReason: status === 'FAILED' ? (REASONS[reason ?? ''] ?? p.statusReason?.message ?? p.details?.failureMessage ?? 'Die Zahlung ist fehlgeschlagen') : null,
      paidAt: date(p.paidAt), amount: { amountMinor: amount, currency: p.amount.currency }, refundedMinor: minor(p.amountRefunded) ?? 0, chargedBackMinor: Math.abs(minor(p.amountChargedBack) ?? 0),
      internalId: metaId(p.metadata, 'ayvoPaymentId'), subscriptionId: p.subscriptionId ?? null, customerId: p.customerId ?? null, environment: p.mode === 'live' ? 'LIVE' : 'TEST',
    };
  }
  private refund(r: Raw): ProviderRefund {
    if (typeof r.id !== 'string') throw new ProviderError('Mollie hat eine unbekannte Antwort geschickt.', 'unavailable', true);
    return { id: r.id, status: r.status === 'refunded' ? 'SUCCEEDED' : r.status === 'failed' || r.status === 'canceled' ? 'FAILED' : 'PENDING', amountMinor: Math.abs(minor(r.amount) ?? 0), internalId: metaId(r.metadata, 'ayvoRefundId') };
  }
  private subscription(s: Raw): ProviderSubscription {
    if (typeof s.id !== 'string') throw new ProviderError('Mollie hat eine unbekannte Antwort geschickt.', 'unavailable', true);
    return { id: s.id, status: SUB[String(s.status)] ?? 'PENDING', nextPaymentAt: date(s.nextPaymentDate) };
  }
  private money(i: { amountMinor: number; currency: string }) { return { currency: i.currency, value: formatValue(i.amountMinor) }; }

  async createPayment(i: CreatePaymentInput) {
    // Google Pay und Ähnliches lässt sich nicht direkt anlegen, dann zeigt Mollie die Auswahl.
    const pick = i.method && known.has(i.method) ? [i.method] : (i.allowedMethods ?? []).filter((m) => known.has(m));
    return this.payment(await this.call(() => this.sdk.payments.create({
      idempotencyKey: i.idempotencyKey,
      paymentRequest: {
        description: i.description.slice(0, 255), amount: this.money(i), redirectUrl: i.redirectUrl, cancelUrl: i.cancelUrl, webhookUrl: i.webhookUrl, metadata: { ayvoPaymentId: i.internalId },
        ...(pick.length ? { method: pick.length === 1 ? (pick[0] as MethodEnum) : (pick as MethodEnum[]) } : {}),
        ...(i.sequence === 'first' ? { sequenceType: 'first' as const } : {}), ...(i.customerId ? { customerId: i.customerId } : {}),
      },
    }), true));
  }
  async getPayment(id: string) { return this.payment(await this.call(() => this.sdk.payments.get({ paymentId: id }))); }
  async cancelPayment(id: string) { return this.payment(await this.call(() => this.sdk.payments.cancel({ paymentId: id, idempotencyKey: `cancel-${id}` }), true)); }
  async refundPayment(i: { paymentId: string; internalId: string; amountMinor: number; currency: string; description?: string; idempotencyKey: string }) {
    return this.refund(await this.call(() => this.sdk.refunds.create({ paymentId: i.paymentId, idempotencyKey: i.idempotencyKey, refundRequest: { amount: this.money(i), description: i.description?.slice(0, 255), metadata: { ayvoRefundId: i.internalId } } }), true));
  }
  async listRefunds(paymentId: string) {
    const out: ProviderRefund[] = [];
    let from: string | undefined;
    for (let page = 0; page < 20; page++) {
      const cursor = from;
      const r = await this.call(async () => (await this.sdk.refunds.list({ paymentId, limit: 250, ...(cursor ? { from: cursor } : {}) })) as unknown);
      const body = (r.result ?? r.Result ?? r) as Raw;
      const rows = ((body.embedded ?? body._embedded)?.refunds ?? []) as Raw[];
      out.push(...rows.map((x) => this.refund(x)));
      const next = (body.links ?? body._links)?.next?.href as string | undefined;
      from = next ? new URL(next).searchParams.get('from') ?? undefined : undefined;
      if (!from) break;
    }
    return out;
  }
  async getPaymentMethods(i: { amountMinor?: number; currency?: string; sequence?: 'oneoff' | 'first' } = {}) {
    const r = await this.call(() => this.sdk.methods.list({ ...(i.amountMinor && i.currency ? { amount: this.money({ amountMinor: i.amountMinor, currency: i.currency }) } : {}), sequenceType: i.sequence ?? 'oneoff', includeWallets: 'applepay', locale: 'de_DE' }));
    return (((r.embedded ?? r._embedded)?.methods ?? []) as Raw[]).filter((m) => typeof m.id === 'string').map((m) => ({ id: m.id as string, label: String(m.description ?? m.id) }));
  }
  async createCustomer(i: { name?: string | null; email: string; internalId: string; idempotencyKey: string }) {
    const c = await this.call(() => this.sdk.customers.create({ idempotencyKey: i.idempotencyKey, entityCustomer: { name: i.name ?? undefined, email: i.email, metadata: { ayvoCustomerId: i.internalId } } }), true);
    if (typeof c.id !== 'string') throw new ProviderError('Mollie hat eine unbekannte Antwort geschickt.', 'unavailable', true);
    return { id: c.id, name: c.name ?? null, email: c.email ?? null };
  }
  async getCustomer(id: string) { const c = await this.call(() => this.sdk.customers.get({ customerId: id })); return { id, name: c.name ?? null, email: c.email ?? null }; }
  async hasMandate(customerId: string) {
    const r = await this.call(async () => (await this.sdk.mandates.list({ customerId, limit: 50 })) as unknown);
    const body = (r.result ?? r.Result ?? r) as Raw;
    return (((body.embedded ?? body._embedded)?.mandates ?? []) as Raw[]).some((m) => m.status === 'valid' || m.status === 'pending');
  }
  async createSubscription(i: { customerId: string; amountMinor: number; currency: string; interval: string; description: string; startDate: Date; webhookUrl?: string; internalId: string; idempotencyKey: string }) {
    return this.subscription(await this.call(() => this.sdk.subscriptions.create({ customerId: i.customerId, idempotencyKey: i.idempotencyKey, subscriptionRequest: { amount: this.money(i), interval: i.interval, description: i.description.slice(0, 255), startDate: berlinDay(i.startDate), webhookUrl: i.webhookUrl, metadata: { ayvoSubscriptionId: i.internalId } } }), true));
  }
  async cancelSubscription(customerId: string, id: string) { return this.subscription(await this.call(() => this.sdk.subscriptions.cancel({ customerId, subscriptionId: id, idempotencyKey: `cancel-${id}` }), true)); }
  async getSubscription(customerId: string, id: string) { return this.subscription(await this.call(() => this.sdk.subscriptions.get({ customerId, subscriptionId: id }))); }
}
