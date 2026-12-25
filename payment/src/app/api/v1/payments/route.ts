import { z } from 'zod';
import { api, assertOwnProject, listBody, listQuery, sAmount, sEmail, sMeta, sText, sUrl } from '@/server/api';
import { dateRange } from '@/server/access';
import { db } from '@/server/db';
import { AppError } from '@/server/errors';
import { parseValue } from '@/server/money';
import { createPayment } from '@/server/services/core';
import { publicPayment } from '@/server/services/serialize';
import type { Prisma } from '@/generated/prisma/client';
import type { PaymentStatus } from '@/server/contract';

const Body = z.strictObject({
  projectId: sText(100).optional(), productId: sText(60).optional(), orderId: sText(100).optional(), amount: sAmount.optional(), description: sText(255).optional(),
  customer: z.strictObject({ email: sEmail, name: sText(120).optional() }).optional(), customerId: sText(60).optional(), returnUrl: sUrl.optional(), cancelUrl: sUrl.optional(), metadata: sMeta.optional(),
}).refine((b) => b.productId || b.amount, { path: ['amount'], message: 'amount oder productId ist nötig' }).refine((b) => !(b.customer && b.customerId), { path: ['customerId'], message: 'Entweder customer oder customerId' });

export const POST = api({ scope: 'payments:write', body: true, async run(c) {
  const b = Body.parse(c.body);
  assertOwnProject(c, b.projectId);
  const product = b.productId ? await db.product.findFirst({ where: { id: b.productId, projectId: c.project.id, deletedAt: null, active: true } }) : null;
  if (b.productId && !product) throw new AppError('product_unavailable', 'Das Produkt gibt es nicht oder es ist deaktiviert.', 404, { productId: 'Nicht verfügbar' });
  const p = await createPayment({
    project: c.project, environment: c.environment, product, ...(product ? {} : { amountMinor: parseValue(b.amount!.value), currency: b.amount!.currency }), description: b.description, orderId: b.orderId, customer: b.customer, customerId: b.customerId,
    returnUrl: b.returnUrl, cancelUrl: b.cancelUrl, metadata: b.metadata, seed: c.seed ?? undefined,
  });
  return { status: 201, body: { success: true, ...publicPayment({ ...p, project: c.project }) } };
} });

const STATUS: Record<string, PaymentStatus[]> = { pending: ['CREATED', 'PENDING'], authorized: ['AUTHORIZED'], paid: ['PAID'], failed: ['FAILED'], canceled: ['CANCELED'], expired: ['EXPIRED'], partially_refunded: ['PARTIALLY_REFUNDED'], refunded: ['REFUNDED'] };
export const GET = api({ scope: 'payments:read', async run(c) {
  const q = listQuery(c.url, ['status', 'orderId', 'customerId', 'subscriptionId']);
  assertOwnProject(c, q.get('projectId'));
  const status = q.get('status')?.split(',').flatMap((s) => { if (!Object.hasOwn(STATUS, s)) throw new AppError('validation_error', `status: unbekannter Wert. Erlaubt: ${Object.keys(STATUS).join(', ')}`, 400); return STATUS[s]!; });
  const where: Prisma.PaymentWhereInput = { projectId: c.project.id, environment: c.environment, ...dateRange(q), ...(status ? { status: { in: status } } : {}), ...(q.get('orderId') ? { orderId: q.get('orderId') } : {}), ...(q.get('customerId') ? { customerId: q.get('customerId') } : {}), ...(q.get('subscriptionId') ? { subscriptionId: q.get('subscriptionId') } : {}) };
  const [rows, total] = await Promise.all([db.payment.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: q.skip, take: q.take }), db.payment.count({ where })]);
  return { body: listBody(c, q, total, rows.map((p) => publicPayment({ ...p, project: c.project }))) };
} });
