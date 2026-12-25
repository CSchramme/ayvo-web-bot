import { z } from 'zod';
import { api, assertOwnProject, sText } from '@/server/api';
import { WEBHOOK_EVENTS } from '@/server/permissions';
import { createEndpoint } from '@/server/services/catalog';

const Body = z.strictObject({ projectId: sText(100).optional(), url: sText(2000), events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(20).optional() });
export const POST = api({ scope: 'webhooks:write', body: true, async run(c) {
  const b = Body.parse(c.body);
  assertOwnProject(c, b.projectId);
  const { row, secret } = await createEndpoint({ projectId: c.project.id, environment: c.environment, url: b.url, events: b.events ?? [...WEBHOOK_EVENTS] });
  return { status: 201, body: { success: true, webhookId: row.id, environment: c.environment.toLowerCase(), livemode: c.environment === 'LIVE', url: row.url, events: row.events, secret, createdAt: row.createdAt.toISOString() } };
} });
