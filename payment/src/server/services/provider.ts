import type { ProviderConfiguration } from '@/generated/prisma/client';
import { need } from '../access';
import type { Actor, Env, ProviderState, Services } from '../contract';
import { decrypt, encrypt, fingerprint } from '../crypto';
import { confirmIdentity } from './auth';
import { db, lock, type Tx } from '../db';
import { env } from '../env';
import { AppError, forbidden } from '../errors';
import { log } from '../log';
import { DemoPaymentProvider } from '../providers/demo';
import { ProviderError, type PaymentProvider } from '../providers/types';
import { limit } from '../ratelimit';
import { audit, notify, systemEvent } from '../support';

type Real = 'TEST' | 'LIVE';
const low = (e: Real) => (e === 'TEST' ? 'test' : 'live') as 'test' | 'live';
const demoProvider = new DemoPaymentProvider();
/** Das SDK wird erst geladen, wenn es gebraucht wird. In DEMO nie. */
const mollie = async (key: string) => new (await import('../providers/mollie')).MolliePaymentProvider(key, env().MOLLIE_API_URL);

export async function config(c: Tx | typeof db = db): Promise<ProviderConfiguration> {
  return (await c.providerConfiguration.findUnique({ where: { id: 'mollie' } })) ?? (await c.providerConfiguration.upsert({ where: { id: 'mollie' }, create: { id: 'mollie' }, update: {} }));
}
/** Im Dashboard gespeicherter Key geht vor, sonst gilt der aus der Umgebung. */
function keyOf(c: ProviderConfiguration, e: Real): { key: string; source: 'dashboard' | 'env' } | null {
  const enc = c[`${low(e)}KeyEnc`];
  if (enc) return { key: decrypt(enc, 'mollie'), source: 'dashboard' };
  const fromEnv = e === 'TEST' ? env().MOLLIE_TEST_KEY : env().MOLLIE_LIVE_KEY;
  return fromEnv ? { key: fromEnv, source: 'env' } : null;
}
const liveApproved = (c: ProviderConfiguration) => { const k = keyOf(c, 'LIVE'); return !!(k && c.liveApprovedAt && c.liveApprovedKey === fingerprint(k.key)); };
/** Der wirklich geltende Modus. LIVE nur mit einem Key, der genau so freigegeben wurde. */
export function effectiveMode(c: ProviderConfiguration): Env {
  if (c.activeMode === 'LIVE') return liveApproved(c) ? 'LIVE' : 'DEMO';
  if (c.activeMode === 'TEST') return keyOf(c, 'TEST') ? 'TEST' : 'DEMO';
  return 'DEMO';
}
export const activeMode = async () => effectiveMode(await config());

export function providerAppError(e: unknown): unknown {
  if (!(e instanceof ProviderError)) return e;
  if (e.kind === 'rejected') return new AppError('provider_rejected', e.message, 422);
  if (e.kind === 'not_found') return new AppError('provider_not_found', 'Beim Zahlungsanbieter gibt es diesen Eintrag nicht.', 422);
  return new AppError(e.kind === 'auth' ? 'provider_auth' : 'provider_unavailable', `${e.message} Es wurde nichts als Demo umgewandelt, bitte versuche es später noch einmal.`, 502);
}
/** Verbindungszustand festhalten, damit das Dashboard einen Ausfall zeigt. Schreibt nur bei Änderung. */
async function note(e: Real, error: string | null) {
  const f = `${low(e)}Error` as const, at = `${low(e)}CheckedAt` as const;
  const r = await db.providerConfiguration.updateMany({ where: { id: 'mollie', ...(error ? { OR: [{ [f]: null }, { [f]: { not: error } }] } : { [f]: { not: null } }) }, data: { [f]: error, [at]: new Date() } });
  if (r.count) await systemEvent(error ? 'error' : 'info', error ? `Mollie (${e}): ${error}` : `Mollie (${e}): Verbindung wieder in Ordnung`);
}

/**
 * Anbieter für NEUE Zahlungen einer Umgebung. DEMO geht immer, TEST nur mit Test-Key, LIVE nur aktiv und freigegeben.
 * Fehlt etwas, wird abgelehnt. Es wird nie auf eine andere Umgebung ausgewichen.
 */
