// Sprachzeit: wie lange wer in Sprachkanälen war (ohne AFK-Kanal), je Tag, für die Statistik im Team-Panel.
import { save, state } from './ui.js';

state.voiceTime ??= {}; // userId -> { total: ms, days: { 'YYYY-MM-DD': ms } }
const live = new Map(); // userId -> seit wann noch nicht gutgeschrieben (ms)
const KEEP_DAYS = 35;
const day = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); // YYYY-MM-DD, deutsche Zeit

const counts = (s) => !!s?.channelId && s.channelId !== s.guild.afkChannelId && !s.member?.user.bot;

/** Bis jetzt gelaufene Zeit gutschreiben. shortcut: alles zählt für den Tag des Gutschreibens, Mitternacht wird nicht geteilt. */
function credit(id, now = Date.now()) {
  const from = live.get(id);
  if (from == null) return;
  const e = (state.voiceTime[id] ??= { total: 0, days: {} });
  e.total += now - from;
  e.days[day(now)] = (e.days[day(now)] ?? 0) + (now - from);
  live.set(id, now);
}

export function onVoiceTime(oldS, newS, now = Date.now()) {
  const id = newS.id;
  const was = counts(oldS), is = counts(newS);
  if (was && !is) { credit(id, now); live.delete(id); save(); }
  if (!was && is) live.set(id, now);
}

/** Nach dem Start: wer schon im Sprachkanal ist, zählt ab jetzt; alle 5 Minuten gutschreiben, damit ein Neustart wenig verliert. */
export function startVoiceTime(guild) {
  for (const s of guild.voiceStates.cache.values()) if (counts(s)) live.set(s.id, Date.now());
  setInterval(() => {
    for (const id of live.keys()) credit(id);
    const cut = day(Date.now() - KEEP_DAYS * 86_400_000);
    for (const e of Object.values(state.voiceTime)) for (const d of Object.keys(e.days)) if (d < cut) delete e.days[d];
    if (live.size) save();
  }, 5 * 60_000).unref();
}

/** Für das Panel: die meisten Minuten der letzten 7 Tage, insgesamt und wer gerade drin ist. */
export function voiceStats(guild, now = Date.now()) {
  const week = new Set(Array.from({ length: 7 }, (_, i) => day(now - i * 86_400_000)));
  const open = (id) => (live.has(id) ? now - live.get(id) : 0);
  const rows = Object.entries(state.voiceTime).map(([id, e]) => ({
    id, total: e.total + open(id), week: Object.entries(e.days).reduce((s, [d, ms]) => s + (week.has(d) ? ms : 0), 0) + open(id), now: live.has(id),
    name: guild.members.cache.get(id)?.displayName ?? null,
  }));
  for (const id of live.keys()) if (!state.voiceTime[id]) rows.push({ id, total: open(id), week: open(id), now: true, name: guild.members.cache.get(id)?.displayName ?? null });
  return rows.filter((r) => r.total > 0).sort((a, b) => b.week - a.week || b.total - a.total).slice(0, 15);
}
