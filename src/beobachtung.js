// Beobachtungs-Status: die offen sichtbare Rolle „Beobachtung“. Wer sie trägt, dessen Aktivität auf Discord und den
// Ayvo-Websites wird protokolliert und ausschließlich dem Discord Manager (MANAGER_ID) im Team-Panel gezeigt.
// Die Rolle ist bewusst normal sichtbar, damit die Person weiß, dass sie beobachtet wird (steht in web/datenschutz.html).
// Kein Mitlesen privater Nachrichten anderer: protokolliert wird nur, was die Person selbst im Server und in den Panels tut.
import { MANAGER_ID, OBSERVE_SEE } from './config.js';
import { save, state } from './ui.js';

state.observe ??= {}; // userId -> { name, since, active, lastAt, events: [{ at, area, text }] }
const CAP = 500, TEXT = 300, KEEP = 60 * 86_400_000; // je Person 500 Ereignisse, Text gekürzt, 60 Tage aufbewahrt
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
function push(e, area, text, now) {
  e.events.push({ at: now, area, text: String(text ?? '').slice(0, TEXT) });
  if (e.events.length > CAP) e.events = e.events.slice(-CAP);
  e.lastAt = now;
}

/** Ereignis festhalten – nur, solange die Person die Rolle trägt. */
export function track(member, area, text, { throttleMs = 0, now = Date.now() } = {}) {
  if (!observed(member)) return;
  if (throttleMs) { const k = `${member.id}:${area}:${text}`; if (now - (throttle.get(k) ?? 0) < throttleMs) return; throttle.set(k, now); }
  push(entry(member.id, member.displayName ?? member.user?.username), area, text, now);
  save();
}
/** Nur die ID ist bekannt (z. B. Rolle gerade entzogen): nur ergänzen, wenn die Person schon beobachtet wird. */
export function trackId(id, name, area, text, now = Date.now()) {
  if (!O()[id]) return;
  push(entry(id, name), area, text, now);
  save();
}

// ---------- Discord-Ereignisse ----------
export function trackMessage(msg) {
  if (!msg?.member || !observed(msg.member)) return;
  const ch = msg.channel?.name ? `#${msg.channel.name}` : 'Kanal';
  const body = (msg.content ?? '').trim();
  const extra = msg.attachments?.size ? ` [${msg.attachments.size} Anhang]` : '';
  track(msg.member, 'discord', `${ch}: ${body || '(ohne Text)'}${extra}`, { throttleMs: 1200 });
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
  const what = i.isChatInputCommand?.() ? `Befehl /${i.commandName}`
    : i.isButton?.() ? 'Knopf gedrückt'
      : i.isModalSubmit?.() ? 'Formular abgeschickt'
        : i.isAnySelectMenu?.() ? 'Auswahl getroffen' : 'Interaktion';
  track(i.member, 'discord', what, { throttleMs: 500 });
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
function prune(now = Date.now()) {
  for (const [id, e] of Object.entries(O())) {
    e.events = e.events.filter((v) => now - v.at < KEEP);
    if (!e.events.length && !e.active) delete O()[id];
  }
}
export function observeList() {
  prune();
  return Object.entries(O()).map(([id, e]) => ({ id, name: e.name, since: e.since, active: !!e.active, count: e.events.length, lastAt: e.lastAt ?? e.since }))
    .sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
}
export function observeDetail(id) {
  const e = O()[id];
  return e ? { id, name: e.name, since: e.since, active: !!e.active, events: e.events.slice().reverse() } : null;
}
export function clearObserve(id) { if (!O()[id]) return false; delete O()[id]; save(); return true; }