export async function assertUsable(e: Env): Promise<void> {
  if (e === 'DEMO') return;
  const c = await config();
  if (e === 'TEST' && !keyOf(c, 'TEST')) throw new AppError('environment_unavailable', 'Für TEST ist kein Mollie Test-Key hinterlegt.', 409);
  if (e === 'LIVE' && effectiveMode(c) !== 'LIVE') throw new AppError('live_not_active', 'Der Live-Betrieb ist nicht freigegeben.', 403);
}
/** Führt etwas beim Anbieter einer BESTEHENDEN Zahlung aus. Bestimmt durch deren Umgebung, nie durch den aktuellen Modus. */
export async function withProvider<T>(e: Env, run: (p: PaymentProvider) => Promise<T>, o: { retired?: boolean } = {}): Promise<T> {
  if (e === 'DEMO') return run(demoProvider);
  const c = await config();
  const current = keyOf(c, e)?.key;
  const retired = o.retired !== false && c[`${low(e)}RetiredEnc`] ? decrypt(c[`${low(e)}RetiredEnc`]!, 'mollie') : undefined;
  if (!current && !retired) throw new ProviderError(`Für ${e} ist kein Mollie-Key hinterlegt.`, 'auth');
  if (current) {
    try { const r = await run(await mollie(current)); await note(e, null); return r; } catch (x) {
      if (!(x instanceof ProviderError)) throw x;
      if (x.kind === 'auth' || x.kind === 'unavailable') await note(e, x.message);
      if (!retired || (x.kind !== 'auth' && x.kind !== 'not_found')) throw x;
    }
  }
  return run(await mollie(retired!)); // Zahlung gehört noch zum früheren Key
}

async function ping(key: string): Promise<string | null> {
  try { await (await mollie(key)).getPaymentMethods(); return null; } catch (e) { if (e instanceof ProviderError) return e.message; throw e; }
}
/** Zahlungen, die noch einen Abgleich beim Anbieter brauchen */
const running = (c: Tx | typeof db, e: Real) => Promise.all([
  c.providerAttempt.count({ where: { provider: 'MOLLIE', environment: e, status: { in: ['CREATED', 'PENDING', 'AUTHORIZED'] } } }),
  c.refund.count({ where: { provider: 'MOLLIE', environment: e, status: 'PENDING' } }),
]).then(([a, b]) => a + b);

function toState(c: ProviderConfiguration): ProviderState {
  const mode = effectiveMode(c);
  const side = (e: Real) => { const k = keyOf(c, e), l = low(e); return { configured: !!k, last4: k ? k.key.slice(-4) : null, checkedAt: k ? (c[`${l}CheckedAt`]?.toISOString() ?? null) : null, error: k ? c[`${l}Error`] : null }; };
  const test = side('TEST'), live = side('LIVE');
  const error = mode === 'DEMO' ? null : mode === 'TEST' ? test.error : live.error;
  const src = keyOf(c, mode === 'LIVE' ? 'LIVE' : 'TEST') ?? keyOf(c, 'LIVE');
  return { mode, healthy: !error, error, test, live: { ...live, approvedAt: liveApproved(c) ? c.liveApprovedAt!.toISOString() : null }, canActivateLive: live.configured && !live.error && live.checkedAt !== null, source: src?.source ?? 'none' };
}
const change = <T>(run: (tx: Tx, c: ProviderConfiguration) => Promise<T>) => db.$transaction(async (tx) => { await lock(tx, 'provider-config'); return run(tx, await config(tx)); });

