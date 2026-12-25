import { z } from 'zod';
import { api, assertOwnProject, listBody, listQuery, sEmail, sMeta, sText } from '@/server/api';
import { dateRange } from '@/server/access';
import { db } from '@/server/db';
import { createCustomer } from '@/server/services/customers';
import { publicCustomer } from '@/server/services/serialize';

const Body = z.strictObject({ projectId: sText(100).optional(), email: sEmail, name: sText(120).optional(), phone: sText(40).optional(), company: sText(120).optional(), metadata: sMeta.optional() });
export const POST = api({ scope: 'customers:write', body: true, async run(c) {
  const { projectId, ...b } = Body.parse(c.body);
  assertOwnProject(c, projectId);
  return { status: 201, body: { success: true, ...publicCustomer(await createCustomer({ ...b, projectId: c.project.id, environment: c.environment })) } };
} });
export const GET = api({ scope: 'customers:read', async run(c) {
  const q = listQuery(c.url, ['email']);
  assertOwnProject(c, q.get('projectId'));
  const where = { projectId: c.project.id, environment: c.environment, deletedAt: null, ...dateRange(q), ...(q.get('email') ? { email: q.get('email')!.trim().toLowerCase() } : {}) };
  const [rows, total] = await Promise.all([db.customer.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: q.skip, take: q.take }), db.customer.count({ where })]);
  return { body: listBody(c, q, total, rows.map((x) => publicCustomer({ ...x, project: c.project }))) };
} });
