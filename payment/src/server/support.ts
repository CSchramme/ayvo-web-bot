import type { Prisma } from '@/generated/prisma/client';
import { db, type Tx } from './db';
import { log } from './log';
import type { AppPermission } from './permissions';
import { clientIp, shortIp } from './request';

type Conn = Tx | typeof db;

/** Wer hat was getan. Nie Geheimnisse in details. */
export async function audit(c: Conn, userId: string | null, action: string, target?: string | null, details?: Prisma.InputJsonValue) {
  const ip = await clientIp();
  await c.auditLog.create({ data: { userId, action, target: target ?? null, details, ip: ip ? shortIp(ip) : null } });
}
/** Hinweis an alle, die das Recht haben und das Projekt sehen dürfen */
export async function notify(c: Conn, i: { permission: AppPermission; projectId?: string; kind: 'info' | 'success' | 'warning' | 'error'; title: string; body?: string; href?: string }) {
  const users = await c.user.findMany({ where: { active: true, deletedAt: null, role: { permissions: { some: { permission: { key: i.permission } } } }, ...(i.projectId ? { OR: [{ role: { key: { in: ['owner', 'admin'] } } }, { memberships: { some: { projectId: i.projectId } } }] } : {}) }, select: { id: true } });
  if (users.length) await c.notification.createMany({ data: users.map((u) => ({ userId: u.id, kind: i.kind, title: i.title, body: i.body ?? '', href: i.href ?? null })) });
}
/** Technisches Ereignis für die Monitoring-Seite. Darf nie selbst etwas scheitern lassen. */
export async function systemEvent(level: 'info' | 'warn' | 'error', text: string) {
  log[level](text);
  try { await db.systemEvent.create({ data: { level, text: text.slice(0, 500) } }); } catch { /* Datenbank weg: steht schon im Log */ }
}
