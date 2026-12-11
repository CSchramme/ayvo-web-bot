// Abwesenheit im Team: /abwesend bis:… [ab:…] [grund:…] und /wieder-da, im Team-Panel auch für andere (Founder, Discord Manager, Admins).
// Wer abwesend ist, bekommt keine neuen Tickets zugeteilt, taucht nicht bei /zuweisen, im Panel oder beim Sprach-Support als aktiv auf.
import { teamRolesOf } from './team.js';
import { card, em, ephemeral, save, state } from './ui.js';
import { parseMeeting } from './extras.js';

const MAX_DAYS = 180;
const day = (ms) => new Date(ms).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'long' });
// "20.12.", "20.12.2026" (Discord) oder "2026-12-20" (Datumsfeld im Panel)
const parseDay = (s, time) => {
  const iso = String(s ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return parseMeeting(iso ? `${iso[3]}.${iso[2]}.${iso[1]}` : s, time);
};

/** Abwesenheit, die gerade gilt (ab-Datum erreicht, bis-Datum noch nicht vorbei), sonst null. */
export function awayNow(id, now = Date.now()) {
  const a = state.away?.[id];
  return a && a.from <= now && now < a.until ? a : null;
}

const prune = (now = Date.now()) => { for (const [id, a] of Object.entries(state.away ?? {})) if (a.until <= now) delete state.away[id]; };

/** Für das Team-Panel: aktuelle und geplante Abwesenheiten, die nächste zuerst. */
export function awayList() {
  prune();
  return Object.entries(state.away ?? {}).map(([id, a]) => ({ id, name: a.name, from: a.from, until: a.until, reason: a.reason, by: a.byName ?? null, now: !!awayNow(id) }))
    .sort((a, b) => a.from - b.from);
}

const openTickets = (id) => Object.values(state.tickets).filter((t) => t.claimedBy === id && !t.closedAt).length;
const teamChat = (guild, text) => guild.channels.cache.get(state.channels.teamChat)?.send({ ...card({ sections: [text] }), allowedMentions: { parse: [] } }).catch(console.error);
const whenText = (a, now = Date.now()) => (a.from > now ? `vom ${day(a.from)} bis ${day(a.until)}` : `bis ${day(a.until)}`);

/**
 * Abmelden: member ist die abwesende Person, by wer es einträgt (sie selbst oder jemand aus der Leitung).
 * Rückgabe: Fehlertext oder der Eintrag.
 */
export async function setAway(member, { from: ab, until: bis, reason }, by = member) {
  if (!teamRolesOf(member).length) return `${member.displayName} ist nicht im Team.`;
  const now = Date.now();
  prune(now);
  const from = ab ? parseDay(ab, '0:00') : now;
  const until = parseDay(bis, '23:59');
  if (!from || !until) return 'Datum nicht lesbar. Beispiel: bis:20.12. oder ab:15.12. bis:20.12.';
  if (until < now) return 'Das bis-Datum liegt in der Vergangenheit.';
  if (until < from) return 'Das bis-Datum liegt vor dem ab-Datum.';
  if (until - now > MAX_DAYS * 86_400_000) return `Höchstens ${MAX_DAYS} Tage im Voraus.`;
  const why = String(reason ?? '').trim().slice(0, 200) || null;
  const other = by.id !== member.id;
  const a = (state.away ??= {})[member.id] = { from: Math.max(from, now), until: until + 59_999, reason: why, name: member.displayName, at: now, ...(other ? { by: by.id, byName: by.displayName } : {}) };
  save();
  await teamChat(member.guild, `### ${em('info')} ${member.displayName} ist ${whenText(a, now)} abwesend${why ? `\n**Grund:** ${why}` : ''}\nIn dieser Zeit teilt der Bot keine Tickets zu.` +
    (other ? `\n-# Eingetragen von ${by.displayName}` : ''));
  return a;
}

/** Abmeldung beenden. Rückgabe: Fehlertext oder null. */
export async function endAway(guild, id, by) {
  const a = state.away?.[id];
  if (!a) return 'Diese Person ist nicht abgemeldet.';
  delete state.away[id];
  save();
  const self = by.id === id;
  await teamChat(guild, `### ${em('erfolg')} ${a.name} ist wieder da\nBekommt ab jetzt wieder Tickets zugeteilt.${self ? '' : `\n-# Beendet von ${by.displayName}`}`);
  return null;
}

export async function awayCommand(i) {
  if (!teamRolesOf(i.member).length) return i.reply(ephemeral(`${em('schloss')} Abmelden können sich nur Teammitglieder.`));
  if (i.commandName === 'wieder-da') {
    prune();
    if (!state.away?.[i.user.id]) return i.reply(ephemeral(`${em('info')} Du bist gar nicht abgemeldet.`));
    await endAway(i.guild, i.user.id, i.member);
    return i.reply(ephemeral(`${em('erfolg')} Willkommen zurück. Sobald du etwas schreibst, bekommst du wieder Tickets zugeteilt.`));
  }
  const a = await setAway(i.member, { from: i.options.getString('ab'), until: i.options.getString('bis'), reason: i.options.getString('grund') });
  if (typeof a === 'string') return i.reply(ephemeral(`${em('fehler')} ${a}`));
  const open = openTickets(i.user.id);
  return i.reply(ephemeral(`${em('erfolg')} Du bist ${whenText(a)} abgemeldet und bekommst in der Zeit keine Tickets zugeteilt. ` +
    'Danach geht es von selbst weiter, früher zurück mit `/wieder-da`.' +
    (open ? `\n${em('info')} Du hast noch ${open === 1 ? 'ein übernommenes Ticket' : `${open} übernommene Tickets`}. Gib ${open === 1 ? 'es' : 'sie'} mit \`/unclaim\` frei oder mit \`/zuweisen\` an jemanden weiter.` : '')));
}
