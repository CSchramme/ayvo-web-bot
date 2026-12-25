import { beforeAll, describe, expect, it } from 'vitest';
import { apiKeys, auth, customers, demo, logs, overview, payments, products, projects, provider, refunds, search, users, webhooks } from '@/server';
import type { Actor, ProjectRow } from '@/server/contract';
import { totpAt, totpStep, verifyPassword } from '@/server/crypto';
import { db } from '@/server/db';
import { redact, redactText } from '@/server/log';
import { checkUrl, isPublicIp } from '@/server/net/safe-request';
import { createResetLink } from '@/server/services/auth';
import { env, resetEnv } from '@/server/env';
import { formatValue, parseValue } from '@/server/money';
import { addInterval, berlinStart, parseInterval } from '@/server/time';
import { canMove } from '@/server/states';
import { proxy } from '@/proxy';
import { NextRequest } from 'next/server';
import { codeOf, PASSWORD, person, project, setupOwner } from './helpers';
import { request } from './request';

let a: Actor, p: ProjectRow, q: ProjectRow;
const loginAs = async (email: string, password = PASSWORD, totp?: string) => { request.cookies.clear(); return auth.login({ email, password, totp }); };

describe('Einrichtung und Anmeldung', () => {
  it('braucht das SETUP_TOKEN und lässt nur eine Einrichtung zu', async () => {
    expect(await auth.isSetUp()).toBe(false); expect(await codeOf(auth.require())).toContain('NEXT_REDIRECT');
    const i = { name: 'Olga', email: 'owner@example.com', password: PASSWORD, demoData: false };
    expect(await codeOf(auth.setup({ ...i, setupToken: 'falsch' }))).toBe('invalid_setup_token'); expect(await codeOf(auth.setup({ ...i, password: 'kurz', setupToken: process.env.SETUP_TOKEN! }))).toBe('weak_password');
    const r = await Promise.all([1, 2, 3].map((n) => codeOf(auth.setup({ ...i, email: `owner${n}@example.com`, setupToken: process.env.SETUP_TOKEN! })))); expect(r.filter((x) => x === 'ok').length).toBe(1); expect(await db.user.count()).toBe(1);
    await db.user.updateMany({ data: { email: 'owner@example.com' } }); await loginAs('owner@example.com'); a = (await auth.current())!;
    expect(a).toMatchObject({ role: 'owner', projectIds: null }); expect(a.permissions).toContain('provider.live'); expect(request.lastCookie!.options).toMatchObject({ httpOnly: true, sameSite: 'lax' });
    const row = await db.user.findFirstOrThrow(); expect(row.passwordHash).toMatch(/^scrypt\$/); expect(await verifyPassword(PASSWORD, row.passwordHash)).toBe(true); expect(await verifyPassword('x', row.passwordHash)).toBe(false);
    expect(JSON.stringify(await db.session.findMany())).not.toContain(request.cookies.get('ayvo_session')!);
    p = await project(a, 'Eins'); q = await project(a, 'Zwei');
  });
  it('prüft CSRF-Token und Herkunft', async () => {
    expect((await auth.requireAction(a.csrfToken, 'payments.write')).id).toBe(a.id); expect(await codeOf(auth.requireAction('falsch'))).toBe('bad_csrf'); expect(await codeOf(auth.requireAction(undefined as never))).toBe('bad_csrf');
    const good = request.headers;
    for (const origin of ['https://boese.example', 'null', null]) { request.headers = new Headers({ host: 'localhost:3200', ...(origin ? { origin } : {}) }); expect(await codeOf(auth.requireAction(a.csrfToken))).toBe('bad_origin'); expect(await codeOf(auth.login({ email: 'x@example.com', password: 'x' }))).toBe('bad_origin'); }
    request.headers = good; request.cookies.clear(); expect(await codeOf(auth.requireAction(a.csrfToken))).toBe('unauthenticated');
  });
  it('sperrt nach falschen Passwörtern, auch parallel', async () => {
    const u = await person(a, 'support', [p.id]);
    const r = await Promise.all(Array.from({ length: 12 }, () => codeOf(loginAs(u.email, 'falsch falsch')))); expect(r.filter((x) => x === 'invalid_credentials').length).toBe(5); expect(r.filter((x) => x === 'locked').length).toBe(7);
    expect(await codeOf(loginAs(u.email))).toBe('locked'); expect(await codeOf(loginAs('gibtsnicht@example.com'))).toBe('invalid_credentials');
    await db.rateLimit.deleteMany();
  });
  it('nimmt jeden Zwei-Faktor-Code nur einmal', async () => {
    const u = await person(a, 'developer', [p.id]), { secret, uri } = await auth.startTotp(u); expect(uri).toContain('otpauth://totp/'); expect(await codeOf(auth.enableTotp(u, '000000'))).toBe('invalid_totp');
    await auth.enableTotp(u, totpAt(secret, totpStep() - 1)); expect(JSON.stringify(await db.user.findUnique({ where: { id: u.id } }))).not.toContain(secret);
    expect(await loginAs(u.email)).toEqual({ ok: false, needsTotp: true }); expect(await auth.current()).toBeNull(); const code = totpAt(secret, totpStep());
    expect(await loginAs(u.email, PASSWORD, code)).toEqual({ ok: true }); expect(await codeOf(loginAs(u.email, PASSWORD, code))).toBe('invalid_totp');
  });
  it('setzt Passwörter nur mit frischem Link zurück und beendet Sitzungen', async () => {
    const u = await person(a, 'support'); await auth.requestPasswordReset('niemand@example.com'); await auth.requestPasswordReset(u.email); expect(await db.passwordReset.count()).toBe(0); // ohne SMTP kein Link
    const token = new URL(await createResetLink(u.id)).searchParams.get('token')!; expect(JSON.stringify(await db.passwordReset.findMany())).not.toContain(token);
    const next = 'Ganz-Neues-Passwort-7', r = await Promise.all([1, 2].map(() => codeOf(auth.resetPassword({ token, password: next })))); expect(r.sort()).toEqual(['invalid_token', 'ok']);
    expect(await auth.current()).toBeNull(); expect(await codeOf(loginAs(u.email))).toBe('invalid_credentials'); expect(await loginAs(u.email, next)).toEqual({ ok: true });
  });
});