export const provider: Services['provider'] = {
  async state() { return toState(await config()); },

  async saveKey(a, raw) {
    need(a, 'provider.manage');
    const key = String(raw ?? '').trim();
    const e: Real | null = /^test_[A-Za-z0-9]{20,100}$/.test(key) ? 'TEST' : /^live_[A-Za-z0-9]{20,100}$/.test(key) ? 'LIVE' : null;
    if (!e) throw new AppError('invalid_key', 'Das ist kein Mollie API-Key. Er beginnt mit test_ oder live_.', 400, { key: 'Beginnt mit test_ oder live_' });
    await limit(`provider-key:${a.id}`, 10, 10 * 60_000);
    const problem = await ping(key);
    if (problem) throw new AppError('provider_check_failed', `${problem} Der Key wurde nicht gespeichert.`, 422, { key: problem });
    const l = low(e), now = new Date();
    return change(async (tx, c) => {
      const before = effectiveMode(c), old = c[`${l}KeyEnc`] ? decrypt(c[`${l}KeyEnc`]!, 'mollie') : null;
      const keep = old && old !== key && (await running(tx, e)) > 0;
      const next = await tx.providerConfiguration.update({
        where: { id: 'mollie' },
        data: {
          [`${l}KeyEnc`]: encrypt(key, 'mollie'), [`${l}KeyLast4`]: key.slice(-4), [`${l}CheckedAt`]: now, [`${l}Error`]: null,
          ...(keep ? { [`${l}RetiredEnc`]: encrypt(old, 'mollie') } : {}),
          ...(e === 'TEST'
            ? { testActivatedKey: fingerprint(key), ...(before !== 'LIVE' ? { activeMode: 'TEST' as const } : {}) }
            : { liveApprovedAt: null, liveApprovedById: null, liveApprovedKey: null, ...(c.activeMode === 'LIVE' ? { activeMode: keyOf(c, 'TEST') ? ('TEST' as const) : ('DEMO' as const) } : {}) }),
        },
      });
      await audit(tx, a.id, 'provider.key_saved', e, { last4: key.slice(-4), mode: effectiveMode(next) });
      if (e === 'LIVE') await notify(tx, { permission: 'provider.live', kind: 'warning', title: 'Live-Key hinterlegt', body: 'Echte Zahlungen brauchen noch die ausdrückliche Freigabe durch einen Owner.', href: '/settings' });
      return toState(next);
    });
  },

  async removeKey(a, which) {
    need(a, 'provider.manage');
    if (which !== 'TEST' && which !== 'LIVE') throw new AppError('validation_error', 'Unbekannte Umgebung.');
    const l = low(which);
    return change(async (tx, c) => {
      const k = keyOf(c, which);
      if (!k) throw new AppError('not_found', 'Es ist kein Key hinterlegt.', 404);
      if (k.source === 'env') throw new AppError('key_from_env', `Dieser Key kommt aus der Umgebungsvariable MOLLIE_${which}_KEY und lässt sich nur dort entfernen.`, 409);
      const open = await running(tx, which);
      const next = await tx.providerConfiguration.update({
        where: { id: 'mollie' },
        data: {
          [`${l}KeyEnc`]: null, [`${l}KeyLast4`]: null, [`${l}CheckedAt`]: null, [`${l}Error`]: null, [`${l}RetiredEnc`]: open > 0 ? encrypt(k.key, 'mollie') : null,
          ...(which === 'LIVE' ? { liveApprovedAt: null, liveApprovedById: null, liveApprovedKey: null } : { testActivatedKey: null }), ...(c.activeMode === which ? { activeMode: 'DEMO' as const } : {}),
        },
      });
      await audit(tx, a.id, 'provider.key_removed', which, { laufendeZahlungen: open });
      if (open > 0) await notify(tx, { permission: 'provider.manage', kind: 'info', title: `Mollie-Key (${which}) entfernt`, body: `${open} laufende Vorgänge werden noch abgeglichen. Dafür bleibt der Key verschlüsselt gespeichert und wird danach von selbst gelöscht. Neue Zahlungen sind damit nicht möglich.`, href: '/settings' });
      const subs = await tx.subscription.count({ where: { environment: which, status: { in: ['ACTIVE', 'PAST_DUE'] } } });
      if (subs > 0) await notify(tx, { permission: 'provider.manage', kind: 'warning', title: `${subs} Abos laufen bei Mollie weiter`, body: 'Ohne Key kann Ayvo Payment ihre Abbuchungen weder sehen noch beenden. Kündige sie im Mollie-Dashboard oder hinterlege den Key wieder.', href: '/subscriptions' });
      return toState(next);
    });
  },

  async check(a) {
    need(a, 'provider.manage');
    await limit(`provider-check:${a.id}`, 20, 60_000);
    await checkConnections();
    await audit(db, a.id, 'provider.checked');
    return this.state();
  },

  async setMode(a, i) {
    need(a, 'provider.manage');
    if (i.mode === 'DEMO') return change(async (tx) => { const n = await tx.providerConfiguration.update({ where: { id: 'mollie' }, data: { activeMode: 'DEMO' } }); await audit(tx, a.id, 'provider.mode', 'DEMO'); return toState(n); });
    if (i.mode !== 'TEST' && i.mode !== 'LIVE') throw new AppError('validation_error', 'Unbekannter Modus.');
    const mode: Real = i.mode;
    if (mode === 'LIVE') {
      need(a, 'provider.live');
      if (a.role !== 'owner') throw forbidden('Nur ein Owner kann den Live-Betrieb freigeben.');
      if (i.confirm !== 'LIVE') throw new AppError('confirm_required', 'Bitte gib zur Bestätigung LIVE ein.', 400, { confirm: 'LIVE eingeben' });
      await limit(`live:${a.id}`, 5, 15 * 60_000);
      const u = await db.user.findFirst({ where: { id: a.id, active: true, deletedAt: null, role: { key: 'owner' } } });
      if (!u) { await audit(db, a.id, 'provider.live_denied'); throw forbidden('Nur ein Owner kann den Live-Betrieb freigeben.'); } // die Rolle zählt aus der Datenbank
      try { await confirmIdentity(a, i.code); } catch (e) { await audit(db, a.id, 'provider.live_denied'); throw e; }
    }
    const k = keyOf(await config(), mode);
    if (!k) throw new AppError('no_key', `Für ${mode} ist kein Mollie-Key hinterlegt.`, 409);
    const problem = await ping(k.key);
    await db.providerConfiguration.update({ where: { id: 'mollie' }, data: { [`${low(mode)}CheckedAt`]: new Date(), [`${low(mode)}Error`]: problem } });
    if (problem) throw new AppError('provider_check_failed', `${problem} Der Modus wurde nicht geändert.`, 422);
    return change(async (tx, c) => {
      // Der Key kann sich während der Prüfung geändert haben. Freigegeben wird nur der geprüfte.
      if (keyOf(c, mode)?.key !== k.key) throw new AppError('conflict', 'Der Key wurde gerade geändert. Bitte noch einmal.', 409);
      const n = await tx.providerConfiguration.update({ where: { id: 'mollie' }, data: { activeMode: mode, ...(mode === 'LIVE' ? { liveApprovedAt: new Date(), liveApprovedById: a.id, liveApprovedKey: fingerprint(k.key) } : { testActivatedKey: fingerprint(k.key) }) } });
      await audit(tx, a.id, mode === 'LIVE' ? 'provider.live_approved' : 'provider.mode', mode, { last4: k.key.slice(-4) });
      if (mode === 'LIVE') await notify(tx, { permission: 'provider.manage', kind: 'success', title: 'Live-Betrieb freigegeben', body: `Freigegeben von ${a.name}. Ab jetzt werden echte Zahlungen angenommen.`, href: '/settings' });
      return toState(n);
    });
  },
};

