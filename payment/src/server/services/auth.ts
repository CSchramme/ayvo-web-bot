import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { email as asEmail, need, text } from '../access';
import type { Actor, RoleKey, Services } from '../contract';
import { decrypt, encrypt, hashPassword, newTotpSecret, randomToken, safeEqual, sha256, verifyPassword, verifyTotp } from '../crypto';
import { db, lock } from '../db';
import { env, isHttps } from '../env';
import { AppError, conflict, forbidden } from '../errors';
import { log } from '../log';
import { mailReady, sendMail } from '../mail';
import { APP_PERMISSIONS, type AppPermission } from '../permissions';
import { hit, limit } from '../ratelimit';
import { clientIp, requestHeaders, sameOrigin, shortIp } from '../request';
import { syncRoles } from '../roles';
import { audit } from '../support';
import { DAY, HOUR, MIN } from '../time';

const IDLE = 12 * HOUR, MAX_AGE = 7 * DAY, LOCK_AFTER = 5, LOCK_FOR = 15 * MIN;
export const cookieName = () => (isHttps() ? '__Host-ayvo_session' : 'ayvo_session');
const WRONG = () => new AppError('invalid_credentials', 'E-Mail-Adresse oder Passwort stimmt nicht.', 401);

export function assertPassword(pw: unknown, field = 'password'): string {
  const s = typeof pw === 'string' ? pw : '';
  if (s.length < 12) throw new AppError('weak_password', 'Das Passwort braucht mindestens 12 Zeichen.', 400, { [field]: 'Mindestens 12 Zeichen' });
  if (s.length > 200) throw new AppError('weak_password', 'Das Passwort ist zu lang.', 400, { [field]: 'Höchstens 200 Zeichen' });
  if (new Set(s).size < 5 || /^(passwor[td]|123456|qwertz?u?|ayvo)+[\d!]*$/i.test(s)) throw new AppError('weak_password', 'Das Passwort ist zu leicht zu erraten.', 400, { [field]: 'Zu einfach' });
  return s;
}
/** Aktionen nur von der eigenen Seite, auch ohne Sitzung (Anmeldung, Einrichtung, Zurücksetzen) */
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
  return { id: u.id, name: u.name, email: u.email, role, permissions: u.role.permissions.map((p) => p.permission.key).filter((k) => all.has(k)) as AppPermission[], projectIds: role === 'owner' || role === 'admin' ? null : u.memberships.map((m) => m.projectId), totpEnabled: u.totpEnabled, csrfToken };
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
async function passwordOk(a: Actor, pw: string, field: string) {
  await limit(`reauth:${a.id}`, 10, 15 * MIN);
  const u = await db.user.findUniqueOrThrow({ where: { id: a.id } });
  if (!(await verifyPassword(String(pw ?? ''), u.passwordHash))) throw new AppError('wrong_password', 'Das Passwort ist falsch.', 403, { [field]: 'Falsch' });
  return u;
}
/** Link zum Zurücksetzen. Der Token steht nur im Link, gespeichert wird sein Hash. */
export async function createResetLink(userId: string): Promise<string> {
  const token = randomToken(32);
  await db.$transaction([db.passwordReset.deleteMany({ where: { userId } }), db.passwordReset.create({ data: { tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + HOUR) } })]);
  return `${env().APP_URL}/passwort-neu?token=${token}`;
}

