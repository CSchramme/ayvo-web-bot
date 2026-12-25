import { beforeAll, describe, expect, it } from 'vitest';
import { apiKeys, checkout, products, projects } from '@/server';
import type { Actor, ProjectRow } from '@/server/contract';
import { db } from '@/server/db';
import { GET as list, POST as create } from '@/app/api/v1/payments/route';
import { GET as getOne } from '@/app/api/v1/payments/[id]/route';
import { POST as cancel } from '@/app/api/v1/payments/[id]/cancel/route';
import { POST as refund } from '@/app/api/v1/payments/[id]/refund/route';
import { GET as listCustomers, POST as createCustomer } from '@/app/api/v1/customers/route';
import { GET as getCustomer } from '@/app/api/v1/customers/[id]/route';
import { POST as createSub } from '@/app/api/v1/subscriptions/route';
import { POST as cancelSub } from '@/app/api/v1/subscriptions/[id]/cancel/route';
import { GET as listProjects } from '@/app/api/v1/projects/route';
import { GET as getProject } from '@/app/api/v1/projects/[id]/route';
import { POST as createHook } from '@/app/api/v1/webhooks/route';
import { call, keyFor, project, setupOwner } from './helpers';

let a: Actor, p: ProjectRow, q: ProjectRow, key: string, other: string;
beforeAll(async () => { a = await setupOwner(); p = await project(a, 'Alltag App'); q = await project(a, 'Fremd'); key = await keyFor(a, p.id, 'DEMO'); other = await keyFor(a, q.id, 'DEMO'); });
const eur = (value: unknown) => ({ currency: 'EUR', value });
const token = (url: string) => url.split('/').at(-1)!;