/** Beim Start und alle paar Minuten: Verbindungen prüfen, einen neuen Test-Key aus der Umgebung einmalig aktivieren, erledigte alte Keys löschen. */
export async function checkConnections() {
  for (const e of ['TEST', 'LIVE'] as const) {
    const c = await config(), k = keyOf(c, e), l = low(e);
    if (k) {
      const problem = await ping(k.key);
      if (problem !== c[`${l}Error`]) await systemEvent(problem ? 'error' : 'info', problem ? `Mollie (${e}): ${problem}` : `Mollie (${e}): Verbindung in Ordnung`);
      await db.providerConfiguration.update({ where: { id: 'mollie' }, data: { [`${l}CheckedAt`]: new Date(), [`${l}Error`]: problem } });
      if (e === 'TEST' && !problem && k.source === 'env' && c.testActivatedKey !== fingerprint(k.key)) {
        await change(async (tx, now) => {
          await tx.providerConfiguration.update({ where: { id: 'mollie' }, data: { testActivatedKey: fingerprint(k.key), ...(effectiveMode(now) === 'DEMO' ? { activeMode: 'TEST' } : {}) } });
          await audit(tx, null, 'provider.mode', 'TEST', { quelle: 'MOLLIE_TEST_KEY' });
        });
        log.info('Test-Key aus der Umgebung aktiviert');
      }
    }
    if (c[`${l}RetiredEnc`] && (await running(db, e)) === 0) { await db.providerConfiguration.update({ where: { id: 'mollie' }, data: { [`${l}RetiredEnc`]: null } }); await systemEvent('info', `Früherer Mollie-Key (${e}) gelöscht, es laufen keine Vorgänge mehr damit`); }
  }
  // Freigabe passt nicht mehr zum Key (z.B. Umgebungsvariable getauscht): sichtbar zurückstellen
  const c = await config();
  if (c.activeMode !== effectiveMode(c)) await change(async (tx, now) => {
    const eff = effectiveMode(now);
    if (now.activeMode === eff) return;
    await tx.providerConfiguration.update({ where: { id: 'mollie' }, data: { activeMode: eff } });
    await audit(tx, null, 'provider.mode', eff, { grund: 'Key fehlt oder ist nicht freigegeben' });
    await notify(tx, { permission: 'provider.manage', kind: 'warning', title: `${now.activeMode} wurde beendet`, body: 'Der Mollie-Key fehlt oder ist nicht der freigegebene.', href: '/settings' });
  });
}
