import { api } from '@/server/api';
import { notFound } from '@/server/errors';
import { publicProject } from '@/server/services/serialize';

export const GET = api({ scope: 'projects:read', async run(c) {
  if (c.params.id !== c.project.id && c.params.id !== c.project.slug) throw notFound('Projekt');
  return { body: { success: true, ...publicProject(c.project) } };
} });
