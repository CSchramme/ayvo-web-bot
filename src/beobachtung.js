// Beobachtungs-Status: die offen sichtbare Rolle „Beobachtung“. Wer sie trägt, dessen Aktivität auf Discord und den
// Ayvo-Websites wird protokolliert und ausschließlich dem Discord Manager (MANAGER_ID) im Team-Panel gezeigt.
// Die Rolle ist bewusst normal sichtbar, damit die Person weiß, dass sie beobachtet wird (steht in web/datenschutz.html).
// Kein Mitlesen privater Nachrichten anderer: protokolliert wird nur, was die Person selbst im Server und in den Panels tut.
import { MANAGER_ID, OBSERVE_SEE } from './config.js';
import { aufbereitet, lesbareAngaben, lesbareInteraktion, lesbarerAufruf } from './beobachtungstexte.js';
import { save, state } from './ui.js';

state.observe ??= {}; // userId -> { name, since, active, lastAt, events: [{ at, area, text, art, ort, detail, link, id, mal, bis }] }, ältere Einträge haben nur at, area, text
const CAP = 5000, TEXT = 300, KEEP = 60 * 86_400_000, BUENDEL = 10 * 60_000; // je Person 5000 Ereignisse, Text gekürzt, 60 Tage aufbewahrt
const O = () => state.observe;
const throttle = new Map(); // gegen Fluten durch Wiederholung, nur im Speicher

/** Das Dashboard sieht der Discord Manager und wer eine in OBSERVE_SEE genannte Rolle trägt, sonst niemand – auch nicht der Founder oder ein Administrator. */
export const canObserve = (m) => m?.id === MANAGER_ID || OBSERVE_SEE.some((r) => !!m?.roles?.cache?.has(r));
/** Trägt die Person die Beobachtungs-Rolle gerade? */
export const observed = (member) => !!state.roles?.observe && !!member?.roles?.cache?.has(state.roles.observe);

function entry(id, name) {
  const e = (O()[id] ??= { name: name ?? null, since: Date.now(), active: true, events: [] });
  if (name) e.name = name;
  return e;
}
function push(e, area, text, now, mehr = {}) {
  const neu = { at: now, area, text: String(text ?? '').slice(0, TEXT) };
  for (const k of ['art', 'ort', 'detail', 'link', 'id']) if (mehr[k]) neu[k] = String(mehr[k]).slice(0, TEXT);
  e.events.push(neu);
  if (e.events.length > CAP) e.events = e.events.slice(-CAP);
  e.lastAt = now;
  return neu;
}

/** Ereignis festhalten – nur, solange die Person die Rolle trägt. */
export function track(member, area, text, { throttleMs = 0, now = Date.now(), ...mehr } = {}) {
  if (!observed(member)) return null;
  if (throttleMs) { const k = `${member.id}:${area}:${text}:${mehr.ort ?? ''}:${mehr.detail ?? ''}`; if (now - (throttle.get(k) ?? 0) < throttleMs) return null; throttle.set(k, now); }
  const neu = push(entry(member.id, member.displayName ?? member.user?.username), area, text, now, mehr);
  save(); return neu;
}
/** Aufruf im Panel. Offene Seiten fragen alle paar Sekunden nach: Das wird ein Eintrag mit Anzahl statt hunderter gleicher, sonst verdrängen sie das Wichtige. */
export function trackAufruf(member, method, path, now = Date.now()) {
  if (!observed(member)) return null;
  const a = lesbarerAufruf(method, path), alt = method === 'GET' && O()[member.id]?.events.slice(-20).findLast((v) => v.id === a.id && v.area === 'web');
  if (alt && now - (alt.bis ?? alt.at) < BUENDEL) { alt.mal = (alt.mal ?? 1) + 1; alt.bis = now; O()[member.id].lastAt = now; save(); return alt; }
  return track(member, 'web', a.text, { ...a, now });
}
/** Was bei einer Aktion im Panel angegeben wurde (nur Art, Rolle, Person und Ähnliches) */
export function trackAngaben(eintrag, body, guild) { const d = eintrag && lesbareAngaben(body, guild); if (d) { eintrag.detail = d.slice(0, TEXT); save(); } }
/** Nur die ID ist bekannt (z. B. Rolle gerade entzogen): nur ergänzen, wenn die Person schon beobachtet wird. */
export function trackId(id, name, area, text, now = Date.now()) {
  if (!O()[id]) return;
  push(entry(id, name), area, text, now);
  save();
}

