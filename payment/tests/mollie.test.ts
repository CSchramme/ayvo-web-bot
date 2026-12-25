import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkout, customers, payments, projects, provider, refunds, subscriptions } from '@/server';
import type { Actor, ProjectRow } from '@/server/contract';
import { decrypt } from '@/server/crypto';
import { db } from '@/server/db';
import { resetEnv } from '@/server/env';
import { runJobs } from '@/server/jobs';
import { mollieHook } from '@/server/mollie-webhook';
import { clearMethodCache, reconcileMollie } from '@/server/services/core';
import { checkConnections } from '@/server/services/provider';
import { POST as apiCreate } from '@/app/api/v1/payments/route';
import { call, codeOf, keyFor, OWNER, person, project, setupOwner, viaDiscord } from './helpers';
import { LIVE_KEY, LIVE_KEY_2, MollieMock, TEST_KEY, TEST_KEY_2 } from './mollie-mock';
import { request } from './request';

let a: Actor, p: ProjectRow, admin: Actor;
const mollie = new MollieMock();
beforeAll(async () => {
  process.env.MOLLIE_API_URL = (await mollie.start()).url; resetEnv();
  for (const k of [TEST_KEY, TEST_KEY_2, LIVE_KEY, LIVE_KEY_2]) mollie.validKeys.add(k);
  a = await setupOwner(); p = await project(a); admin = await person(a, 'admin'); request.cookies.clear();
});
afterAll(() => mollie.stop());
beforeEach(() => { mollie.fail = null; clearMethodCache(); });
const hook = (id: string, env?: 'TEST' | 'LIVE') => mollieHook(new Request('http://x/hooks/mollie', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ id }) }), env);
const token = (url: string | null) => url!.split('/').at(-1)!;
async function open(amountMinor = 1000) { const d = await payments.create(a, { projectId: p.id, amountMinor }); return { d, t: token(d.checkoutUrl) }; }
async function paid(amountMinor = 1000) { const x = await open(amountMinor); await checkout.start(x.t, {}); const tr = (await payments.get(a, x.d.id)).providerPaymentId!; Object.assign(mollie.payments.get(tr)!, { status: 'paid', paidAt: new Date().toISOString(), method: 'creditcard' }); await hook(tr, 'TEST'); return { ...x, tr }; }

