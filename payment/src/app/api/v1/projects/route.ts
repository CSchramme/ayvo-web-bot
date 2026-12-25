import { api, listBody, listQuery } from '@/server/api';
import { publicProject } from '@/server/services/serialize';

// Ein Schlüssel gehört zu genau einem Projekt, deshalb steht hier immer nur dieses.
export const GET = api({ scope: 'projects:read', async run(c) { const q = listQuery(c.url); return { body: listBody(c, q, 1, q.page === 1 ? [publicProject(c.project)] : []) }; } });
