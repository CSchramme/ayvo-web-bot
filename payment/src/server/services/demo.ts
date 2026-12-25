import type { PaymentStatus, Prisma } from '@/generated/prisma/client';
import { need } from '../access';
import type { Services } from '../contract';
import { encrypt, randomId, randomToken } from '../crypto';
import { db, lock } from '../db';
import { conflict } from '../errors';
import { API_SCOPES, WEBHOOK_EVENTS } from '../permissions';
import { SETTLED } from '../states';
import { audit } from '../support';
import { DAY, HOUR, MIN, addInterval } from '../time';
import { newApiKey, uniqueSlug } from './catalog';
import { newId } from './core';
import { buildPayload } from './outbox';
import { publicPayment } from './serialize';

// Beispieldaten für DEMO. Alles trägt isDemoData bzw. hängt an einem Projekt mit isDemoData.
const PROJECTS = [
  { name: 'Demo: Ayvo Smart Home', description: 'Zubehör und Dienste fürs vernetzte Zuhause', primaryColor: '#f4f5f7', accentColor: '#5aa9ff', products: [['Hub Mini', 'ONE_TIME', 7900, null], ['Komfortpaket', 'RECURRING', 999, '1 month']] },
  { name: 'Demo: Alltag App', description: 'Familienplaner mit Einkaufslisten und Kalender', primaryColor: '#f4f5f7', accentColor: '#5dd68a', products: [['Premium Mitgliedschaft', 'RECURRING', 499, '1 month'], ['Premium Jahr', 'RECURRING', 4990, '12 months']] },
  { name: 'Demo: Online-Shop', description: 'Kleidung und Ausstattung', primaryColor: '#f4f5f7', accentColor: '#f0a35e', products: [['Pullover Graphit', 'ONE_TIME', 5990, null], ['Thermobecher', 'ONE_TIME', 2450, null]] },
] as const;
const PEOPLE = ['Lena Hoffmann', 'Jonas Becker', 'Mia Schneider', 'Paul Wagner', 'Emma Fischer', 'Noah Weber', 'Sophie Braun', 'Elias Koch', 'Clara Richter', 'Ben Krüger', 'Ida Neumann', 'Felix Vogt'];
// Tage zurück, Kunde, Produkt im Projekt, Zustand, Zahlungsart, erstatteter Betrag
const PAYMENTS: [number, number, 0 | 1, PaymentStatus, string, number?][] = [
  [0.2, 0, 0, 'PAID', 'creditcard'], [0.6, 1, 0, 'CREATED', ''], [1.1, 2, 0, 'PAID', 'paypal'], [1.9, 5, 1, 'PAID', 'applepay'], [2.4, 3, 0, 'FAILED', 'creditcard'], [3.2, 8, 0, 'PAID', 'klarna'], [4.0, 11, 0, 'PENDING', 'banktransfer'],
  [5.3, 6, 0, 'PAID', 'creditcard'], [6.1, 4, 0, 'PAID', 'paypal'], [7.4, 9, 0, 'PARTIALLY_REFUNDED', 'creditcard', 2000], [8.8, 2, 1, 'PAID', 'ideal'], [10.2, 7, 0, 'CANCELED', ''], [11.5, 5, 0, 'PAID', 'paypal'], [13.0, 10, 0, 'PAID', 'directdebit'],
  [14.6, 0, 0, 'REFUNDED', 'creditcard', 7900], [16.1, 11, 1, 'PAID', 'creditcard'], [17.9, 8, 1, 'EXPIRED', ''], [19.3, 3, 0, 'PAID', 'eps'], [21.0, 2, 0, 'PAID', 'klarna'], [23.2, 6, 0, 'PAID', 'creditcard'], [25.5, 5, 0, 'PARTIALLY_REFUNDED', 'paypal', 1500],
];
// Kunde, Produktnummer, Zustand, Tage seit Beginn
const SUBS: [number, number, 'ACTIVE' | 'PAST_DUE' | 'CANCELED', number][] = [[0, 1, 'ACTIVE', 12], [1, 0, 'ACTIVE', 20], [4, 1, 'ACTIVE', 45], [7, 0, 'CANCELED', 38]];