describe('Rollen und Projekte', () => {
  it('hält Support beim Lesen und Developer bei seinen Projekten', async () => {
    const sup = await person(a, 'support', [p.id]), dev = await person(a, 'developer', [p.id]);
    const mine = await payments.create(a, { projectId: p.id, amountMinor: 100 }), foreign = await payments.create(a, { projectId: q.id, amountMinor: 100, customer: { email: 'geheim@example.com' } });
    for (const run of [() => payments.create(sup, { projectId: p.id, amountMinor: 1 }), () => payments.cancel(sup, mine.id), () => refunds.create(sup, { paymentId: mine.id, idempotencyKey: 'x' }), () => customers.create(sup, { projectId: p.id, email: 'x@example.com' }), () => apiKeys.list(sup), () => logs.requests(sup, {}), () => webhooks.list(sup, 'DEMO'), () => users.list(sup), () => provider.setMode(sup, { mode: 'DEMO' }), () => demo.reset(sup), () => refunds.create(dev, { paymentId: mine.id, idempotencyKey: 'x' }), () => provider.saveKey(dev, 'test_x'), () => logs.audit(dev, {}), () => projects.update(dev, p.id, { name: 'x' })]) expect(await codeOf(run())).toBe('forbidden');
    expect((await payments.get(sup, mine.id)).id).toBe(mine.id);
    for (const run of [() => payments.get(dev, foreign.id), () => payments.cancel(dev, foreign.id), () => customers.get(dev, foreign.customer!.id), () => projects.get(dev, q.id, 'DEMO'), () => apiKeys.create(dev, { projectId: q.id, name: 'x', environment: 'DEMO', permissions: ['payments:read'] }), () => webhooks.create(dev, { projectId: q.id, environment: 'DEMO', url: 'https://example.com', events: ['payment.paid'] }), () => products.create(dev, { projectId: q.id, name: 'x', type: 'ONE_TIME', amountMinor: 1, currency: 'EUR' })]) expect(await codeOf(run())).toBe('not_found');
    expect((await payments.list(dev, 'DEMO', { projectId: q.id })).total).toBe(0); expect((await payments.list(dev, 'DEMO', {})).items.every((x) => x.project.id === p.id)).toBe(true); expect((await search.all(dev, 'DEMO', 'geheim')).length).toBe(0); expect(await payments.csv(dev, 'DEMO', {})).not.toContain('geheim');
    expect((await overview.get(dev, { env: 'DEMO', from: '2020-01-01', to: '2020-02-01', projectId: q.id })).latest).toEqual([]); expect((await projects.list(dev, 'DEMO')).length).toBe(1);
    const none = await person(a, 'support'); expect((await payments.list(none, 'DEMO', {})).total).toBe(0);
  });
  it('schützt Owner vor Admins und den letzten Owner', async () => {
    const adm = await person(a, 'admin'); expect(adm.permissions).not.toContain('provider.live'); expect(await codeOf(users.create(adm, { name: 'X', email: 'x@example.com', role: 'owner', password: PASSWORD, projectIds: [] }))).toBe('forbidden');
    expect(await codeOf(users.update(adm, a.id, { active: false }))).toBe('forbidden'); expect(await codeOf(users.remove(adm, a.id))).toBe('forbidden'); expect(await codeOf(users.update(a, a.id, { role: 'admin' }))).toBe('self');
    await users.update(a, adm.id, { active: false }); expect(await auth.current()).toBeNull(); expect(await codeOf(loginAs(adm.email))).toBe('invalid_credentials');
  });
});

