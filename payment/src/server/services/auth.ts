import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { need, text } from '../access';
import type { Actor, RoleKey, Services } from '../contract';
import { decrypt, encrypt, newTotpSecret, randomToken, safeEqual, sha256, verifyTotp } from '../crypto';
import { db, lock } from '../db';
import { env, isHttps } from '../env';
import { AppError, conflict, forbidden } from '../errors';
import { log } from '../log';
import { APP_PERMISSIONS, type AppPermission } from '../permissions';
import { limit } from '../ratelimit';
import { clientIp, requestHeaders, sameOrigin, shortIp } from '../request';
import { syncRoles } from '../roles';
import { audit } from '../support';
import { DAY, HOUR, MIN } from '../time';
import { authorizeUrl, discordId, discordReady, fetchDiscordUser } from './discord';

const IDLE = 12 * HOUR, MAX_AGE = 7 * DAY, FRESH = 10 * MIN, STEP = 5 * MIN;
export const cookieName = () => (isHttps() ? '__Host-ayvo_session' : 'ayvo_session');
/** Kurzlebige Cookies der Anmeldung. Lax, weil Discord über einen normalen Seitenaufruf zurückleitet. */
const helper = (name: string) => (isHttps() ? `__Host-${name}` : name);
const STATE = 'ayvo_discord', PENDING = 'ayvo_login_step';
async function putCookie(name: string, value: string, maxAge: number) { (await cookies()).set(helper(name), value, { httpOnly: true, sameSite: 'lax', secure: isHttps(), path: '/', maxAge }); }
const readCookie = async (name: string) => (await cookies()).get(helper(name))?.value ?? '';
/** Nur Seiten der eigenen Anwendung als Ziel nach der Anmeldung */
export function safeTarget(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  if (!/^\/(?![\/\\])[\w\-/?=&.%]{0,200}$/.test(s)) return '/';
  try { return new URL(s, env().APP_URL).origin === env().APP_URL ? s : '/'; } catch { return '/'; }
}
/** Aktionen nur von der eigenen Seite, auch ohne Sitzung (Anmeldung) */
async function assertOrigin() {
  const h = await requestHeaders();
  if (!h || !sameOrigin(h)) throw new AppError('bad_origin', 'Die Anfrage kam nicht von dieser Seite.', 403);
}
async function readSession() {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token || token.length > 100) return null;
  const s = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { include: { role: { include: { permissions: { include: { permission: true } } } }, memberships: { select: { projectId: true } } } } } });
  const now = Date.now();
  if (!s || s.expiresAt.getTime() <= now || s.lastSeenAt.getTime() < now - IDLE || !s.user.active || s.user.deletedAt) return null;
  if (now - s.lastSeenAt.getTime() > 5 * MIN) await db.session.updateMany({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return s;
}
type FullSession = NonNullable<Awaited<ReturnType<typeof readSession>>>;
function toActor({ user: u, csrfToken }: FullSession): Actor {
  const role = u.role.key as RoleKey, all = new Set<string>(APP_PERMISSIONS);
  return { id: u.id, name: u.name, discordId: u.discordId ?? '', role, permissions: u.role.permissions.map((p) => p.permission.key).filter((k) => all.has(k)) as AppPermission[], projectIds: role === 'owner' || role === 'admin' ? null : u.memberships.map((m) => m.projectId), totpEnabled: u.totpEnabled, csrfToken };
}
async function openSession(userId: string) {
  const h = await requestHeaders(), ip = await clientIp(), token = randomToken(32), expiresAt = new Date(Date.now() + MAX_AGE);
  await db.session.create({ data: { tokenHash: sha256(token), csrfToken: randomToken(24), userId, ip: ip ? shortIp(ip) : null, userAgent: h?.get('user-agent')?.slice(0, 200) ?? null, expiresAt } });
  (await cookies()).set(cookieName(), token, { httpOnly: true, sameSite: 'lax', secure: isHttps(), path: '/', expires: expiresAt });
}
/** Alle anderen Sitzungen beenden, die aktuelle darf bleiben */
async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(cookieName())?.value;
  await db.session.deleteMany({ where: { userId, ...(token ? { tokenHash: { not: sha256(token) } } : {}) } });
}
/** Prüft einen Code aus der App und verbraucht ihn, jeder gilt nur einmal. */
async function useTotp(u: { id: string; totpSecret: string | null; totpLastStep: number | null }, code: unknown): Promise<boolean> {
  if (!u.totpSecret) return false;
  const step = verifyTotp(decrypt(u.totpSecret, 'totp'), String(code ?? ''), u.totpLastStep);
  return step !== null && (await db.user.updateMany({ where: { id: u.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } })).count === 1;
}
/** Vor besonders wichtigen Schritten: Code aus der App, ohne Zwei-Faktor-Anmeldung eine Anmeldung aus den letzten zehn Minuten. */
export async function confirmIdentity(a: Actor, code: unknown, field = 'code') {
  await limit(`reauth:${a.id}`, 10, 15 * MIN);
  const s = await readSession();
  if (!s || s.userId !== a.id) throw new AppError('unauthenticated', 'Deine Sitzung ist abgelaufen. Bitte melde dich neu an.', 401);
  if (s.user.totpEnabled) {
    if (!(await useTotp(s.user, code))) throw new AppError('invalid_totp', 'Der Code stimmt nicht oder wurde schon benutzt.', 403, { [field]: 'Stimmt nicht' });
  } else if (s.createdAt.getTime() < Date.now() - FRESH) throw new AppError('reauth_required', 'Bitte melde dich dafür noch einmal mit Discord an. Danach hast du zehn Minuten Zeit.', 403);
}
type LoginUser = { id: string; totpEnabled: boolean };
/** Wer darf hinein: eingetragene Personen. Discord-IDs aus OWNER_DISCORD_IDS bekommen beim ersten Mal ein Owner-Konto. */
async function findOrBootstrap(d: { id: string; name: string }): Promise<LoginUser | null> {
  const known = await db.user.findUnique({ where: { discordId: d.id } });
  if (known) return known.active && !known.deletedAt ? known : null;
  if (!env().OWNER_DISCORD_IDS.includes(d.id)) return null;
  return db.$transaction(async (tx) => {
    await lock(tx, 'setup'); // zwei gleichzeitige erste Anmeldungen: nur eine legt an
    const again = await tx.user.findUnique({ where: { discordId: d.id } });
    if (again) return again.active && !again.deletedAt ? again : null;
    await syncRoles(tx);
    const old = await tx.user.findFirst({ where: { discordId: null, active: true, deletedAt: null, role: { key: 'owner' } }, orderBy: { createdAt: 'asc' } }); // Owner aus der Zeit vor der Discord-Anmeldung
    const u = old ? await tx.user.update({ where: { id: old.id }, data: { discordId: d.id, totpEnabled: false, totpSecret: null, totpLastStep: null } }) : await tx.user.create({ data: { name: d.name, discordId: d.id, role: { connect: { key: 'owner' } } } });
    await audit(tx, u.id, 'setup.completed');
    return u;
  });
}
async function finishLogin(userId: string) {
  const old = (await cookies()).get(cookieName())?.value;
  if (old) await db.session.deleteMany({ where: { tokenHash: sha256(old) } });
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  await openSession(userId);
  await audit(db, userId, 'login.ok');
}
/** Zwischenschritt: Discord hat gestimmt, der Code fehlt noch. Verschlüsselt im Cookie, gilt fünf Minuten. */
async function readPending(): Promise<{ userId: string; to: string } | null> {
  const v = await readCookie(PENDING);
  if (!v || v.length > 1000) return null;
  try { const p = JSON.parse(decrypt(v, 'login')) as { userId: string; to: string; until: number }; return p.until > Date.now() ? p : null; } catch { return null; }
}

