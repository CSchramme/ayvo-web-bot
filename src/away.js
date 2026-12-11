// Abwesenheit im Team: /abwesend bis:… [ab:…] [grund:…] und /wieder-da.
// Wer abwesend ist, bekommt keine neuen Tickets zugeteilt, taucht nicht bei /zuweisen, im Panel oder beim Sprach-Support als aktiv auf.
import { teamRolesOf } from './team.js';
import { card, em, ephemeral, save, state } from './ui.js';
import { parseMeeting } from './extras.js';

const MAX_DAYS = 180;
const day = (ms) => new Date(ms).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'long' });

/** Abwesenheit, die gerade gilt (ab-Datum erreicht, bis-Datum noch nicht vorbei), sonst null. */
export function awayNow(id, now = Date.now()) {
  const a = state.away?.[id];
  return a && a.from <= now && now < a.until ? a : null;
}

const openTickets = (id) => Object.values(state.tickets).filter((t) => t.claimedBy === id && !t.closedAt).length;
const teamChat = (guild, text) => guild.channels.cache.get(state.channels.teamChat)?.send({ ...card({ sections: [text] }), allowedMentions: { parse: [] } }).catch(console.error);

export async function awayCommand(i) {
  if (!teamRolesOf(i.member).length) return i.reply(ephemeral(`${em('schloss')} Abmelden können sich nur Teammitglieder.`));
  const now = Date.now();
  for (const [id, a] of Object.entries(state.away ?? {})) if (a.until <= now) delete state.away[id]; // abgelaufene aufräumen

  if (i.commandName === 'wieder-da') {
    if (!state.away?.[i.user.id]) return i.reply(ephemeral(`${em('info')} Du bist gar nicht abgemeldet.`));
    delete state.away[i.user.id];
    save();
    await teamChat(i.guild, `### ${em('erfolg')} ${i.member.displayName} ist wieder da\nBekommt ab jetzt wieder Tickets zugeteilt.`);
    return i.reply(ephemeral(`${em('erfolg')} Willkommen zurück. Sobald du etwas schreibst, bekommst du wieder Tickets zugeteilt.`));
  }

  const ab = i.options.getString('ab');
  const from = ab ? parseMeeting(ab, '0:00') : now;
  const until = parseMeeting(i.options.getString('bis'), '23:59');
  if (!from || !until) return i.reply(ephemeral(`${em('fehler')} Datum nicht lesbar. Beispiel: bis:20.12. oder ab:15.12. bis:20.12.`));
  if (until < now) return i.reply(ephemeral(`${em('fehler')} Das bis-Datum liegt in der Vergangenheit.`));
  if (until < from) return i.reply(ephemeral(`${em('fehler')} Das bis-Datum liegt vor dem ab-Datum.`));
  if (until - now > MAX_DAYS * 86_400_000) return i.reply(ephemeral(`${em('fehler')} Höchstens ${MAX_DAYS} Tage im Voraus. Für länger sprich bitte mit deiner Leitung.`));
  const reason = i.options.getString('grund')?.trim() || null;
  (state.away ??= {})[i.user.id] = { from: Math.max(from, now), until: until + 59_999, reason, name: i.member.displayName, at: now };
  save();

  const when = from > now ? `vom ${day(from)} bis ${day(until)}` : `bis ${day(until)}`;
  await teamChat(i.guild, `### ${em('info')} ${i.member.displayName} ist ${when} abwesend${reason ? `\n**Grund:** ${reason}` : ''}\nIn dieser Zeit teilt der Bot keine Tickets zu.`);
  const open = openTickets(i.user.id);
  return i.reply(ephemeral(`${em('erfolg')} Du bist ${when} abgemeldet und bekommst in der Zeit keine Tickets zugeteilt. ` +
    'Danach geht es von selbst weiter, früher zurück mit `/wieder-da`.' +
    (open ? `\n${em('info')} Du hast noch ${open === 1 ? 'ein übernommenes Ticket' : `${open} übernommene Tickets`}. Gib ${open === 1 ? 'es' : 'sie'} mit \`/unclaim\` frei oder mit \`/zuweisen\` an jemanden weiter.` : '')));
}