describe('REST /api/v1', () => {
  it('beantwortet das Beispiel aus dem Auftrag', async () => {
    const r = await call(create, { key, body: { projectId: 'alltag-app', orderId: 'ORDER-1001', amount: eur('4.99'), description: 'Premium Mitgliedschaft', customer: { email: 'customer@example.com' }, returnUrl: 'https://example.com/success' } });
    expect(r.status).toBe(201); expect(r.json).toMatchObject({ success: true, environment: 'demo', status: 'pending', livemode: false, amount: { currency: 'EUR', value: '4.99' }, orderId: 'ORDER-1001' });
    expect(r.json.paymentId).toMatch(/^ayvo_demo_[a-z0-9]{20}$/); expect(r.json.checkoutUrl).toMatch(/^http:\/\/localhost:3200\/checkout\//); expect(r.headers.get('ratelimit-limit')).toBe('120');
  });
  it('weist fehlende, falsche, abgelaufene, abgeschaltete und gelöschte Keys ab', async () => {
    expect((await call(list, {})).json).toEqual({ success: false, error: { code: 'missing_api_key', message: expect.any(String) } });
    expect((await call(list, { key: `ayvo_demo_${'x'.repeat(43)}` })).json.error.code).toBe('invalid_api_key'); expect((await call(list, { key: key.replace('demo', 'live') })).status).toBe(401);
    const { key: k, secret } = await apiKeys.create(a, { projectId: p.id, name: 'kurz', environment: 'DEMO', permissions: ['payments:read'] });
    expect(secret.length).toBeGreaterThanOrEqual(10 + 43); const row = await db.apiKey.findUniqueOrThrow({ where: { id: k.id } }); expect(JSON.stringify(row)).not.toContain(secret);
    expect((await call(list, { key: secret })).status).toBe(200); expect((await call(create, { key: secret, body: { amount: eur('1.00') } })).json.error.code).toBe('insufficient_scope');
    await apiKeys.setActive(a, k.id, false); expect((await call(list, { key: secret })).json.error.code).toBe('api_key_disabled');
    const fresh = await apiKeys.rotate(a, k.id); expect((await call(list, { key: secret })).status).toBe(401); expect((await call(list, { key: fresh.secret })).status).toBe(200);
    await db.apiKey.update({ where: { id: k.id }, data: { expiresAt: new Date(Date.now() - 1000) } }); expect((await call(list, { key: fresh.secret })).json.error.code).toBe('api_key_expired');
    await apiKeys.remove(a, k.id); expect((await call(list, { key: fresh.secret })).json.error.code).toBe('invalid_api_key');
  });
  it.each(['4.9', '4', '4,99', '0.00', '-1.00', '1e3', '04.99', ' 4.99', '4.999', '99999999.00', 4.99, null])('lehnt den Betrag %s ab', async (v) => {
    const r = await call(create, { key, body: { amount: eur(v) } }); expect(r.status).toBe(400); expect(r.json.success).toBe(false);
  });
  it('lehnt Unbekanntes und Ungültiges mit gleicher Fehlerform ab', async () => {
    for (const body of [{}, { amount: eur('1.00'), betrag: 1 }, { amount: { currency: 'XXX', value: '1.00' } }, { amount: eur('1.00'), returnUrl: 'javascript:alert(1)' }, { amount: eur('1.00'), customer: { email: 'x' } }]) { const r = await call(create, { key, body }); expect(r.status).toBe(400); expect(r.json.error).toMatchObject({ code: expect.any(String), message: expect.any(String) }); }
    expect((await call(list, { key, path: '/payments?foo=1' })).json.error.code).toBe('unknown_parameter'); expect((await call(create, { key, method: 'POST', headers: { 'content-type': 'text/plain' } })).status).toBe(415);
  });
  it('nimmt bei Produkten nur den Preis aus der Datenbank', async () => {
    const prod = await products.create(a, { projectId: p.id, name: 'Hub', type: 'ONE_TIME', amountMinor: 7900, currency: 'EUR' }), foreign = await products.create(a, { projectId: q.id, name: 'X', type: 'ONE_TIME', amountMinor: 1, currency: 'EUR' });
    expect((await call(create, { key, body: { productId: prod.id, amount: eur('0.01') } })).json.amount.value).toBe('79.00'); expect((await call(create, { key, body: { productId: foreign.id } })).status).toBe(404);
    await products.update(a, prod.id, { active: false }); expect((await call(create, { key, body: { productId: prod.id } })).status).toBe(404);
  });
  it('trennt Projekte und Umgebungen strikt', async () => {
    const mine = (await call(create, { key, body: { amount: eur('5.00'), customer: { email: 'a@example.com' } } })).json, test = await keyFor(a, p.id, 'TEST');
    for (const k of [other, test]) { expect((await call(getOne, { key: k, params: { id: mine.paymentId } })).status).toBe(404); expect((await call(cancel, { key: k, method: 'POST', params: { id: mine.paymentId } })).status).toBe(404); expect((await call(refund, { key: k, body: {}, params: { id: mine.paymentId } })).status).toBe(404); expect((await call(getCustomer, { key: k, params: { id: mine.customerId } })).status).toBe(404); expect((await call(list, { key: k })).json.data).toEqual([]); }
    expect((await call(create, { key: other, body: { projectId: 'alltag-app', amount: eur('1.00') } })).json.error.code).toBe('project_mismatch'); expect((await call(create, { key: other, body: { customerId: mine.customerId, amount: eur('1.00') } })).status).toBe(404);
    expect((await call(getProject, { key: other, params: { id: p.id } })).status).toBe(404); expect((await call(listProjects, { key })).json.data.map((x: { projectId: string }) => x.projectId)).toEqual(['alltag-app']);
  });
  it('erzeugt bei Wiederholung keine zweite Zahlung, auch parallel', async () => {
    const before = await db.payment.count(), headers = { 'idempotency-key': 'bestellung-1' }, body = { amount: eur('3.00'), orderId: 'P1' };
    const all = await Promise.all(Array.from({ length: 10 }, () => call(create, { key, headers, body })));
    expect(all.every((r) => r.status === 201)).toBe(true); expect(new Set(all.map((r) => r.json.paymentId)).size).toBe(1); expect(await db.payment.count()).toBe(before + 1);
    const again = await call(create, { key, headers, body: { orderId: 'P1', amount: { value: '3.00', currency: 'EUR' } } }); expect(again.json).toEqual(all[0]!.json); expect(again.headers.get('idempotent-replayed')).toBe('true');
    expect(await call(create, { key, headers, body: { ...body, amount: eur('4.00') } })).toMatchObject({ status: 409, json: { error: { code: 'idempotency_conflict' } } });
    expect((await call(create, { key: other, headers, body })).json.paymentId).not.toBe(all[0]!.json.paymentId); // je Projekt getrennt
    // Prozess fiel nach dem Anlegen aus: Wiederaufnahme liefert dieselbe Zahlung
    await db.idempotencyKey.updateMany({ where: { projectId: p.id, key: 'bestellung-1' }, data: { statusCode: null, createdAt: new Date(Date.now() - 5 * 60_000) } });
    expect((await call(create, { key, headers, body })).json.paymentId).toBe(all[0]!.json.paymentId);
  });
  it('erstattet über die API parallel sicher', async () => {
    const pay = (await call(create, { key, body: { amount: eur('10.00') } })).json; expect((await call(refund, { key, body: {}, params: { id: pay.paymentId } })).json.error.code).toBe('not_refundable');
    await checkout.simulate(token(pay.checkoutUrl), { method: 'creditcard', outcome: 'paid' });
    const same = await Promise.all(Array.from({ length: 5 }, () => call(refund, { key, params: { id: pay.paymentId }, path: `/payments/${pay.paymentId}/refund`, headers: { 'idempotency-key': 'r1' }, body: { amount: eur('4.00') } })));
    expect(new Set(same.map((r) => r.json.refundId)).size).toBe(1); expect(same[0]!.json).toMatchObject({ success: true, status: 'succeeded', paymentStatus: 'partially_refunded' });
    const race = await Promise.all(Array.from({ length: 6 }, () => call(refund, { key, params: { id: pay.paymentId }, body: { amount: eur('4.00') } })));
    expect(race.filter((r) => r.status === 201).length).toBe(1); expect((await call(getOne, { key, params: { id: pay.paymentId } })).json).toMatchObject({ amountRefunded: { value: '8.00' }, status: 'partially_refunded' });
    expect((await call(cancel, { key, method: 'POST', params: { id: pay.paymentId } })).json.error.code).toBe('not_cancelable');
  });
  it('blättert und filtert', async () => {
    const r = await call(list, { key, path: '/payments?pageSize=2&page=1&status=pending' }); expect(r.json.data.length).toBe(2); expect(r.json.pagination).toMatchObject({ page: 1, pageSize: 2 }); expect(r.json.data.every((x: { status: string }) => x.status === 'pending')).toBe(true);
    expect((await call(list, { key, path: '/payments?orderId=P1' })).json.pagination.total).toBe(1); expect((await call(list, { key, path: '/payments?pageSize=1000' })).status).toBe(400);
  });
  it('verwaltet Kunden, Abos und Webhooks', async () => {
    const c = await call(createCustomer, { key, body: { email: 'Neu@Example.com', name: 'Neu' } }); expect(c.json).toMatchObject({ email: 'neu@example.com', environment: 'demo' }); expect((await call(createCustomer, { key, body: { email: 'neu@example.com' } })).status).toBe(409);
    expect((await call(listCustomers, { key, path: '/customers?email=neu@example.com' })).json.pagination.total).toBe(1);
    const s = await call(createSub, { key, headers: { 'idempotency-key': 'abo-1' }, body: { customerId: c.json.customerId, amount: eur('9.99'), interval: '1 month' } }); expect(s.json).toMatchObject({ success: true, status: 'pending', interval: '1 month' });
    await checkout.simulate(token(s.json.checkoutUrl), { method: 'paypal', outcome: 'paid' }); expect((await call(cancelSub, { key, method: 'POST', params: { id: s.json.subscriptionId } })).json.status).toBe('canceled');
    expect((await call(createHook, { key, body: { url: 'https://10.0.0.1/x' } })).json.error.code).toBe('webhook_url_blocked'); expect((await call(createHook, { key, body: { url: 'http://127.0.0.1:9/x', events: ['payment.paid'] } })).json.secret).toMatch(/^whsec_/);
  });
  it('begrenzt die Anfragen und protokolliert ohne Inhalt', async () => {
    const k = await keyFor(a, p.id, 'DEMO'), id = (await db.apiKey.findFirstOrThrow({ orderBy: { createdAt: 'desc' } })).id; await db.rateLimit.create({ data: { key: `api:${id}`, count: 119, resetAt: new Date(Date.now() + 60_000) } });
    expect((await call(list, { key: k })).status).toBe(200); const r = await call(list, { key: k }); expect(r.status).toBe(429); expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    const rows = JSON.stringify(await db.apiRequestLog.findMany()); expect(rows).not.toContain('example.com'); expect(rows).not.toContain(key); expect(rows).toContain('198.51.100.0');
    await projects.update(a, q.id, { active: false }); expect((await call(list, { key: other })).json.error.code).toBe('project_inactive');
  });
});
