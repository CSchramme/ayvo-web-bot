// Weitere Websites im Panel (src/websites.js): Hinweise für einzelne Panels und Seiten, Meldungen für die Status-Seite.
import { randomBytes } from 'node:crypto';
import { pokeStatus } from './statusmessung.js';
import { linkOk, noticeOf } from './seitentexte.js';
import { save, state } from './ui.js';

state.siteHints ??= {}; // Website -> { text, link, at }
state.statusNotes ??= []; // [{ id, titel, stand, schritte: [{ zeit, text }] }], Aufbau wie meldungen.json in ayvohome/ayvo-status

/** Websites mit Hinweis. Schlüssel wie die Subdomains in web.js. Shop, Marketplace und ayvo-home.eu haben eine eigene Hinweisleiste. */
export const HINT_SITES = { partner: 'Partner', beta: 'Beta-Portal', ai: 'Ayvo AI', meet: 'Meet', api: 'API-Dokumentation', team: 'Team-Panel', drive: 'Drive', dev: 'Entwicklung', mail: 'Webmail', watch: 'Watch', gesetz: 'Gesetz' };
const line = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

export const hint = (site) => { const h = Object.hasOwn(HINT_SITES, site) ? state.siteHints[site] : null; return h ? { text: h.text, link: h.link } : { text: '', link: '' }; };
export const hintHtml = (site) => noticeOf({ on: !!hint(site).text, ...hint(site) });
export const hintList = () => Object.entries(HINT_SITES).map(([id, name]) => ({ id, name, ...hint(id), at: state.siteHints[id]?.at ?? null }));
/** Leerer Text blendet den Hinweis aus. */
export function setHints({ sites, text, link }) {
  const list = [...new Set(Array.isArray(sites) ? sites : [])], t = line(text), l = String(link ?? '').trim();
  if (!list.length || !list.every((s) => typeof s === 'string' && Object.hasOwn(HINT_SITES, s))) return 'Wähle mindestens eine Website.';
  if (t.length > 160) return 'Der Hinweis darf höchstens 160 Zeichen haben.';
  if (l && !linkOk(l)) return 'Der Link beginnt mit https:// oder /.';
  for (const s of list) if (t) state.siteHints[s] = { text: t, link: l, at: Date.now() }; else delete state.siteHints[s];
  save();
  return null;
}

export const STANDS = { pruefung: 'Wir prüfen das', behebung: 'Wird behoben', beobachtung: 'Wird beobachtet', geplant: 'Geplante Wartung', erledigt: 'Erledigt' };
/** Öffentlich: Die Messung bei GitHub holt diese Liste ab und legt sie neben die Messwerte. So bleibt sie sichtbar, wenn dieser Server ausfällt. */
export const publicNotes = () => state.statusNotes.map(({ titel, stand, schritte }) => ({ titel, stand, schritte }));
export const openNotes = () => state.statusNotes.filter((n) => n.stand !== 'erledigt').length;
/** Neue Meldung (ohne id) oder nächster Schritt. Gibt einen Fehler oder null zurück. */
export function setNote(id, { titel, stand, text }) {
  const old = id && state.statusNotes.find((n) => n.id === id), t = line(titel), s = String(text ?? '').replace(/\r/g, '').trim();
  if (id && !old) return 'Diese Meldung gibt es nicht mehr.';
  if (!t || t.length > 120) return 'Der Titel braucht 1 bis 120 Zeichen.';
  if (!Object.hasOwn(STANDS, stand)) return 'Bitte einen Stand wählen.';
  if (s.length > 600 || (!s && (!old || old.stand !== stand))) return 'Schreib in 1 bis 600 Zeichen, was gerade los ist.';
  const step = s && { zeit: new Date().toISOString(), text: s };
  if (old) { Object.assign(old, { titel: t, stand }); if (step) old.schritte = [...old.schritte, step].slice(-20); }
  else state.statusNotes = [{ id: randomBytes(6).toString('hex'), titel: t, stand, schritte: [step] }, ...state.statusNotes].slice(0, 30);
  save(); pokeStatus();
  return null;
}
export function dropNote(id) {
  const n = state.statusNotes.find((x) => x.id === id);
  if (!n) return 'Diese Meldung gibt es nicht mehr.';
  state.statusNotes = state.statusNotes.filter((x) => x !== n);
  save(); pokeStatus();
  return null;
}
