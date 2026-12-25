import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { api, sAmount, sText } from '@/server/api';
import { ownPayment } from '@/server/api-lookups';
import { AppError } from '@/server/errors';
import { parseValue } from '@/server/money';
import { refund } from '@/server/services/core';
import { publicRefund } from '@/server/services/serialize';

const Body = z.strictObject({ amount: sAmount.optional(), reason: sText(255).optional() });
export const POST = api({ scope: 'refunds:write', body: true, async run(c) {
  const b = Body.parse(c.body), p = await ownPayment(c);
  if (b.amount && b.amount.currency !== p.currency) throw new AppError('currency_mismatch', `Die Zahlung ist in ${p.currency}.`, 400, { 'amount.currency': `Muss ${p.currency} sein` });
  const r = await refund({ paymentId: p.id, amountMinor: b.amount ? parseValue(b.amount.value) : undefined, reason: b.reason, idempotencyKey: `api:${c.seed ?? randomUUID()}`, createdById: `api:${c.key.id}` });
  const now = await ownPayment(c);
  return { status: 201, body: { success: true, environment: c.environment.toLowerCase(), livemode: c.environment === 'LIVE', ...publicRefund(r), paymentStatus: now.status.toLowerCase() } };
} });
