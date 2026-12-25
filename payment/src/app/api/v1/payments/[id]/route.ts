import { api } from '@/server/api';
import { ownPayment } from '@/server/api-lookups';
import { publicPayment, publicRefund } from '@/server/services/serialize';
import { db } from '@/server/db';

export const GET = api({ scope: 'payments:read', async run(c) {
  const p = await ownPayment(c);
  const refunds = await db.refund.findMany({ where: { paymentId: p.id }, orderBy: { createdAt: 'desc' } });
  return { body: { success: true, ...publicPayment({ ...p, project: c.project }), refunds: refunds.map(publicRefund) } };
} });
