import { api } from '@/server/api';
import { ownCustomer } from '@/server/api-lookups';
import { publicCustomer } from '@/server/services/serialize';

export const GET = api({ scope: 'customers:read', async run(c) { return { body: { success: true, ...publicCustomer({ ...(await ownCustomer(c)), project: c.project }) } }; } });