describe('TEST', () => {
  it('lehnt falsche Keys ab und speichert sie nicht', async () => {
    expect(await codeOf(provider.saveKey(a, 'sk_live_123'))).toBe('invalid_key');
    expect(await codeOf(provider.saveKey(a, `test_${'x'.repeat(30)}`))).toBe('provider_check_failed');
    expect((await provider.state()).mode).toBe('DEMO'); expect((await db.providerConfiguration.findFirst())?.testKeyEnc ?? null).toBeNull();
  });
  it('aktiviert TEST nach geprüfter Verbindung und zeigt nur die letzten vier Zeichen', async () => {
    const s = await provider.saveKey(a, TEST_KEY);
    expect(s).toMatchObject({ mode: 'TEST', healthy: true, source: 'dashboard', test: { configured: true, last4: 'wxyz' }, live: { configured: false } });
    expect(JSON.stringify(s)).not.toContain(TEST_KEY);
    const row = await db.providerConfiguration.findFirstOrThrow(); expect(row.testKeyEnc).not.toContain(TEST_KEY); expect(decrypt(row.testKeyEnc!, 'mollie')).toBe(TEST_KEY); expect(() => decrypt(row.testKeyEnc!, 'totp')).toThrow();
  });
  it('legt Testzahlungen an und verwendet die offene Anbieter-Zahlung wieder', async () => {
    const { d, t } = await open(499);
    expect(d).toMatchObject({ environment: 'TEST', provider: 'MOLLIE', status: 'CREATED' });
    const first = await checkout.start(t, { method: 'paypal' }), again = await checkout.start(t, { method: 'paypal' }), any = await checkout.start(t, {});
    expect(new Set([first.redirectUrl, again.redirectUrl, any.redirectUrl]).size).toBe(1);
    expect(mollie.calls.find((c) => c.method === 'POST' && c.path === '/payments')!.body).toMatchObject({ amount: { currency: 'EUR', value: '4.99' }, method: 'paypal', webhookUrl: 'https://hooks.example.com/hooks/mollie/test', metadata: { ayvoPaymentId: d.id } });
    expect(await codeOf(checkout.simulate(t, { method: 'paypal', outcome: 'paid' }))).toBe('not_demo'); // Simulation öffnet nie eine echte Zahlung
    const both = await open(); const r = await Promise.all([1, 2, 3].map(() => checkout.start(both.t, { method: 'ideal' })));
    expect(new Set(r.map((x) => x.redirectUrl)).size).toBe(1);
  });
  it('glaubt dem Webhook nur die Nummer, Doppelte schaden nicht', async () => {
    const { d, t } = await open(); await checkout.start(t, {});
    const tr = (await payments.get(a, d.id)).providerPaymentId!;
    expect((await hook(tr, 'TEST')).status).toBe(200); expect((await payments.get(a, d.id)).status).toBe('CREATED'); // bei Mollie noch offen
    Object.assign(mollie.payments.get(tr)!, { status: 'paid', paidAt: new Date().toISOString(), method: 'creditcard' });
    await Promise.all([hook(tr, 'TEST'), hook(tr, 'TEST'), hook(tr)]);
    const done = await payments.get(a, d.id);
    expect(done).toMatchObject({ status: 'PAID', method: 'creditcard' }); expect(done.events.filter((e) => e.type === 'payment.paid').length).toBe(1);
    mollie.payments.get(tr)!.status = 'pending'; await hook(tr, 'TEST'); expect((await payments.get(a, d.id)).status).toBe('PAID'); // nie zurück
    expect((await hook('tr_unbekannt', 'TEST')).status).toBe(200); expect((await hook("tr_1' OR 1=1", 'TEST')).status).toBe(400);
  });
  it('verliert keine Zahlung auf eine frühere Anbieter-Nummer', async () => {
    const { d, t } = await open(); await checkout.start(t, { method: 'creditcard' }); const early = (await payments.get(a, d.id)).providerPaymentId!;
    await checkout.start(t, { method: 'paypal' }); const late = (await payments.get(a, d.id)).providerPaymentId!; expect(late).not.toBe(early);
    mollie.payments.get(late)!.status = 'canceled'; await hook(late, 'TEST'); expect((await payments.get(a, d.id)).status).toBe('CREATED'); // früherer Versuch noch offen
    Object.assign(mollie.payments.get(early)!, { status: 'paid', paidAt: new Date().toISOString() }); await hook(early, 'TEST');
    expect(await payments.get(a, d.id)).toMatchObject({ status: 'PAID', providerPaymentId: early });
    await refunds.create(a, { paymentId: d.id, amountMinor: 100, idempotencyKey: 'x' }); expect(mollie.refunds.get(early)!.length).toBe(1);
    // Beide bezahlt: nichts wird überschrieben, aber gemeldet
    Object.assign(mollie.payments.get(late)!, { status: 'paid', paidAt: new Date().toISOString() }); await hook(late, 'TEST'); await hook(late, 'TEST');
    const both = await payments.get(a, d.id); expect(both.providerPaymentId).toBe(early); expect(both.events.filter((e) => e.type === 'payment.duplicate').length).toBe(1);
    // Schon abgelaufen, dann doch bezahlt
    const x = await open(); await checkout.start(x.t, {}); const tr = (await payments.get(a, x.d.id)).providerPaymentId!;
    mollie.payments.get(tr)!.status = 'expired'; await hook(tr, 'TEST'); expect((await payments.get(a, x.d.id)).status).toBe('EXPIRED');
    mollie.payments.get(tr)!.status = 'paid'; await hook(tr, 'TEST'); expect((await payments.get(a, x.d.id)).status).toBe('PAID');
  });
  it('weicht bei einem Ausfall nie auf Demo aus', async () => {
    const before = await db.payment.count(); mollie.fail = () => 503;
    expect(await codeOf(payments.create(a, { projectId: p.id, amountMinor: 100 }))).toBe('provider_unavailable');
    expect(await db.payment.count()).toBe(before); expect(await provider.state()).toMatchObject({ mode: 'TEST', healthy: false });
    mollie.fail = null; await provider.check(a); expect((await provider.state()).healthy).toBe(true);
    const { d, t } = await open(); await checkout.start(t, {}); const tr = (await payments.get(a, d.id)).providerPaymentId!;
    mollie.fail = () => 500; expect((await hook(tr, 'TEST')).status).toBe(503); // Mollie soll es erneut versuchen
  });
  it('erstattet bei Mollie, bucht Ablehnungen zurück und klärt offene Ergebnisse', async () => {
    const x = await paid(1000);
    const r = await refunds.create(a, { paymentId: x.d.id, amountMinor: 400, idempotencyKey: '1' });
    expect(r.status).toBe('PENDING'); expect(await payments.get(a, x.d.id)).toMatchObject({ status: 'PARTIALLY_REFUNDED', refundedMinor: 400 });
    mollie.refunds.get(x.tr)![0]!.status = 'refunded'; await hook(x.tr, 'TEST'); expect((await payments.get(a, x.d.id)).refunds[0]!.status).toBe('SUCCEEDED');
    mollie.fail = (m, path) => (path.endsWith('/refunds') && m === 'POST' ? 422 : null);
    expect(await codeOf(refunds.create(a, { paymentId: x.d.id, amountMinor: 600, idempotencyKey: '2' }))).toBe('provider_rejected');
    expect(await payments.get(a, x.d.id)).toMatchObject({ status: 'PARTIALLY_REFUNDED', refundedMinor: 400 });
    // Mollie hat ausgeführt, die Antwort ging verloren: reserviert bleiben, nicht doppelt auszahlen
    mollie.fail = (m, path) => (path.endsWith('/refunds') && m === 'POST' ? 'hang-up' : null);
    expect((await refunds.create(a, { paymentId: x.d.id, amountMinor: 600, idempotencyKey: '3' })).status).toBe('PENDING');
    expect(await payments.get(a, x.d.id)).toMatchObject({ status: 'PARTIALLY_REFUNDED', refundedMinor: 1000 });
    expect(await codeOf(refunds.create(a, { paymentId: x.d.id, amountMinor: 1, idempotencyKey: '4' }))).toBe('refund_too_high');
    mollie.fail = null; await db.$executeRaw`UPDATE "Refund" SET "updatedAt" = now() - interval '10 minutes', "createdAt" = now() - interval '10 minutes' WHERE "status" = 'PENDING'`;
    await reconcileMollie(); expect(mollie.refunds.get(x.tr)!.length).toBe(2); expect((await payments.get(a, x.d.id)).status).toBe('REFUNDED');
    // Später gescheitert: Betrag wieder frei
    mollie.refunds.get(x.tr)![1]!.status = 'failed'; await hook(x.tr, 'TEST'); expect(await payments.get(a, x.d.id)).toMatchObject({ status: 'PARTIALLY_REFUNDED', refundedMinor: 400 });
    // Direkt bei Mollie erstattet, dazu eine Antwort, die nicht mehr ganz zum SDK passt
    mollie.oddLinks = true;
    mollie.refunds.get(x.tr)!.push({ resource: 'refund', id: 're_extern', status: 'refunded', amount: { currency: 'EUR', value: '1.00' }, paymentId: x.tr, metadata: null, createdAt: new Date().toISOString() }); await hook(x.tr, 'TEST'); await hook(x.tr, 'TEST');
    expect((await payments.get(a, x.d.id)).refundedMinor).toBe(500); mollie.oddLinks = false;
  });
  it('richtet Abos mit Mandat ein und übernimmt Abbuchungen', async () => {
    const c = await customers.create(a, { projectId: p.id, email: 'abo@example.com', name: 'Anna' });
    const { subscription: s, checkoutUrl } = await subscriptions.create(a, { projectId: p.id, customerId: c.id, amountMinor: 999, currency: 'EUR', interval: '1 month', description: 'Abo' });
    await checkout.start(token(checkoutUrl), { method: 'creditcard' });
    const first = mollie.calls.findLast((x) => x.path === '/payments' && x.method === 'POST')!.body; expect(first).toMatchObject({ sequenceType: 'first' }); expect(first.customerId).toMatch(/^cst_/);
    const [pay] = (await subscriptions.get(a, s.id)).payments; mollie.hideMandates = true;
    Object.assign(mollie.payments.get(pay!.providerPaymentId!)!, { status: 'paid', paidAt: new Date().toISOString() }); await hook(pay!.providerPaymentId!, 'TEST');
    expect((await subscriptions.get(a, s.id)).status).toBe('PENDING'); // Mandat fehlt noch
    mollie.hideMandates = false; await reconcileMollie(); await reconcileMollie();
    expect((await subscriptions.get(a, s.id)).status).toBe('ACTIVE'); expect(mollie.subs.size).toBe(1);
    const sub = [...mollie.subs.values()][0]!, charge = mollie.addPayment(TEST_KEY, { amount: { currency: 'EUR', value: '9.99' }, description: 'Abo' }, { subscriptionId: sub.id, customerId: sub.customerId, status: 'failed', sequenceType: 'recurring' });
    await Promise.all([hook(charge.id, 'TEST'), hook(charge.id, 'TEST')]);
    expect(await subscriptions.get(a, s.id)).toMatchObject({ status: 'PAST_DUE', failedPayments: 1 }); expect((await subscriptions.get(a, s.id)).payments.length).toBe(2);
    expect(await codeOf(subscriptions.simulateRenewal(a, s.id, 'paid'))).toBe('not_demo');
    await subscriptions.cancel(a, s.id); expect(sub.status).toBe('canceled');
  });
  it('gleicht ohne Webhook von selbst ab', async () => {
    const { d, t } = await open(); await checkout.start(t, {}); const tr = (await payments.get(a, d.id)).providerPaymentId!;
    Object.assign(mollie.payments.get(tr)!, { status: 'paid', paidAt: new Date().toISOString() }); await db.providerAttempt.updateMany({ data: { lastCheckedAt: null } });
    await runJobs(true); expect((await payments.get(a, d.id)).status).toBe('PAID');
  });
});

