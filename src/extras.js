// Kleine Befehle und Kanäle aus den Vorschlägen: /besprechung (Teambesprechung), /website (Links schnell posten), #zählen.
import { GuildScheduledEventEntityType as EntityType, GuildScheduledEventPrivacyLevel as Privacy, MessageFlags } from 'discord.js';
import { LINKS } from './config.js';
import { card, em, ephemeral, save, state, webUrl } from './ui.js';

// ---------- /besprechung datum uhrzeit [thema]: Termin in #team-news mit Ping an das Team, dazu ein Discord-Event im Kanal Team-Besprechung ----------
/** "12.12." / "12.12.2026" und "19:00" / "19 Uhr" -> Zeitpunkt in deutscher Zeit (Sommer-/Winterzeit richtig), sonst null. */
export function parseMeeting(date, time, now = new Date()) {
  const d = String(date).trim().match(/^(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?$/);
  const t = String(time).trim().toLowerCase().replace(/\s*uhr$/, '').match(/^(\d{1,2})(?::|\.)?(\d{2})?$/);
  if (!d || !t) return null;
  const [day, month, hour, min] = [+d[1], +d[2], +t[1], +(t[2] ?? 0)];
  let year = d[3] ? +(d[3].length === 2 ? `20${d[3]}` : d[3]) : now.getFullYear();
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || min > 59) return null;
  const at = (y) => {
    const guess = Date.UTC(y, month - 1, day, hour, min);
    // Abstand Berlin zu UTC an diesem Tag: so oft wie nötig korrigieren (zweimal reicht auch an der Umstellung)
    const off = (ms) => Date.parse(new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T') + 'Z') - ms;
    const first = guess - off(guess);
    return guess - off(first);
  };
  let ms = at(year);
  if (!d[3] && ms < now.getTime() - 86_400_000) ms = at(++year); // "05.01." im Dezember meint nächstes Jahr
  return new Date(Date.UTC(year, month - 1, day)).getUTCMonth() === month - 1 ? ms : null; // 31.02. gibt es nicht
}

export async function tbCommand(i) {
  const at = parseMeeting(i.options.getString('datum'), i.options.getString('uhrzeit'));
  if (!at) return i.reply(ephemeral(`${em('fehler')} Datum oder Uhrzeit nicht lesbar. Beispiel: datum:12.12. uhrzeit:19:00`));
  if (at < Date.now()) return i.reply(ephemeral(`${em('fehler')} Der Termin liegt in der Vergangenheit.`));
  const topic = i.options.getString('thema')?.trim() || 'Teambesprechung';
  const news = i.guild.channels.cache.get(state.channels.teamNews);
  if (!news) return i.reply(ephemeral('Den Kanal #team-news gibt es noch nicht. Bitte /server update ausführen.'));
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const voice = state.channels.teamVoice;
  const event = voice ? await i.guild.scheduledEvents.create({
    name: topic, scheduledStartTime: new Date(at), privacyLevel: Privacy.GuildOnly, entityType: EntityType.Voice, channel: voice,
    description: `Eingetragen von ${i.member.displayName}`,
  }).catch(() => null) : null;
  const team = state.roles.team;
  const s = Math.floor(at / 1000);
  const msg = await news.send(card({
    sections: [`### ${em('kalender')} ${topic}\n**<t:${s}:F>** (<t:${s}:R>)${voice ? `\nOrt: <#${voice}>` : ''}\nEingetragen von <@${i.user.id}>` +
      (event ? `\n\n[Im Discord-Event auf „Interessiert“ klicken](${event.url}), dann erinnert Discord dich.` : '') + (team ? `\n<@&${team}>` : '')],
    mentions: { roles: team ? [team] : [] },
  }));
  return i.editReply(`${em('erfolg')} Teambesprechung eingetragen: ${msg.url}${event ? '' : ' (Discord-Event ging nicht, nur die Nachricht)'}`);
}

// ---------- /website [link] [user]: wichtige Links schnell posten (Vorschlag aus der Community) ----------
export function quickLinks() {
  const web = [['Mitmachen im Team', '/mitmachen', 'Alles zum Ayvo Team und wie man dazukommt'], ['Bewerben', '/bewerben', 'Bewerbung fürs Team'],
    ['Wer macht was', '/befehle', 'Befehle und Zuständigkeiten im Überblick']]
    .map(([label, path, text]) => ({ label, url: webUrl(path), text })).filter((l) => l.url);
  return [...LINKS, ...web].slice(0, 25);
}

export async function websiteCommand(i) {
  const links = quickLinks();
  if (!links.length) return i.reply(ephemeral('Es sind noch keine Links eingetragen (LINKS in config.js).'));
  const pick = i.options.getString('link');
  const list = pick ? links.filter((l) => l.label === pick) : links;
  const user = i.options.getUser('person');
  return i.reply(card({
    sections: [`### ${em('link')} ${pick ? list[0]?.label ?? 'Link' : 'Wichtige Links'}${user ? ` für <@${user.id}>` : ''}\n` +
      list.map((l) => `**[${l.label}](${l.url})**${l.text ? ` · ${l.text}` : ''}`).join('\n')],
    mentions: { users: user ? [user.id] : [] },
  }));
}

// ---------- #zählen: abwechselnd hochzählen, der Bot passt auf ----------
state.counting ??= { n: 0, last: null, best: 0 };
export async function onCount(msg) {
  if (msg.channelId !== state.channels.counting || msg.author.bot || msg.system) return;
  const c = state.counting;
  const n = /^\d{1,9}$/.test(msg.content.trim()) ? Number(msg.content.trim()) : null;
  const why = n === null ? 'Hier nur die nächste Zahl schreiben.' : msg.author.id === c.last ? 'Nicht zweimal hintereinander, warte auf jemand anderen.'
    : n !== c.n + 1 ? `Verzählt, als Nächstes kommt die **${c.n + 1}**.` : null;
  if (why) {
    await msg.delete().catch(() => {});
    const hint = await msg.channel.send({ content: `<@${msg.author.id}> ${why}`, allowedMentions: { users: [msg.author.id] } }).catch(() => null);
    if (hint) setTimeout(() => hint.delete().catch(() => {}), 6000);
    return;
  }
  Object.assign(c, { n, last: msg.author.id, best: Math.max(c.best, n) });
  save();
  if (n % 100 === 0 && state.emojis.ayvo_erfolg) await msg.react(state.emojis.ayvo_erfolg).catch(() => {});
}