describe('SSRF-Schutz', () => {
  it.each(['0.0.0.0', '10.1.2.3', '100.100.100.200', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '198.18.0.1', '224.0.0.1', '255.255.255.255', '::', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '64:ff9b:1::1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'fe80::1%eth0', 'ff02::1', '2002:7f00:1::', '2001:0:1::1', '2001:db8::1', 'quatsch'])('sperrt %s', (ip) => expect(isPublicIp(ip)).toBe(false));
  it.each(['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1111', '2a00:1450:4001::1'])('erlaubt %s', (ip) => expect(isPublicIp(ip)).toBe(true));
  it('prüft Schreibweisen, DNS und Protokoll', async () => {
    process.env.ALLOW_INSECURE_WEBHOOKS = '0'; resetEnv(); const dns = (...l: string[]) => async () => l.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
    for (const u of ['http://example.com', 'https://127.0.0.1', 'https://2130706433', 'https://0x7f.1', 'https://0177.0.0.1', 'https://[::1]', 'https://[::ffff:169.254.169.254]', 'https://user:pw@example.com', 'ftp://example.com', 'file:///etc/passwd', 'https://']) expect(await codeOf(checkUrl(u, dns('8.8.8.8'))), u).toBe('webhook_url_blocked');
    expect(await codeOf(checkUrl('https://intern.example', dns('10.0.0.1')))).toBe('webhook_url_blocked'); expect(await codeOf(checkUrl('https://halb.example', dns('8.8.8.8', '127.0.0.1')))).toBe('webhook_url_blocked'); expect(await codeOf(checkUrl('https://leer.example', dns()))).toBe('webhook_url_blocked');
    expect((await checkUrl('https://gut.example/x', dns('8.8.8.8'))).address).toBe('8.8.8.8'); process.env.ALLOW_INSECURE_WEBHOOKS = '1'; resetEnv();
  });
});

describe('Bausteine', () => {
  it('rechnet Beträge und Zeiten genau', () => {
    expect([parseValue('4.99'), parseValue('0.01'), parseValue('1000000.00')]).toEqual([499, 1, 100_000_000]); expect([formatValue(499), formatValue(5), formatValue(100)]).toEqual(['4.99', '0.05', '1.00']); expect(() => parseValue('1000000.01')).toThrow();
    expect(addInterval(new Date('2026-01-31T10:00:00Z'), '1 month').toISOString()).toBe('2026-02-28T10:00:00.000Z'); expect(parseInterval('1 year').text).toBe('12 months'); expect(berlinStart('2026-07-01').toISOString()).toBe('2026-06-30T22:00:00.000Z'); expect(berlinStart('2026-12-25').toISOString()).toBe('2026-12-24T23:00:00.000Z');
    expect(canMove('PAID', 'PENDING')).toBe(false); expect(canMove('PAID', 'FAILED')).toBe(false); expect(canMove('EXPIRED', 'PAID')).toBe(true); expect(canMove('REFUNDED', 'PAID')).toBe(false);
  });
  it('schwärzt Geheimnisse in Logs', () => {
    const s = JSON.stringify(redact({ msg: `Bearer ayvo_live_${'a'.repeat(43)}`, apiKey: 'x', nested: { password: 'y', text: `key test_${'b'.repeat(30)} an max@example.com` } })); expect(s).not.toMatch(/a{43}|b{30}|max@|"y"|"x"/); expect(redactText('postgresql://u:geheim@h/db')).not.toContain('geheim');
  });
  it('prüft die Umgebung mit klarer Meldung', () => {
    const keep = { ...process.env }; const bad = (o: Record<string, string>) => { Object.assign(process.env, keep, o); resetEnv(); try { env(); return ''; } catch (e) { return (e as Error).message; } };
    expect(bad({ ENCRYPTION_KEY: 'kurz' })).toContain('ENCRYPTION_KEY: muss genau 32 Byte'); expect(bad({ NODE_ENV: 'production', APP_URL: 'http://payment.example.com' })).toContain('https'); expect(bad({ MOLLIE_LIVE_KEY: 'test_abcdefghijklmnopqrstuvwxyz' })).toContain('live_');
    for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); resetEnv();
  });
  it('verteilt die Adressen und setzt die CSP', () => {
    Object.assign(process.env, { API_URL: 'https://api.payment.example', DOCS_URL: 'https://docs.payment.example', HOOKS_URL: 'https://hooks.payment.example' }); const at = (h: string, path: string) => proxy(new NextRequest(`https://${h}${path}`, { headers: { host: h } }));
    expect(at('api.payment.example', '/login').status).toBe(404); expect(at('api.payment.example', '/api/v1/payments').status).toBe(200); expect(at('hooks.payment.example', '/api/v1/payments').status).toBe(404); expect(at('hooks.payment.example', '/hooks/mollie/test').status).toBe(200);
    expect(at('docs.payment.example', '/').headers.get('x-middleware-rewrite')).toContain('/docs'); expect(at('docs.payment.example', '/login').headers.get('location')).toContain('localhost:3200/login');
    const csp = at('localhost:3200', '/').headers.get('content-security-policy')!; expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/); expect(csp).toContain("frame-ancestors 'none'"); expect(csp.split('script-src')[1]!.split(';')[0]).not.toContain('unsafe');
  });
});