export const auth: Services['auth'] = {
  ready: () => discordReady(),

  async startDiscord(target) {
    await limit(`login-ip:${(await clientIp()) ?? '-'}`, 40, 15 * MIN);
    const state = randomToken(24);
    await putCookie(STATE, `${state} ${safeTarget(target)}`, 600);
    return authorizeUrl(state);
  },

  async finishDiscord(i) {
    await limit(`login-ip:${(await clientIp()) ?? '-'}`, 40, 15 * MIN);
    const [state = '', to = '/'] = (await readCookie(STATE)).split(' ');
    await putCookie(STATE, '', 0);
    if (!state || typeof i.state !== 'string' || !safeEqual(i.state, state)) throw new AppError('login_expired', 'Die Anmeldung ist abgelaufen.', 400);
    if (typeof i.code !== 'string' || !i.code || i.code.length > 200) throw new AppError('login_canceled', 'Die Anmeldung wurde abgebrochen.', 400);
    const d = await fetchDiscordUser(i.code), u = await findOrBootstrap(d);
    if (!u) { log.warn('Anmeldung abgelehnt: Discord-Konto ist nicht freigegeben'); throw new AppError('no_access', 'Dieses Discord-Konto ist nicht freigegeben.', 403); }
    if (u.totpEnabled) { await putCookie(PENDING, encrypt(JSON.stringify({ userId: u.id, to: safeTarget(to), until: Date.now() + STEP }), 'login'), STEP / 1000); return { needsTotp: true, to: '/login' }; }
    await finishLogin(u.id);
    return { needsTotp: false, to: safeTarget(to) };
  },

  async pending() { return (await readPending()) !== null; },

  async finishTotp(code) {
    await assertOrigin();
    const p = await readPending();
    if (!p) throw new AppError('login_expired', 'Die Anmeldung ist abgelaufen. Bitte melde dich noch einmal mit Discord an.', 401);
    await limit(`totp-login:${p.userId}`, 6, 15 * MIN);
    const u = await db.user.findFirst({ where: { id: p.userId, active: true, deletedAt: null } });
    if (!u || (u.totpEnabled && !(await useTotp(u, code)))) { if (u) await audit(db, u.id, 'login.failed', null, { grund: 'code' }); throw new AppError('invalid_totp', 'Der Code stimmt nicht oder wurde schon benutzt.', 401, { totp: 'Stimmt nicht' }); }
    await putCookie(PENDING, '', 0);
    await finishLogin(u.id);
    return { to: safeTarget(p.to) };
  },

  async logout() {
    await assertOrigin();
    const jar = await cookies(), token = jar.get(cookieName())?.value;
    if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
    jar.set(cookieName(), '', { httpOnly: true, sameSite: 'lax', secure: isHttps(), path: '/', maxAge: 0 });
  },

  async current() { const s = await readSession(); return s ? toActor(s) : null; },

  async require(permission) {
    const a = await this.current();
    if (!a) redirect('/login');
    if (permission) need(a, permission);
    return a;
  },

  async requireAction(csrf, permission) {
    await assertOrigin();
    const s = await readSession();
    if (!s) throw new AppError('unauthenticated', 'Deine Sitzung ist abgelaufen. Bitte melde dich neu an.', 401);
    if (typeof csrf !== 'string' || !safeEqual(csrf, s.csrfToken)) throw new AppError('bad_csrf', 'Die Seite ist veraltet. Bitte lade sie neu.', 403);
    const a = toActor(s);
    if (permission) need(a, permission);
    return a;
  },

  async startTotp(a) {
    if ((await db.user.findUniqueOrThrow({ where: { id: a.id } })).totpEnabled) throw conflict('totp_active', 'Die Zwei-Faktor-Anmeldung ist schon aktiv.');
    const secret = newTotpSecret();
    await db.user.update({ where: { id: a.id }, data: { totpSecret: encrypt(secret, 'totp'), totpLastStep: null } });
    return { secret, uri: `otpauth://totp/${encodeURIComponent('Ayvo Payment')}:${encodeURIComponent(a.name)}?secret=${secret}&issuer=${encodeURIComponent('Ayvo Payment')}&algorithm=SHA1&digits=6&period=30` };
  },
  async enableTotp(a, code) {
    await limit(`totp:${a.id}`, 10, 15 * MIN);
    const u = await db.user.findUniqueOrThrow({ where: { id: a.id } });
    if (u.totpEnabled || !u.totpSecret) throw conflict('totp_state', 'Bitte starte die Einrichtung noch einmal.');
    const step = verifyTotp(decrypt(u.totpSecret, 'totp'), String(code ?? ''));
    if (step === null) throw new AppError('invalid_totp', 'Der Code stimmt nicht.', 400, { code: 'Stimmt nicht' });
    await db.user.update({ where: { id: a.id }, data: { totpEnabled: true, totpLastStep: step } });
    await endOtherSessions(a.id);
    await audit(db, a.id, 'totp.enabled');
  },
  async disableTotp(a, code) {
    await confirmIdentity(a, code);
    await db.user.update({ where: { id: a.id }, data: { totpEnabled: false, totpSecret: null, totpLastStep: null } });
    await audit(db, a.id, 'totp.disabled');
  },
};

