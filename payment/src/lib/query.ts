import type { ListQuery } from '@/server/contract';
import { dayEnd, dayStart } from './range';

export type Search = Promise<Record<string, string | string[] | undefined>>;
export async function readSearch(search: Search): Promise<Record<string, string | undefined>> {
  const raw = await search;
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, (Array.isArray(v) ? v[0] : v)?.slice(0, 200) || undefined]));
}
export const PAGE_SIZE = 25;
/** Adresszeile → Abfrage: seite, q, projekt, von, bis, sort ("createdAt-desc") */
export function listQuery(s: Record<string, string | undefined>): ListQuery {
  const page = Math.max(1, Math.min(10_000, Number.parseInt(s.seite ?? '1', 10) || 1));
  const [sort, dir] = (s.sort ?? '').split('-');
  return {
    page, pageSize: PAGE_SIZE, q: s.q, projectId: s.projekt, from: dayStart(s.von), to: dayEnd(s.bis),
    ...(sort && /^[a-zA-Z]+$/.test(sort) ? { sort, dir: dir === 'asc' ? 'asc' as const : 'desc' as const } : {}),
  };
}
export function withParams(path: string, s: Record<string, string | undefined>, change: Record<string, string | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...s, ...change })) if (v) p.set(k, v);
  const text = p.toString();
  return text ? `${path}?${text}` : path;
}