export async function seedDemo(userId: string | null) {
  const slugs = await Promise.all(PROJECTS.map((p) => uniqueSlug(p.name.replace('Demo: ', 'demo '))));
  await db.$transaction(async (tx) => {
    await lock(tx, 'demo-data');
    if (await tx.project.count({ where: { isDemoData: true, deletedAt: null } })) throw conflict('already_seeded', 'Es gibt schon Demo-Daten. Setze sie zuerst zurück.');
    const now = Date.now(), ago = (days: number, plus = 0) => new Date(now - days * DAY + plus), mark = { environment: 'DEMO' as const, isDemoData: true };
    const projects = await Promise.all(PROJECTS.map((p, i) => tx.project.create({ data: { slug: slugs[i]!, name: p.name, description: p.description, primaryColor: p.primaryColor, accentColor: p.accentColor, supportEmail: 'hilfe@example.com', websiteUrl: 'https://example.com/', isDemoData: true, createdAt: ago(60 - i) } })));
    const products = PROJECTS.map((p, i) => p.products.map(([name, type, amountMinor, interval]) => ({ id: `prod_${randomId(20)}`, projectId: projects[i]!.id, name, type, amountMinor, interval, currency: 'EUR', isDemoData: true, createdAt: ago(58) })));
    await tx.product.createMany({ data: products.flat() });
    const people = PEOPLE.map((name, i) => ({ id: newId('DEMO', 'cus'), projectId: projects[i % 3]!.id, name, email: `${name.toLowerCase().replace('ü', 'ue').replace(' ', '.')}@example.com`, company: i % 5 === 3 ? 'Beispiel GmbH' : null, ...mark, createdAt: ago(55 - i * 2) }));
    await tx.customer.createMany({ data: people });

    const pays: Prisma.PaymentCreateManyInput[] = [], events: Prisma.PaymentEventCreateManyInput[] = [], attempts: Prisma.ProviderAttemptCreateManyInput[] = [], refunds: Prisma.RefundCreateManyInput[] = [];
    const add = (days: number, c: number, product: (typeof products)[number][number], status: PaymentStatus, method: string, refunded = 0, sub?: string) => {
      const id = newId('DEMO'), pid = `demo_tr_${randomId(16)}`, createdAt = ago(days), done = new Date(createdAt.getTime() + 2 * MIN), paid = SETTLED.includes(status), base = paid ? 'PAID' : status;
      pays.push({ id, projectId: product.projectId, provider: 'DEMO', providerPaymentId: pid, customerId: people[c]!.id, productId: product.id, subscriptionId: sub ?? null, orderId: sub ? null : `DEMO-${1000 + pays.length}`, description: product.name, amountMinor: product.amountMinor, refundedMinor: refunded, currency: 'EUR', method: method || null, status, failureReason: status === 'FAILED' ? 'Die Zahlung wurde abgelehnt (Demo)' : null, checkoutToken: randomToken(24), ...mark, createdAt, paidAt: paid ? done : null, expiresAt: status === 'CREATED' || status === 'PENDING' ? new Date(now + 7 * DAY) : new Date(createdAt.getTime() + DAY) });
      attempts.push({ paymentId: id, provider: 'DEMO', environment: 'DEMO', providerPaymentId: pid, status: base, createdAt });
      events.push({ paymentId: id, type: 'payment.created', status: 'CREATED', message: 'Zahlung angelegt', createdAt });
      if (base !== 'CREATED') events.push({ paymentId: id, type: `payment.${base.toLowerCase()}`, status: base, message: 'Beispieldaten', createdAt: done });
      if (refunded) {
        const at = new Date(Math.min(now - MIN, createdAt.getTime() + 20 * HOUR));
        refunds.push({ id: newId('DEMO', 're'), paymentId: id, environment: 'DEMO', provider: 'DEMO', providerRefundId: `demo_re_${randomId(16)}`, amountMinor: refunded, currency: 'EUR', reason: refunded === product.amountMinor ? 'Artikel zurückgegeben' : 'Kulanz', status: 'SUCCEEDED', createdById: userId, createdAt: at });
        events.push({ paymentId: id, type: 'payment.refunded', status, message: 'Erstattet', createdAt: at });
      }
    };
    for (const [d, c, k, s, m, r] of PAYMENTS) add(d, c, products[c % 3]![k]!, s, m, r);
    const subs = SUBS.map(([c, k, status, d]) => { const p = products[c % 3]![k]!; const start = ago(d); let next = addInterval(start, p.interval!); while (next.getTime() < now + DAY) next = addInterval(next, p.interval!); return { id: newId('DEMO', 'sub'), c, d, p, row: { projectId: p.projectId, provider: 'DEMO' as const, providerSubscriptionId: `demo_sub_${randomId(16)}`, customerId: people[c]!.id, productId: p.id, description: p.name, amountMinor: p.amountMinor, currency: 'EUR', interval: p.interval!, status, nextPaymentAt: status === 'CANCELED' ? null : next, canceledAt: status === 'CANCELED' ? ago(9) : null, ...mark, createdAt: start } }; });
    await tx.subscription.createMany({ data: subs.map((s) => ({ id: s.id, ...s.row })) });
    for (const s of subs) add(s.d, s.c, s.p, 'PAID', 'directdebit', 0, s.id); // 21 + 4 = 25 Zahlungen
    await tx.payment.createMany({ data: pays });
    await tx.providerAttempt.createMany({ data: attempts }); await tx.paymentEvent.createMany({ data: events }); await tx.refund.createMany({ data: refunds });

    const keys = await Promise.all(projects.map((p) => tx.apiKey.create({ data: { projectId: p.id, name: 'Beispiel (zum Benutzen erneuern)', environment: 'DEMO', permissions: [...API_SCOPES], ...newApiKey('DEMO').data, createdAt: ago(50) } })));
    // Abgeschaltet, damit aus Beispieldaten nie eine Anfrage nach draußen geht
    const hooks = await Promise.all(projects.map((p) => tx.webhookEndpoint.create({ data: { projectId: p.id, environment: 'DEMO', url: 'https://example.com/webhooks/ayvo', secretEnc: encrypt(`whsec_${randomToken(32)}`, 'webhook'), events: [...WEBHOOK_EVENTS], active: false, createdAt: ago(50) } })));
    const full = await tx.payment.findMany({ where: { id: { in: pays.map((p) => p.id) }, status: { in: ['PAID', 'FAILED', 'CANCELED'] } }, include: { project: { select: { slug: true } } }, orderBy: { createdAt: 'desc' }, take: 12 });
    await tx.webhookDelivery.createMany({ data: full.map((p, i) => {
      const type = `payment.${p.status.toLowerCase()}`, bad = i === 4, createdAt = new Date(p.createdAt.getTime() + 2 * MIN), payload = { ...buildPayload(type, 'DEMO', { payment: publicPayment(p) as Prisma.InputJsonObject }), createdAt: createdAt.toISOString() };
      return { endpointId: hooks[projects.findIndex((x) => x.id === p.projectId)]!.id, eventId: payload.id, eventType: type, payload, status: bad ? ('FAILED' as const) : ('DELIVERED' as const), attempts: bad ? 8 : i === 2 ? 2 : 1, responseStatus: bad ? 500 : 200, responseMs: 80 + ((i * 37) % 160), error: bad ? 'Antwort 500' : null, createdAt, deliveredAt: bad ? null : createdAt };
    }) });
    const calls: [string, string, number, string | null][] = [['POST', '/api/v1/payments', 201, null], ['GET', '/api/v1/payments', 200, null], ['GET', '/api/v1/customers', 200, null], ['POST', '/api/v1/payments', 400, 'validation_error'], ['GET', '/api/v1/subscriptions', 200, null], ['GET', '/api/v1/payments/unbekannt', 404, 'not_found']];
    await tx.apiRequestLog.createMany({ data: Array.from({ length: 30 }, (_, i) => { const [method, path, status, errorCode] = calls[i % calls.length]!, k = i % 3; return { projectId: projects[k]!.id, apiKeyId: keys[k]!.id, environment: 'DEMO' as const, method, path, status, errorCode, durationMs: 14 + ((i * 53) % 130), isDemoData: true, createdAt: ago(i * 0.45 + 0.05) }; }) });
    await audit(tx, userId, 'demo.seeded');
  }, { timeout: 30_000 });
}