const ROLES: RoleKey[] = ['owner', 'admin', 'developer', 'support'];
const userInclude = { role: true, memberships: { select: { projectId: true } } } as const;
const toUser = (u: { id: string; name: string; discordId: string | null; active: boolean; totpEnabled: boolean; lastLoginAt: Date | null; createdAt: Date; role: { key: string }; memberships: { projectId: string }[] }) => ({ id: u.id, name: u.name, discordId: u.discordId, role: u.role.key as RoleKey, active: u.active, totpEnabled: u.totpEnabled, projectIds: u.memberships.map((m) => m.projectId), lastLoginAt: u.lastLoginAt?.toISOString() ?? null, createdAt: u.createdAt.toISOString() });
async function assertProjects(ids: string[]) {
  const list = [...new Set(ids.map(String))];
  if (list.length && (await db.project.count({ where: { id: { in: list }, deletedAt: null } })) !== list.length) throw new AppError('validation_error', 'Eines der Projekte gibt es nicht.', 400, { projectIds: 'Unbekannt' });
  return list;
}
/** Owner darf nur ein Owner anlegen, ändern oder entfernen, und einer muss immer übrig bleiben. */
async function guardOwner(a: Actor, target: { id: string; role: { key: string } } | null, nextRole?: RoleKey, leaves = false) {
  if ((target?.role.key === 'owner' || nextRole === 'owner') && a.role !== 'owner') throw forbidden('Owner kann nur ein Owner verwalten.');
  if (target?.role.key === 'owner' && (leaves || (nextRole && nextRole !== 'owner')) && (await db.user.count({ where: { active: true, deletedAt: null, role: { key: 'owner' }, id: { not: target.id } } })) === 0) throw conflict('last_owner', 'Es muss mindestens einen aktiven Owner geben.');
}
export const users: Services['users'] = {
  async list(a) { need(a, 'users.manage'); return (await db.user.findMany({ where: { deletedAt: null }, include: userInclude, orderBy: { createdAt: 'asc' } })).map(toUser); },
  async create(a, i) {
    need(a, 'users.manage');
    if (!ROLES.includes(i.role)) throw new AppError('validation_error', 'Unbekannte Rolle.', 400, { role: 'Unbekannt' });
    await guardOwner(a, null, i.role);
    const name = text(i.name, 'name', { max: 100, label: 'Der Name' }), did = discordId(i.discordId), pids = await assertProjects(i.projectIds ?? []);
    if (await db.user.count({ where: { discordId: did } })) throw new AppError('discord_taken', 'Dieses Discord-Konto ist schon eingetragen.', 409, { discordId: 'Schon eingetragen' });
    const u = await db.user.create({ data: { name, discordId: did, role: { connect: { key: i.role } }, memberships: { create: pids.map((projectId) => ({ projectId })) } }, include: userInclude });
    await audit(db, a.id, 'user.created', u.id, { role: i.role });
    return toUser(u);
  },
  async update(a, id, i) {
    need(a, 'users.manage');
    const u = await db.user.findFirst({ where: { id, deletedAt: null }, include: userInclude });
    if (!u) throw new AppError('not_found', 'Benutzer nicht gefunden.', 404);
    if (i.role !== undefined && !ROLES.includes(i.role)) throw new AppError('validation_error', 'Unbekannte Rolle.', 400, { role: 'Unbekannt' });
    if (id === a.id && ((i.role && i.role !== u.role.key) || i.active === false)) throw conflict('self', 'Die eigene Rolle und den eigenen Zugang kannst du nicht ändern.');
    await guardOwner(a, u, i.role, i.active === false);
    const pids = i.projectIds ? await assertProjects(i.projectIds) : null;
    const name = i.name !== undefined ? text(i.name, 'name', { max: 100, label: 'Der Name' }) : undefined;
    const next = await db.$transaction(async (tx) => {
      if (pids) { await tx.projectMember.deleteMany({ where: { userId: id } }); await tx.projectMember.createMany({ data: pids.map((projectId) => ({ projectId, userId: id })) }); }
      const r = await tx.user.update({ where: { id }, data: { ...(name ? { name } : {}), ...(i.role ? { role: { connect: { key: i.role } } } : {}), ...(typeof i.active === 'boolean' ? { active: i.active } : {}) }, include: userInclude });
      if (i.active === false || (i.role && i.role !== u.role.key)) await tx.session.deleteMany({ where: { userId: id } });
      await audit(tx, a.id, 'user.updated', id, { ...(i.role ? { role: i.role } : {}), ...(typeof i.active === 'boolean' ? { active: i.active } : {}), ...(pids ? { projekte: pids.length } : {}) });
      return r;
    });
    return toUser(next);
  },
  async remove(a, id) {
    need(a, 'users.manage');
    if (id === a.id) throw conflict('self', 'Du kannst dich nicht selbst entfernen.');
    const u = await db.user.findFirst({ where: { id, deletedAt: null }, include: { role: true } });
    if (!u) throw new AppError('not_found', 'Benutzer nicht gefunden.', 404);
    await guardOwner(a, u, undefined, true);
    await db.$transaction(async (tx) => {
      // Name bleibt fürs Audit-Log, alles andere geht
      await tx.user.update({ where: { id }, data: { active: false, deletedAt: new Date(), discordId: null, totpSecret: null, totpEnabled: false } });
      await tx.session.deleteMany({ where: { userId: id } }); await tx.projectMember.deleteMany({ where: { userId: id } }); await tx.notification.deleteMany({ where: { userId: id } });
      await audit(tx, a.id, 'user.removed', id);
    });
  },
};
