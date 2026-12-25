import { api } from '@/server/api';
import { ownSubscription } from '@/server/api-lookups';
import { cancelSubscription } from '@/server/services/core';
import { publicSubscription } from '@/server/services/serialize';

export const POST = api({ scope: 'subscriptions:write', async run(c) {
  await cancelSubscription((await ownSubscription(c)).id);
  return { body: { success: true, ...publicSubscription({ ...(await ownSubscription(c)), project: c.project }) } };
} });