export const demo: Services['demo'] = {
  async seeded() { return (await db.project.count({ where: { isDemoData: true, deletedAt: null } })) > 0; },
  async seed(a) { need(a, 'demo.manage'); await seedDemo(a.id); },
  /** Löscht nur Markiertes. Enthält ein Demo-Projekt inzwischen Test- oder Live-Zahlungen, bleibt es mit diesen bestehen. */
  async reset(a) {
    need(a, 'demo.manage');
    await db.$transaction(async (tx) => {
      await lock(tx, 'demo-data');
      const list = await tx.project.findMany({ where: { isDemoData: true }, select: { id: true } }), ids = list.map((p) => p.id);
      // Alles aus DEMO in Demo-Projekten, auch selbst angelegte Demo-Zahlungen dort
      const inDemo = { environment: 'DEMO' as const, projectId: { in: ids } };
      await tx.refund.deleteMany({ where: { environment: 'DEMO', payment: inDemo } });
      await tx.payment.deleteMany({ where: inDemo }); await tx.subscription.deleteMany({ where: inDemo }); await tx.customer.deleteMany({ where: inDemo });
      await tx.apiRequestLog.deleteMany({ where: { projectId: { in: ids }, OR: [{ environment: 'DEMO' }, { isDemoData: true }] } });
      const keep = new Set<string>();
      for (const id of ids) {
        const where = { projectId: id };
        if ((await tx.payment.count({ where })) || (await tx.customer.count({ where })) || (await tx.subscription.count({ where }))) keep.add(id);
      }
      const gone = ids.filter((id) => !keep.has(id));
      await tx.apiRequestLog.updateMany({ where: { projectId: { in: gone } }, data: { projectId: null } });
      await tx.product.deleteMany({ where: { projectId: { in: gone } } });
      await tx.project.deleteMany({ where: { id: { in: gone } } });
      await tx.webhookEndpoint.deleteMany({ where: { environment: 'DEMO', projectId: { in: [...keep] } } });
      await tx.project.updateMany({ where: { id: { in: [...keep] } }, data: { isDemoData: false } });
      await audit(tx, a.id, 'demo.reset', null, { projekte: gone.length, behalten: keep.size });
    }, { timeout: 30_000 });
  },
};