describe('LIVE', () => {
  it('schaltet durch den Key allein nie LIVE frei', async () => {
    const s = await provider.saveKey(a, LIVE_KEY);
    expect(s).toMatchObject({ mode: 'TEST', canActivateLive: true, live: { configured: true, approvedAt: null } });
    const key = await keyFor(a, p.id, 'LIVE');
    expect((await call(apiCreate, { key, body: { amount: { currency: 'EUR', value: '1.00' } } })).json.error.code).toBe('live_not_active');
    await db.providerConfiguration.updateMany({ data: { activeMode: 'LIVE' } }); // selbst eine verbogene Datenbank reicht nicht
    expect((await provider.state()).mode).toBe('DEMO'); expect((await call(apiCreate, { key, body: { amount: { currency: 'EUR', value: '1.00' } } })).status).toBe(403);
    await provider.setMode(a, { mode: 'TEST' });
  });
  it('verlangt Owner, Passwort und die Eingabe LIVE', async () => {
    expect(await codeOf(provider.setMode(admin, { mode: 'LIVE', confirm: 'LIVE' }))).toBe('forbidden');
    expect(await codeOf(provider.setMode({ ...admin, permissions: a.permissions, role: 'owner' }, { mode: 'LIVE', confirm: 'LIVE' }))).toBe('forbidden'); // Rolle zählt aus der Datenbank
    expect(await codeOf(provider.setMode(a, { mode: 'LIVE' }))).toBe('confirm_required'); expect(await codeOf(provider.setMode(a, { mode: 'LIVE', confirm: 'LIVE' }))).toBe('unauthenticated'); // die Sitzung gehört gerade jemand anderem
    await viaDiscord(OWNER); await db.session.updateMany({ where: { userId: a.id }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } }); expect(await codeOf(provider.setMode(a, { mode: 'LIVE', confirm: 'LIVE' }))).toBe('reauth_required'); await viaDiscord(OWNER); await db.rateLimit.deleteMany();
    mollie.fail = () => 503; expect(await codeOf(provider.setMode(a, { mode: 'LIVE', confirm: 'LIVE' }))).toBe('provider_check_failed'); mollie.fail = null;
    expect(await provider.setMode(a, { mode: 'LIVE', confirm: 'LIVE' })).toMatchObject({ mode: 'LIVE', healthy: true });
  });
  it('trennt Live, Test und Demo auch bei aktivem LIVE', async () => {
    const make = async (e: 'DEMO' | 'TEST' | 'LIVE') => (await call(apiCreate, { key: await keyFor(a, p.id, e), body: { amount: { currency: 'EUR', value: '2.00' } } })).json;
    const [d, t, l] = [await make('DEMO'), await make('TEST'), await make('LIVE')];
    expect([d.environment, t.environment, l.environment]).toEqual(['demo', 'test', 'live']); expect([d.livemode, t.livemode, l.livemode]).toEqual([false, false, true]);
    expect((await payments.list(a, 'LIVE', {})).items.map((x) => x.id)).toEqual([l.paymentId]);
    await checkout.start(token(t.checkoutUrl), {}); expect(mollie.calls.findLast((c) => c.path === '/payments')!.key).toBe(TEST_KEY);
    await checkout.start(token(l.checkoutUrl), {}); expect(mollie.calls.findLast((c) => c.path === '/payments')!.key).toBe(LIVE_KEY);
    const n = mollie.calls.length; await checkout.simulate(token(d.checkoutUrl), { method: 'paypal', outcome: 'paid' }); expect(mollie.calls.length).toBe(n); // Demo spricht nie mit Mollie
    expect(await codeOf(checkout.simulate(token(l.checkoutUrl), { method: 'creditcard', outcome: 'paid' }))).toBe('not_demo');
  });
  it('löscht die Freigabe bei einem neuen Live-Key', async () => {
    expect(await provider.saveKey(a, LIVE_KEY_2)).toMatchObject({ mode: 'TEST', live: { last4: 'liv2', approvedAt: null } });
    expect((await call(apiCreate, { key: await keyFor(a, p.id, 'LIVE'), body: { amount: { currency: 'EUR', value: '1.00' } } })).status).toBe(403);
    const live = (await payments.list(a, 'LIVE', {})).items[0]!; // läuft noch mit dem früheren Key
    Object.assign(mollie.payments.get(live.providerPaymentId!)!, { status: 'paid', paidAt: new Date().toISOString() }); expect((await hook(live.providerPaymentId!, 'LIVE')).status).toBe(200);
    expect((await payments.get(a, live.id)).status).toBe('PAID');
  });
  it('behandelt laufende Zahlungen nach dem Entfernen des Keys weiter und löscht ihn danach', async () => {
    const { d, t } = await open(); await checkout.start(t, {}); const tr = (await payments.get(a, d.id)).providerPaymentId!, history = await db.payment.count({ where: { provider: 'MOLLIE' } });
    expect(await provider.removeKey(a, 'TEST')).toMatchObject({ mode: 'DEMO', test: { configured: false } });
    expect((await open()).d.environment).toBe('DEMO'); expect(await db.payment.count({ where: { provider: 'MOLLIE' } })).toBe(history);
    expect((await call(apiCreate, { key: await keyFor(a, p.id, 'TEST'), body: { amount: { currency: 'EUR', value: '1.00' } } })).json.error.code).toBe('environment_unavailable');
    Object.assign(mollie.payments.get(tr)!, { status: 'paid', paidAt: new Date().toISOString() }); await hook(tr, 'TEST'); expect(await payments.get(a, d.id)).toMatchObject({ status: 'PAID', environment: 'TEST', provider: 'MOLLIE' });
    await db.providerAttempt.updateMany({ where: { environment: 'TEST', status: 'CREATED' }, data: { status: 'EXPIRED' } }); await db.refund.updateMany({ where: { status: 'PENDING' }, data: { status: 'SUCCEEDED' } });
    await checkConnections(); expect((await db.providerConfiguration.findFirstOrThrow()).testRetiredEnc).toBeNull();
  });
  it('nimmt Keys aus der Umgebung, aktiviert daraus aber nur TEST', async () => {
    await provider.removeKey(a, 'LIVE'); process.env.MOLLIE_TEST_KEY = TEST_KEY_2; process.env.MOLLIE_LIVE_KEY = LIVE_KEY; resetEnv();
    expect((await provider.state()).mode).toBe('DEMO'); await checkConnections();
    expect(await provider.state()).toMatchObject({ mode: 'TEST', source: 'env', live: { configured: true, approvedAt: null } });
    await provider.setMode(a, { mode: 'DEMO' }); await checkConnections(); expect((await provider.state()).mode).toBe('DEMO'); // bewusste Wahl bleibt
    await provider.setMode(a, { mode: 'LIVE', confirm: 'LIVE' }); expect((await provider.state()).mode).toBe('LIVE');
    process.env.MOLLIE_LIVE_KEY = LIVE_KEY_2; resetEnv(); expect((await provider.state()).mode).toBe('DEMO'); // anderer Key ist nicht mitfreigegeben
    expect(await codeOf(provider.removeKey(a, 'TEST'))).toBe('key_from_env'); expect((await projects.list(a, 'LIVE')).length).toBe(1);
  });
});
