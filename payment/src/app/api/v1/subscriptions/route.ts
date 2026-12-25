import { z } from 'zod';
import { api, assertOwnProject, listBody, listQuery, sAmount, sText, sUrl } from '@/server/api';
import { dateRange } from '@/server/access';
import { db } from '@/server/db';
import { AppError } from '@/server/errors';
import { parseValue } from '@/server/money';
import { createSubscription } from '@/server/services/customers';
import { publicSubscription } from '@/server/services/serialize';

const Body = z.strictObject({ projectId: sText(100).optional(), customerId: sText(60), productId: sText(60).optional(), amount: sAmount.optional(), interval: sText(20).optional(), description: sText(255).optional(), returnUrl: sUrl.optional() })
  .refine((b) => b.productId || (b.amount && b.interval), { path: ['productId'], message: 'productId oder amount mit interval ist nötig' });
export const POST = api({ scope: 'subscriptions:write', body: true, async run(c) {
  const b = Body.parse(c.body);
  assertOwnProject(c, b.projectId);
  const r = await createSubscription({ projectId: c.project.id, environment: c.environment, customerId: b.customerId, productId: b.productId, ...(b.productId ? {} : { amountMinor: parseValue(b.amount!.value), currency: b.amount!.currency, interval: b.interval }), description: b.description, returnUrl: b.returnUrl, seed: c.seed ?? undefined });
  const s = await db.subscription.findUniqueOrThrow({ where: { id: r.id } });
  return { status: 201, body: { success: true, ...publicSubscription({ ...s, project: c.project }), checkoutUrl: r.checkoutUrl } };
} });
const STATES = ['pending', 'active', 'past_due', 'canceled', 'completed'] as const;
export const GET = api({ scope: 'subscriptions:read', async run(c) {
  const q = listQuery(c.url, ['status', 'customerId']), status = q.get('status');
  assertOwnProject(c, q.get('projectId'));
  if (status && !(STATES as readonly string[]).includes(status)) throw new AppError('validation_error', `status: unbekannter Wert. Erlaubt: ${STATES.join(', ')}`, 400);
  const where = { projectId: c.project.id, environment: c.environment, ...dateRange(q), ...(status ? { status: status.toUpperCase() as 'ACTIVE' } : {}), ...(q.get('customerId') ? { customerId: q.get('customerId') } : {}) };
  const [rows, total] = await Promise.all([db.subscription.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: q.skip, take: q.take }), db.subscription.count({ where })]);
  return { body: listBody(c, q, total, rows.map((s) => publicSubscription({ ...s, project: c.project }))) };
} });
