import { api } from '@/server/api';
import { ownPayment } from '@/server/api-lookups';
import { cancelPayment } from '@/server/services/core';
import { providerAppError } from '@/server/services/provider';
import { publicPayment } from '@/server/services/serialize';

export const POST = api({ scope: 'payments:write', async run(c) {
  const p = await ownPayment(c);
  try { await cancelPayment(p.id); } catch (e) { throw providerAppError(e); }
  return { body: { success: true, ...publicPayment({ ...(await ownPayment(c)), project: c.project }) } };
} });
