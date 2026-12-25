import type { Prisma } from '@/generated/prisma/client';
import type { Actor, ListQuery } from './contract';
import { AppError, forbidden, notFound } from './errors';
import type { AppPermission } from './permissions';
import { parseBound } from './time';

/** Jeder Dienst prüft selbst, nicht nur die Oberfläche. */
export function need(a: Actor, p: AppPermission) { if (!a.permissions.includes(p)) throw forbidden(); }
export const canSee = (a: Actor, projectId: string) => a.projectIds === null || a.projectIds.includes(projectId);
/** Fremde Projekte verhalten sich, als gäbe es sie nicht. */
export function assertProject(a: Actor, projectId: string, what?: string) { if (!canSee(a, projectId)) throw notFound(what); }
/** Filter auf die erlaubten Projekte. Ein nicht erlaubter Wunschfilter ergibt eine leere Liste. */
export function projectScope(a: Actor, wanted?: string): { projectId?: string | { in: string[] } } {
  if (wanted) return canSee(a, wanted) ? { projectId: wanted } : { projectId: { in: [] } };
  return a.projectIds === null ? {} : { projectId: { in: a.projectIds } };
}
export function paging(q: ListQuery, max = 100) {
  const n = (v: unknown, def: number, hi: number) => (Number.isInteger(v) && (v as number) > 0 ? Math.min(v as number, hi) : def);
  const page = n(q.page, 1, 100_000), pageSize = n(q.pageSize, 25, max);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
export function dateRange(q: ListQuery): { createdAt?: Prisma.DateTimeFilter } {
  const gte = parseBound(q.from, false), lte = parseBound(q.to, true);
  return gte || lte ? { createdAt: { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) } } : {};
}
export function order<T extends string>(q: ListQuery, allowed: readonly T[], def: T): Record<string, 'asc' | 'desc'>[] {
  const key = allowed.includes(q.sort as T) ? (q.sort as T) : def;
  const dir = q.dir === 'asc' ? 'asc' : 'desc';
  return key === ('id' as T) ? [{ id: dir }] : [{ [key]: dir }, { id: dir }];
}
export const search = (q?: string) => (q?.trim() ? q.trim().slice(0, 200) : undefined);
export const like = (q: string) => ({ contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const });

// Eingaben prüfen. Die Dienste vertrauen auch der eigenen Oberfläche nicht.
export function text(v: unknown, field: string, o: { min?: number; max: number; label: string }): string {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '';
  if (s.length < (o.min ?? 1)) throw new AppError('validation_error', `${o.label} fehlt${(o.min ?? 1) > 1 ? ' oder ist zu kurz' : ''}.`, 400, { [field]: 'Pflichtfeld' });
  if (s.length > o.max) throw new AppError('validation_error', `${o.label} ist zu lang (höchstens ${o.max} Zeichen).`, 400, { [field]: 'Zu lang' });
  return s;
}
export const optText = (v: unknown, field: string, o: { max: number; label: string }) => (v === undefined || v === null || String(v).trim() === '' ? null : text(v, field, o));
export function email(v: unknown, field = 'email'): string {
  const s = String(v ?? '').trim().toLowerCase();
  if (s.length > 254 || !/^[^\s@<>()[\],;:\\"]+@[^\s@<>()[\],;:\\"]+\.[^\s@<>()[\],;:\\".]{2,}$/.test(s)) throw new AppError('validation_error', 'Die E-Mail-Adresse ist ungültig.', 400, { [field]: 'Ungültige E-Mail-Adresse' });
  return s;
}
export function webUrl(v: unknown, field: string, label: string, httpsOnly = false): string | null {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const bad = () => new AppError('validation_error', `${label} muss eine vollständige Adresse mit ${httpsOnly ? 'https' : 'http(s)'} sein.`, 400, { [field]: 'Ungültige Adresse' });
  let u: URL;
  try { u = new URL(String(v).trim()); } catch { throw bad(); }
  if ((u.protocol !== 'https:' && (httpsOnly || u.protocol !== 'http:')) || u.username || u.password || u.href.length > 2000) throw bad();
  return u.href;
}
export function color(v: unknown, field: string): string {
  if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new AppError('validation_error', 'Farben brauchen die Form #a1b2c3.', 400, { [field]: 'Form #a1b2c3' });
  return v.toLowerCase();
}