export const auth: Services['auth'] = {
  async isSetUp() { return (await db.user.count({ where: { deletedAt: null } })) > 0; },

  async setup(i) {
    await assertOrigin();
    await limit(`setup:${(await clientIp()) ?? '-'}`, 10, 15 * MIN);
    if (await this.isSetUp()) throw conflict('already_set_up', 'Ayvo Payment ist bereits eingerichtet.');
    const want = env().SETUP_TOKEN;
    if (!want) throw new AppError('setup_disabled', 'SETUP_TOKEN ist nicht gesetzt. Trage es in der .env ein und starte neu.', 503);
    if (!safeEqual(String(i.setupToken ?? '').trim(), want)) throw new AppError('invalid_setup_token', 'Der Einrichtungscode stimmt nicht.', 403, { setupToken: 'Stimmt nicht' });
    const name = text(i.name, 'name', { max: 100, label: 'Der Name' }), mail = asEmail(i.email), passwordHash = await hashPassword(assertPassword(i.password));
    const id = await db.$transaction(async (tx) => {
      await lock(tx, 'setup'); // zwei gleichzeitige Einrichtungen: nur eine gewinnt
      if (await tx.user.count()) throw conflict('already_set_up', 'Ayvo Payment ist bereits eingerichtet.');
      await syncRoles(tx);
      const u = await tx.user.create({ data: { name, email: mail, passwordHash, role: { connect: { key: 'owner' } } } });
      await audit(tx, u.id, 'setup.completed');
      return u.id;
    });
    if (i.demoData) { const { seedDemo } = await import('./demo'); await seedDemo(id); }
    await openSession(id);
  },

  async login(i) {
    await assertOrigin();
    const ip = (await clientIp()) ?? '-', mail = String(i.email ?? '').trim().toLowerCase().slice(0, 254), pw = String(i.password ?? '').slice(0, 500);
    await limit(`login-ip:${ip}`, 30, 15 * MIN);
    const u = await db.user.findFirst({ where: { email: mail, active: true, deletedAt: null } });
    // Zählt vor der Prüfung und auch für unbekannte Adressen, damit parallele Versuche nichts gewinnen und nichts verraten wird
    const tries = await hit(`login:${mail}`, LOCK_AFTER, LOCK_FOR);
    const locked = !tries.ok || (u?.lockedUntil && u.lockedUntil > new Date());
    const good = await verifyPassword(pw, u?.passwordHash);
    if (locked) {
      if (u && !(u.lockedUntil && u.lockedUntil > new Date())) { await db.user.update({ where: { id: u.id }, data: { lockedUntil: tries.resetAt } }); await audit(db, u.id, 'login.locked'); }
      throw new AppError('locked', 'Zu viele Versuche. Bitte warte 15 Minuten.', 429);
    }
    if (!u || !good) {
      if (u) { await db.user.update({ where: { id: u.id }, data: { failedLogins: { increment: 1 } } }); await audit(db, u.id, 'login.failed'); }
      throw WRONG();
    }
    if (u.totpEnabled && u.totpSecret) {
      // Nur das Passwort war richtig: der Zähler bleibt stehen, bis auch der Code stimmt. Der Zwischenschritt selbst zählt nicht.
      if (!i.totp) { await db.rateLimit.updateMany({ where: { key: `login:${mail}`, count: { gt: 0 } }, data: { count: { decrement: 1 } } }); return { ok: false, needsTotp: true }; }
      const step = verifyTotp(decrypt(u.totpSecret, 'totp'), String(i.totp), u.totpLastStep);
      const used = step !== null && (await db.user.updateMany({ where: { id: u.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } })).count === 1;
      if (!used) { await db.user.update({ where: { id: u.id }, data: { failedLogins: { increment: 1 } } }); await audit(db, u.id, 'login.failed', null, { grund: 'code' }); throw new AppError('invalid_totp', 'Der Code stimmt nicht oder wurde schon benutzt.', 401, { totp: 'Stimmt nicht' }); }
    }
    await db.user.update({ where: { id: u.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await db.rateLimit.deleteMany({ where: { key: `login:${mail}` } });
    await openSession(u.id);
    await audit(db, u.id, 'login.ok');
    return { ok: true };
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
    if (!a) redirect((await this.isSetUp()) ? '/login' : '/setup');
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

  async requestPasswordReset(raw) {
    await assertOrigin();
    const ip = (await clientIp()) ?? '-', mail = String(raw ?? '').trim().toLowerCase().slice(0, 254);
    await limit(`reset-ip:${ip}`, 10, HOUR);
    if (!(await hit(`reset:${mail}`, 3, HOUR)).ok) return; // nichts verraten
    const u = await db.user.findFirst({ where: { email: mail, active: true, deletedAt: null } });
    if (!u) return;
    await audit(db, u.id, 'password.reset_requested');
    if (!mailReady()) { log.warn('Passwort-Reset angefragt, aber SMTP ist nicht eingerichtet. Link erzeugen mit: node scripts/reset-password.mjs <E-Mail>'); return; }
    // Nicht abwarten: die Dauer des Versands würde verraten, ob es das Konto gibt
    void createResetLink(u.id).then((link) => sendMail(u.email, 'Ayvo Payment: Passwort zurücksetzen', `Hallo ${u.name},\n\nüber diesen Link legst du ein neues Passwort fest. Er gilt eine Stunde und nur einmal:\n\n${link}\n\nWarst du das nicht, brauchst du nichts zu tun.\n`)).catch((e) => log.error('Reset-Mail ging nicht raus', { error: e }));
  },

  async resetPassword(i) {
    await assertOrigin();
    await limit(`reset-use:${(await clientIp()) ?? '-'}`, 20, HOUR);
    const invalid = () => new AppError('invalid_token', 'Der Link ist ungültig oder abgelaufen. Bitte fordere einen neuen an.', 400);
    const tokenHash = sha256(String(i.token ?? ''));
    if (!(await db.passwordReset.findFirst({ where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } } }))) throw invalid();
    const passwordHash = await hashPassword(assertPassword(i.password));
    await db.$transaction(async (tx) => {
      const n = await tx.passwordReset.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (n.count !== 1) throw invalid();
      const { userId } = await tx.passwordReset.findUniqueOrThrow({ where: { tokenHash } });
      const u = await tx.user.update({ where: { id: userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.rateLimit.deleteMany({ where: { key: `login:${u.email}` } });
      await audit(tx, userId, 'password.reset');
    });
  },

  async changePassword(a, i) {
    await passwordOk(a, i.current, 'current');
    const passwordHash = await hashPassword(assertPassword(i.next, 'next'));
    await db.user.update({ where: { id: a.id }, data: { passwordHash } });
    await endOtherSessions(a.id);
    await audit(db, a.id, 'password.changed');
  },
  async startTotp(a) {
    if ((await db.user.findUniqueOrThrow({ where: { id: a.id } })).totpEnabled) throw conflict('totp_active', 'Die Zwei-Faktor-Anmeldung ist schon aktiv.');
    const secret = newTotpSecret();
    await db.user.update({ where: { id: a.id }, data: { totpSecret: encrypt(secret, 'totp'), totpLastStep: null } });
    return { secret, uri: `otpauth://totp/${encodeURIComponent('Ayvo Payment')}:${encodeURIComponent(a.email)}?secret=${secret}&issuer=${encodeURIComponent('Ayvo Payment')}&algorithm=SHA1&digits=6&period=30` };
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
  async disableTotp(a, password) {
    await passwordOk(a, password, 'password');
    await db.user.update({ where: { id: a.id }, data: { totpEnabled: false, totpSecret: null, totpLastStep: null } });
    await audit(db, a.id, 'totp.disabled');
  },
};

const ROLES: RoleKey[] = ['owner', 'admin', 'developer', 'support'];
const userInclude = { role: true, memberships: { select: { projectId: true } } } as const;
const toUser = (u: { id: string; name: string; email: string; active: boolean; totpEnabled: boolean; lastLoginAt: Date | null; createdAt: Date; role: { key: string }; memberships: { projectId: string }[] }) => ({ id: u.id, name: u.name, email: u.email, role: u.role.key as RoleKey, active: u.active, totpEnabled: u.totpEnabled, projectIds: u.memberships.map((m) => m.projectId), lastLoginAt: u.lastLoginAt?.toISOString() ?? null, createdAt: u.createdAt.toISOString() });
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
    const name = text(i.name, 'name', { max: 100, label: 'Der Name' }), mail = asEmail(i.email), pids = await assertProjects(i.projectIds ?? []);
    if (await db.user.count({ where: { email: mail } })) throw new AppError('email_taken', 'Diese E-Mail-Adresse ist schon vergeben.', 409, { email: 'Schon vergeben' });
    const u = await db.user.create({ data: { name, email: mail, passwordHash: await hashPassword(assertPassword(i.password)), role: { connect: { key: i.role } }, memberships: { create: pids.map((projectId) => ({ projectId })) } }, include: userInclude });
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
      await tx.user.update({ where: { id }, data: { active: false, deletedAt: new Date(), email: `geloescht-${id}@invalid`, passwordHash: 'gelöscht', totpSecret: null, totpEnabled: false } });
      await tx.session.deleteMany({ where: { userId: id } }); await tx.projectMember.deleteMany({ where: { userId: id } }); await tx.passwordReset.deleteMany({ where: { userId: id } }); await tx.notification.deleteMany({ where: { userId: id } });
      await audit(tx, a.id, 'user.removed', id);
    });
  },
};
