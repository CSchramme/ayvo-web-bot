// Passwörter im Team-Panel: gemeinsamer Tresor fürs Management (Founder, Discord Manager, Rolle Management).
// Passwörter liegen mit VAULT_SECRET (AES-256-GCM) verschlüsselt in state.json. Die Liste enthält nie ein Passwort,
// es kommt nur einzeln über /reveal und jedes Anzeigen oder Kopieren landet mit Person und Zeit im Verlauf des Eintrags.
import { createHash, randomBytes } from 'node:crypto';
import { MANAGER_ID, OWNER_ID } from './config.js';
import { limited, seal, unseal } from './mail.js';
import { save, state } from './ui.js';

state.vault ??= { entries: {} }; // id -> { name, user, url, note, cat, pass: verschlüsselt, by, at, edited, log: [{ by, at, act }] }

export const vaultKey = (secret) => (secret ? createHash('sha256').update(secret).digest() : null);
const KEY = vaultKey(process.env.VAULT_SECRET);
const ACTS = { show: 'angezeigt', copy: 'kopiert', create: 'angelegt', edit: 'bearbeitet', pass: 'Passwort geändert' };
const MAX = { name: 120, user: 200, url: 500, note: 2000, cat: 60, pass: 500 };

export const canVault = (m) => [OWNER_ID, MANAGER_ID].includes(m.id) || ['founder', 'coFounder', 'manager', 'management'].some((k) => state.roles?.[k] && m.roles.cache.has(state.roles[k]));

const view = (id, e) => ({ id, name: e.name, user: e.user, url: e.url, note: e.note, cat: e.cat, by: e.by, at: e.at, edited: e.edited, log: e.log.slice(-50).reverse() });
const log = (e, me, act) => { e.log.push({ by: me.displayName ?? me.id, at: Date.now(), act: ACTS[act] }); if (e.log.length > 200) e.log.splice(0, e.log.length - 200); };
const clean = (b) => Object.fromEntries(Object.entries(MAX).map(([k, n]) => [k, String(b?.[k] ?? '').trim().slice(0, n)]));

/** Alle Anfragen unter /api/vault. id und act aus dem Pfad, body: JSON (POST). Gibt [Status, Antwort] zurück. */
export function vaultApi(method, id, act, body, me, key = KEY) {
  if (!canVault(me)) return [403, { error: 'Passwörter sieht nur das Management.' }];
  if (!key) return [503, { error: 'Der Passwort-Tresor ist aus: VAULT_SECRET fehlt in der .env.' }];
  const E = state.vault.entries;
  if (method === 'GET' && !id) return [200, { entries: Object.entries(E).map(([i, e]) => view(i, e)).sort((a, b) => a.name.localeCompare(b.name, 'de')) }];
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  if (!id) { // neu
    const v = clean(body);
    if (!v.name || !v.pass) return [400, { error: 'Name und Passwort sind Pflicht.' }];
    const nid = randomBytes(9).toString('hex');
    E[nid] = { ...v, pass: seal(v.pass, key), by: me.displayName ?? me.id, at: Date.now(), edited: null, log: [] };
    log(E[nid], me, 'create');
    save();
    return [200, view(nid, E[nid])];
  }
  const e = E[id];
  if (!e) return [404, { error: 'Eintrag nicht gefunden.' }];
  if (act === 'reveal') {
    if (limited(`vault:${me.id}`, 60, 10 * 60_000)) return [429, { error: 'Zu viele Abrufe. Bitte kurz warten.' }];
    let pass;
    try { pass = unseal(e.pass, key); } catch { return [500, { error: 'Passwort lässt sich nicht entschlüsseln (VAULT_SECRET geändert?).' }]; }
    log(e, me, body?.act === 'copy' ? 'copy' : 'show');
    save();
    return [200, { pass }];
  }
  if (act === 'delete') { delete E[id]; save(); return [200, { ok: true }]; }
  if (act) return [404, { error: 'Nicht gefunden' }];
  const v = clean(body); // bearbeiten: leeres Passwort behält das alte
  if (!v.name) return [400, { error: 'Name ist Pflicht.' }];
  const { pass, ...rest } = v;
  Object.assign(e, rest, { edited: Date.now() }, pass ? { pass: seal(pass, key) } : {});
  log(e, me, pass ? 'pass' : 'edit');
  save();
  return [200, view(id, e)];
}