// ---------- Discord-Ereignisse ----------
export function trackMessage(msg) {
  if (!msg?.member || !observed(msg.member)) return;
  const body = (msg.content ?? '').trim();
  const extra = msg.attachments?.size ? ` [${msg.attachments.size} Anhang]` : '';
  track(msg.member, 'discord', `${body.slice(0, TEXT - 20) || '(ohne Text)'}${extra}`, { throttleMs: 1200, art: 'Nachricht', ort: msg.channel?.name ? `#${msg.channel.name}` : null, link: msg.id && msg.guildId ? `https://discord.com/channels/${msg.guildId}/${msg.channelId ?? msg.channel?.id}/${msg.id}` : null, id: msg.id });
}
export function trackVoice(oldS, newS) {
  const m = newS?.member ?? oldS?.member;
  if (!m || !observed(m)) return;
  const name = (s) => s?.channel?.name ?? 'Sprachkanal';
  if (!oldS.channelId && newS.channelId) track(m, 'voice', `Sprachkanal betreten: ${name(newS)}`);
  else if (oldS.channelId && !newS.channelId) track(m, 'voice', `Sprachkanal verlassen: ${name(oldS)}`);
  else if (oldS.channelId !== newS.channelId) track(m, 'voice', `Sprachkanal gewechselt: ${name(newS)}`);
}
export function trackInteraction(i) {
  if (!i?.inGuild?.() || !i.member?.roles?.cache || !observed(i.member)) return;
  const a = lesbareInteraktion(i);
  if (a) track(i.member, 'discord', a.text, { ...a, throttleMs: 500 });
}
/** Rollenänderung: Beginn/Ende der Beobachtung festhalten, und solange sie läuft auch andere Rollen. */
export function trackRoleChange(oldM, newM) {
  const roleId = state.roles?.observe;
  if (!roleId || !oldM.roles?.cache) return;
  const has = newM.roles.cache.has(roleId), had = oldM.roles.cache.has(roleId);
  if (has && !had) { const e = entry(newM.id, newM.displayName); e.since = Date.now(); e.active = true; push(e, 'status', 'Beobachtung begonnen', Date.now()); save(); }
  else if (!has && had && O()[newM.id]) { const e = O()[newM.id]; e.active = false; push(e, 'status', 'Beobachtung beendet', Date.now()); save(); }
  if (!has) return;
  const nameOf = (id) => newM.guild.roles.cache.get(id)?.name ?? id;
  const added = [...newM.roles.cache.keys()].filter((r) => r !== roleId && !oldM.roles.cache.has(r)).map(nameOf);
  const removed = [...oldM.roles.cache.keys()].filter((r) => r !== roleId && !newM.roles.cache.has(r)).map(nameOf);
  if (added.length) track(newM, 'status', `Rolle erhalten: ${added.join(', ')}`);
  if (removed.length) track(newM, 'status', `Rolle entfernt: ${removed.join(', ')}`);
}

// ---------- Dashboard ----------
/** Löscht Einträge, die älter als 60 Tage sind (so steht es in web/datenschutz.html), sonst nichts. Rückgabe: Anzahl */
export function prune(now = Date.now()) {
  let weg = 0, leer = 0;
  for (const [id, e] of Object.entries(O())) {
    const bleibt = e.events.filter((v) => now - v.at < KEEP);
    weg += e.events.length - bleibt.length; e.events = bleibt;
    if (!e.events.length && !e.active) { delete O()[id]; leer++; }
  }
  if (weg || leer) save();
  return weg;
}
/** Beim Start und dann täglich aufräumen, auch wenn niemand die Ansicht öffnet */
export function startBeobachtung() {
  const lauf = () => { try { const n = prune(); if (n) console.log(`[beobachtung] ${n} Einträge nach 60 Tagen gelöscht`); } catch (e) { console.error(e); } };
  lauf(); setInterval(lauf, 86_400_000).unref();
}
export function observeList() {
  prune();
  return Object.entries(O()).map(([id, e]) => ({ id, name: e.name, since: e.since, active: !!e.active, count: e.events.length, lastAt: e.lastAt ?? e.since }))
    .sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
}
export function observeDetail(id) {
  const e = O()[id];
  return e ? { id, name: e.name, since: e.since, active: !!e.active, events: e.events.map(aufbereitet).reverse() } : null;
}
const BEREICH = { discord: 'Discord', voice: 'Sprache', web: 'Website', status: 'Status' };
/** CSV für Excel (Semikolon, BOM), älteste zuerst. id: nur diese Person, sonst alle. Ändert und löscht nichts. */
export function observeCsv(id) {
  const zelle = (v) => { const s = String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&"); return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const uhr = (ms, teil) => (ms ? new Date(ms)[teil === 'tag' ? 'toLocaleDateString' : 'toLocaleTimeString']('de-DE', { timeZone: 'Europe/Berlin', ...(teil === 'tag' ? { day: '2-digit', month: '2-digit', year: 'numeric' } : {}) }) : '');
  const leute = Object.entries(O()).filter(([k]) => !id || k === id), zeilen = leute.flatMap(([k, e]) => e.events.map((v) => ({ k, e, v: aufbereitet(v) }))).sort((a, b) => a.v.at - b.v.at);
  const kopf = ['Person', 'Discord-ID', 'Datum', 'Uhrzeit', 'Bereich', 'Art', 'Was', 'Ort', 'Details', 'Anzahl', 'Zuletzt um', 'Link', 'Technische Kennung', 'Beobachtung'];
  // ="…": Excel rundet sonst die letzten Stellen der Discord-ID weg
  return `\ufeff${[kopf.map(zelle).join(';'), ...zeilen.map(({ k, e, v }) => [zelle(e.name), /^\d+$/.test(k) ? `="${k}"` : zelle(k), ...[uhr(v.at, 'tag'), uhr(v.at, 'zeit'), BEREICH[v.area] ?? v.area, v.art, v.text, v.ort, v.detail, v.mal, uhr(v.bis, 'zeit'), v.link, v.id, e.active ? 'läuft' : 'beendet'].map(zelle)].join(';'))].join('\r\n')}\r\n`;
}
export function clearObserve(id) { if (!O()[id]) return false; delete O()[id]; save(); return true; }
