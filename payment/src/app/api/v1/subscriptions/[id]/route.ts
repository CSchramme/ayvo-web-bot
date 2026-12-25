import { api } from '@/server/api';
import { ownSubscription } from '@/server/api-lookups';
import { publicSubscription } from '@/server/services/serialize';

export const GET = api({ scope: 'subscriptions:read', async run(c) { return { body: { success: true, ...publicSubscription({ ...(await ownSubscription(c)), project: c.project }) } }; } });
