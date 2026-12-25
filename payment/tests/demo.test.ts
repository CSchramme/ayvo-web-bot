import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkout, customers, demo, logs, monitoring, notifications, overview, payments, products, projects, provider, refunds, search, subscriptions, webhooks } from '@/server';
import type { Actor, ProjectRow } from '@/server/contract';
import { signWebhook } from '@/server/crypto';
import { db } from '@/server/db';
import { runJobs } from '@/server/jobs';
import { deliverDue } from '@/server/services/outbox';
import { codeOf, project, receiver, setupOwner } from './helpers';

let a: Actor, p: ProjectRow, hook: Awaited<ReturnType<typeof receiver>>;
beforeAll(async () => { a = await setupOwner(true); p = await project(a, 'Mein Shop'); hook = await receiver(); });
afterAll(() => hook.stop());
const pay = (amountMinor = 499) => payments.create(a, { projectId: p.id, amountMinor, description: 'Test' });
const token = (url: string | null) => url!.split('/').at(-1)!;

describe('DEMO ohne Mollie-Key', () => {
  it('startet im Demo-Modus und läuft', async () => {
    expect(await provider.state()).toMatchObject({ mode: 'DEMO', healthy: true, source: 'none', canActivateLive: false });
    await runJobs(true);
    const s = await monitoring.state();
    expect(s.database.state).toBe('ok'); expect(s.jobs.state).toBe('ok'); expect(s.provider.mode).toBe('DEMO');
  });
  it('legt gekennzeichnete Demo-Daten in der verlangten Menge an', async () => {
    const n = await Promise.all([db.payment, db.customer, db.subscription].map((m) => (m as typeof db.payment).count({ where: { isDemoData: true } })));
    expect(n).toEqual([25, 12, 4]);
    expect(await db.project.count({ where: { isDemoData: true } })).toBe(3);
    expect(await db.payment.count({ where: { isDemoData: true, environment: { not: 'DEMO' } } })).toBe(0);
    expect(await db.refund.count()).toBeGreaterThan(1); expect(await db.webhookDelivery.count()).toBeGreaterThan(5); expect(await db.apiRequestLog.count({ where: { isDemoData: true } })).toBe(30);
    expect(await codeOf(demo.seed(a))).toBe('already_seeded');
  });
  it('rechnet die Übersicht aus echten Daten', async () => {
    const o = await overview.get(a, { env: 'DEMO', from: new Date(Date.now() - 30 * 86400000).toISOString(), to: new Date().toISOString() });
    const [row] = await db.$queryRaw<{ s: bigint }[]>`SELECT sum("amountMinor") AS s FROM "Payment" WHERE "status" IN ('PAID','PARTIALLY_REFUNDED','REFUNDED') AND "paidAt" >= now() - interval '30 days'`;
    expect(o.revenueMinor).toBe(Number(row!.s)); expect(o.series.reduce((t, x) => t + x.revenueMinor, 0)).toBe(o.revenueMinor); expect(o.byProject.length).toBe(3); expect(o.successRate).toBeGreaterThan(0.5);
    expect((await overview.get(a, { env: 'LIVE', from: '2026-01-01', to: '2026-12-31' })).payments).toBe(0);
  });
  it('führt eine Zahlung bis zum Erfolg', async () => {
    const d = await pay();
    expect(d).toMatchObject({ environment: 'DEMO', provider: 'DEMO', status: 'CREATED', isDemoData: false, canCancel: true });
    const s = (await checkout.get(token(d.checkoutUrl)))!;
    expect(s.methods.length).toBeGreaterThan(5);
    const done = await checkout.simulate(s.token, { method: 'paypal', outcome: 'paid', customer: { email: 'Kunde@Example.com', name: 'Karla' } });
    expect(done.status).toBe('PAID'); expect(done.customer).toEqual({ name: 'Karla', email: 'kunde@example.com' });
    expect(await payments.get(a, d.id)).toMatchObject({ method: 'paypal', canRefund: true, canCancel: false });
    expect(await codeOf(checkout.simulate(s.token, { method: 'paypal', outcome: 'failed' }))).toBe('payment_closed');
  });
  it.each([['failed', 'FAILED'], ['canceled', 'CANCELED'], ['pending', 'PENDING'], ['expired', 'EXPIRED']] as const)('simuliert %s', async (outcome, status) => {
    expect((await checkout.simulate(token((await pay()).checkoutUrl), { method: 'creditcard', outcome })).status).toBe(status);
  });
  it('bucht "später bezahlt" über die Hintergrundaufgabe', async () => {
    const d = await pay();
    expect((await checkout.simulate(token(d.checkoutUrl), { method: 'creditcard', outcome: 'paid_later' })).status).toBe('PENDING');
    await runJobs(true); expect((await payments.get(a, d.id)).status).toBe('PENDING');
    await db.payment.update({ where: { id: d.id }, data: { demoSettleAt: new Date(Date.now() - 1000) } });
    await runJobs(true); expect((await payments.get(a, d.id)).status).toBe('PAID');
  });
  it('lässt offene Zahlungen ablaufen', async () => {
    const d = await pay();
    await db.payment.update({ where: { id: d.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await codeOf(checkout.simulate(token(d.checkoutUrl), { method: 'creditcard', outcome: 'paid' }))).toBe('payment_expired');
    expect((await payments.get(a, d.id)).status).toBe('EXPIRED');
  });
  it('erstattet teilweise und ganz, aber nie mehr als bezahlt', async () => {
    const d = await pay(1000); await checkout.simulate(token(d.checkoutUrl), { method: 'creditcard', outcome: 'paid' });
    expect((await refunds.create(a, { paymentId: d.id, amountMinor: 300, idempotencyKey: 'a' })).status).toBe('SUCCEEDED');
    expect((await payments.get(a, d.id)).status).toBe('PARTIALLY_REFUNDED');
    expect((await refunds.create(a, { paymentId: d.id, amountMinor: 300, idempotencyKey: 'a' })).amountMinor).toBe(300); // Doppelklick
    expect((await payments.get(a, d.id)).refundedMinor).toBe(300);
    expect(await codeOf(refunds.create(a, { paymentId: d.id, amountMinor: 200, idempotencyKey: 'a' }))).toBe('idempotency_conflict');
    expect(await codeOf(refunds.create(a, { paymentId: d.id, amountMinor: 701, idempotencyKey: 'b' }))).toBe('refund_too_high');
    await refunds.create(a, { paymentId: d.id, idempotencyKey: 'c' });
    expect(await payments.get(a, d.id)).toMatchObject({ status: 'REFUNDED', refundedMinor: 1000, canRefund: false });
  });
  it('bleibt bei parallelen Rückerstattungen in der Grenze', async () => {
    const d = await pay(1000); await checkout.simulate(token(d.checkoutUrl), { method: 'creditcard', outcome: 'paid' });
    const r = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => refunds.create(a, { paymentId: d.id, amountMinor: 300, idempotencyKey: `p${i}` })));
    expect(r.filter((x) => x.status === 'fulfilled').length).toBe(3);
    expect((await payments.get(a, d.id)).refundedMinor).toBe(900);
    const same = await Promise.all(Array.from({ length: 6 }, () => refunds.create(a, { paymentId: d.id, amountMinor: 100, idempotencyKey: 'gleich' })));
    expect(new Set(same.map((x) => x.id)).size).toBe(1);
    expect((await payments.get(a, d.id)).refundedMinor).toBe(1000);
  });
  it('verbietet Anbieter- und Umgebungswechsel in der Datenbank', async () => {
    const d = await pay();
    await expect(db.payment.update({ where: { id: d.id }, data: { environment: 'LIVE', provider: 'MOLLIE' } })).rejects.toThrow(/unveränderlich/);
    await expect(db.payment.update({ where: { id: d.id }, data: { amountMinor: 1 } })).rejects.toThrow(/unveränderlich/);
    await expect(db.payment.update({ where: { id: d.id }, data: { refundedMinor: 99999 } })).rejects.toThrow();
  });
  it('führt Demo-Abos mit Abbuchung, Fehlschlag und Kündigung', async () => {
    const c = await customers.create(a, { projectId: p.id, email: 'abo@example.com' });
    const prod = await products.create(a, { projectId: p.id, name: 'Premium', type: 'RECURRING', amountMinor: 999, currency: 'EUR', interval: '1 month' });
    const { subscription: s, checkoutUrl } = await subscriptions.create(a, { projectId: p.id, customerId: c.id, productId: prod.id, amountMinor: 1 });
    expect(s).toMatchObject({ status: 'PENDING', amountMinor: 999 });
    await checkout.simulate(token(checkoutUrl), { method: 'creditcard', outcome: 'paid' });
    expect((await subscriptions.get(a, s.id)).status).toBe('ACTIVE');
    expect(await subscriptions.simulateRenewal(a, s.id, 'failed')).toMatchObject({ status: 'PAST_DUE', failedPayments: 1 });
    expect((await notifications.list(a)).items.some((n) => n.title === 'Abbuchung fehlgeschlagen')).toBe(true);
    await db.subscription.update({ where: { id: s.id }, data: { nextPaymentAt: new Date(Date.now() - 1000) } });
    await runJobs(true);
    const after = await subscriptions.get(a, s.id);
    expect(after).toMatchObject({ status: 'ACTIVE', failedPayments: 0 }); expect(after.payments.length).toBe(3); expect(new Date(after.nextPaymentAt!).getTime()).toBeGreaterThan(Date.now());
    expect(await codeOf(customers.erase(a, c.id))).toBe('has_subscriptions');
    expect((await subscriptions.cancel(a, s.id)).status).toBe('CANCELED');
    await customers.erase(a, c.id);
    expect(await customers.get(a, c.id)).toMatchObject({ deleted: true, name: null }); expect((await customers.get(a, c.id)).email).not.toContain('abo@');
  });
  it('stellt signierte Demo-Webhooks zu und wiederholt nach Fehlern', async () => {
    const { webhook, secret } = await webhooks.create(a, { projectId: p.id, environment: 'DEMO', url: hook.url, events: ['payment.created', 'payment.paid'] });
    hook.state.status = 500;
    const d = await pay(); await deliverDue();
    let [row] = (await webhooks.deliveries(a, 'DEMO', { endpointId: webhook.id })).items;
    expect(row).toMatchObject({ status: 'RETRYING', attempts: 1, responseStatus: 500 }); expect(new Date(row!.nextAttemptAt!).getTime()).toBeGreaterThan(Date.now() + 40_000);
    hook.state.status = 302; expect(await webhooks.retry(a, row!.id)).toMatchObject({ status: 'RETRYING', attempts: 2 });
    hook.state.status = 200; expect((await webhooks.retry(a, row!.id)).status).toBe('DELIVERED');
    expect(new Set(hook.got.map((g) => g.headers['ayvo-event-id'])).size).toBe(1);
    const last = hook.got.at(-1)!, sig = String(last.headers['ayvo-signature']), t = Number(/^t=(\d+),v1=[0-9a-f]{64}$/.exec(sig)![1]);
    expect(signWebhook(secret, last.body, t)).toBe(sig); expect(signWebhook('falsch', last.body, t)).not.toBe(sig);
    expect(JSON.parse(last.body)).toMatchObject({ type: 'payment.created', environment: 'demo', livemode: false, data: { payment: { paymentId: d.id, livemode: false, amount: { currency: 'EUR', value: '4.99' } } } });
    [row] = (await webhooks.deliveries(a, 'DEMO', { endpointId: webhook.id })).items; expect(row!.attempts).toBe(3);
    expect((await webhooks.sendTest(a, webhook.id)).status).toBe('DELIVERED');
  });
  it('sucht, exportiert ohne Formeln und protokolliert', async () => {
    await payments.create(a, { projectId: p.id, amountMinor: 100, description: '=HYPERLINK("http://boese")' });
    const csv = await payments.csv(a, 'DEMO', { projectId: p.id });
    expect(csv).toContain(`"'=HYPERLINK(""http://boese"")"`); expect(csv).toContain('1,00');
    expect((await search.all(a, 'DEMO', 'hoffmann')).some((x) => x.type === 'customer')).toBe(true);
    expect((await payments.list(a, 'DEMO', { q: 'LENA', pageSize: 2 })).items.length).toBeGreaterThan(0);
    expect((await payments.list(a, 'DEMO', { q: '%' })).total).toBe(0);
    expect((await logs.audit(a, {})).total).toBeGreaterThan(3);
  });
  it('setzt nur die Demo-Daten zurück', async () => {
    const mine = await db.payment.count({ where: { projectId: p.id } });
    await demo.reset(a);
    expect(await demo.seeded()).toBe(false); expect(await db.payment.count({ where: { isDemoData: true } })).toBe(0);
    expect(await db.payment.count({ where: { projectId: p.id } })).toBe(mine); expect((await projects.list(a, 'DEMO')).map((x) => x.id)).toEqual([p.id]);
    await demo.seed(a); expect(await demo.seeded()).toBe(true);
  });
});
