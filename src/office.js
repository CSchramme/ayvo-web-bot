// Büro wie eine Rezeption: Wer zu Founder, Discord Manager, Social Media oder Lead Developer möchte, geht in den
// Büro-Warteraum und wählt in #rezeption die Person. Sie bekommt in #büro-anfragen einen Ping mit Annehmen/Ablehnen.
// Jede dieser Personen hat ein festes Büro (Sprachkanal "Büro · Name"): das Team sieht es, betreten kann es nur die Person.
// Annehmen gibt dem Besuch Zutritt und holt ihn hinein. Wer das Büro wieder verlässt, verliert den Zutritt.
import { ActionRowBuilder, ButtonStyle, ChannelType, StringSelectMenuBuilder } from 'discord.js';
import { OFFICE, ROLES } from './config.js';
import { dutiesPanel } from './content.js';
import { button, card, em, ephemeral, save, state, upsert } from './ui.js';

state.offices ??= {}; // Personen-ID -> Kanal-ID des festen Büros
const requests = new Map(); // Besucher-ID -> { host, msg } (nur im Speicher: nach einem Neustart neu auswählen)
const ch = (k) => `<#${state.channels[k]}>`;
const roleName = (k) => ROLES.find((r) => r.key === k)?.name ?? k;

/** Wer ein Büro hat: jede Person einmal, auch mit mehreren hochrangigen Rollen. Nutzt den Mitglieder-Cache. */
export function hosts(guild) {
  const people = new Map();
  for (const key of OFFICE) {
    for (const m of guild.roles.cache.get(state.roles[key])?.members.values() ?? []) {
      if (m.user.bot) continue;
      if (!people.has(m.id)) people.set(m.id, { member: m, keys: [] });
      people.get(m.id).keys.push(key);
    }
  }
  return [...people.values()];
}

export function receptionPanel(guild) {
  const options = hosts(guild).slice(0, 25).map(({ member, keys }) => ({
    label: member.displayName.slice(0, 100), description: keys.map(roleName).join(', ').slice(0, 100), value: member.id,
  }));
  return card({
    sections: [`## ${em('community')} Rezeption\n` +
      `Du möchtest mit ${OFFICE.map(roleName).join(', ').replace(/, ([^,]*)$/, ' oder $1')} sprechen?\n\n` +
      `**1.** Geh in den ${ch('officeWait')}.\n**2.** Wähle unten aus, zu wem du möchtest.\n` +
      '**3.** Die Person bekommt Bescheid und holt dich in ihr Büro, oder sagt dir per DM ab.'],
    rows: options.length ? [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId('office:pick').setPlaceholder('Zu wem möchtest du?').addOptions(options))] : [],
  });
}

/** Auswahl in #rezeption */
export async function officePick(i) {
  const host = hosts(i.guild).find((h) => h.member.id === i.values[0]);
  if (!host) return i.reply(ephemeral(`${em('fehler')} Diese Person hat gerade kein Büro mehr.`));
  if (host.member.id === i.user.id) return i.reply(ephemeral(`${em('info')} Das bist du selbst.`));
  if (i.member.voice.channelId !== state.channels.officeWait) {
    return i.reply(ephemeral(`${em('info')} Bitte geh zuerst in den ${ch('officeWait')} und wähle dann hier aus.`));
  }
  if (requests.has(i.user.id)) return i.reply(ephemeral(`${em('info')} Du hast schon angefragt. Bleib im Büro-Warteraum, du wirst geholt.`));
  const channel = i.guild.channels.cache.get(state.channels.officeRequests);
  if (!channel) return i.reply(ephemeral(`${em('fehler')} Das Büro ist gerade nicht besetzt.`));
  const msg = await channel.send(card({
    sections: [`### ${em('community')} Besuch für <@${host.member.id}>\n<@${i.user.id}> möchte zu dir und wartet im ${ch('officeWait')} seit <t:${Math.floor(Date.now() / 1000)}:R>.`],
    rows: [new ActionRowBuilder().addComponents(
      button(`office:accept:${i.user.id}`, 'Annehmen', 'erfolg', ButtonStyle.Success),
      button(`office:decline:${i.user.id}`, 'Ablehnen', 'fehler'),
    )],
    mentions: { users: [host.member.id] },
  }));
  requests.set(i.user.id, { host: host.member.id, msg });
  return i.reply(ephemeral(`${em('erfolg')} ${host.member.displayName} weiß Bescheid. Bleib im Büro-Warteraum, du wirst geholt oder bekommst eine DM.`));
}

/** Annehmen / Ablehnen in #büro-anfragen: nur die angefragte Person. */
export async function officeDecide(i, accept, visitorId) {
  const r = requests.get(visitorId);
  if (!r) return i.reply(ephemeral(`${em('info')} Diese Anfrage ist nicht mehr offen.`));
  if (i.user.id !== r.host) return i.reply(ephemeral(`${em('schloss')} Annehmen oder ablehnen kann nur <@${r.host}>.`));
  requests.delete(visitorId);
  const visitor = await i.guild.members.fetch(visitorId).catch(() => null);
  const done = (text) => i.update(card({ sections: [`### ${em(accept ? 'erfolg' : 'fehler')} Besuch für ${i.member.displayName}\n${text}`] }));
  if (!accept) {
    const dm = await visitor?.send(`${em('info')} **${i.member.displayName}** hat gerade keine Zeit für dich. ` +
      'Versuch es später noch einmal.').then(() => true, () => false);
    return done(`<@${visitorId}> abgelehnt${dm ? ', per DM informiert' : ' (DM nicht zugestellt)'}.`);
  }
  if (visitor?.voice.channelId !== state.channels.officeWait) return done(`<@${visitorId}> ist nicht mehr im Büro-Warteraum.`);
  let room = i.guild.channels.cache.get(state.offices[i.user.id]);
  if (!room) { await syncOffices(i.guild); room = i.guild.channels.cache.get(state.offices[i.user.id]); }
  if (!room) return done('Dein Büro fehlt und konnte nicht angelegt werden. Bitte `/server update` ausführen.');
  await room.permissionOverwrites.edit(visitorId, GUEST, { reason: `Büro-Termin ${visitor.user.tag} bei ${i.user.tag}` });
  await visitor.voice.setChannel(room, 'Büro-Termin angenommen');
  const moved = i.member.voice.channelId && await i.member.voice.setChannel(room).then(() => true, () => false);
  return done(`<@${visitorId}> ist bei <@${i.user.id}> in ${room}${moved ? '' : '. Komm dazu, die Person wartet dort'}.`);
}

/** Verlässt ein Besuch ein Büro, verliert er den Zutritt. Verlässt jemand den Büro-Warteraum vor der Antwort, ist die Anfrage erledigt. */
export async function officeVoice(oldS, newS) {
  if (newS.channelId === oldS.channelId) return;
  const owner = Object.keys(state.offices).find((id) => state.offices[id] === oldS.channelId);
  if (owner && owner !== oldS.member.id) await oldS.channel?.permissionOverwrites.delete(oldS.member.id, 'Besuch beendet').catch(console.error);
  if (oldS.channelId !== state.channels.officeWait) return;
  const r = requests.get(oldS.member.id);
  if (!r) return;
  requests.delete(oldS.member.id);
  await r.msg.edit(card({ sections: [`### ${em('fehler')} Besuch abgebrochen\n<@${oldS.member.id}> hat den Büro-Warteraum vor der Antwort verlassen.`] })).catch(console.error);
}

const GUEST = { ViewChannel: true, Connect: true, Speak: true, Stream: true, UseVAD: true };

/** Feste Büros abgleichen: eins pro Person mit Büro-Rolle (Name folgt dem Anzeigenamen), ohne Rolle wird es gelöscht.
 *  Rechte: wie die Kategorie (nur das Team sieht es), betreten kann es nur die Person selbst. */
export async function syncOffices(guild) {
  const parent = guild.channels.cache.get(state.channels.catOffice);
  if (!parent) return;
  const people = new Map(hosts(guild).map((h) => [h.member.id, h.member]));
  for (const [id, channelId] of Object.entries(state.offices)) {
    if (people.has(id)) continue;
    await guild.channels.cache.get(channelId)?.delete('Keine Büro-Rolle mehr').catch(console.error);
    delete state.offices[id];
  }
  for (const [id, member] of people) {
    const name = `Büro · ${member.displayName}`.slice(0, 100);
    const room = guild.channels.cache.get(state.offices[id]);
    if (room) { if (room.name !== name) await room.setName(name).catch(console.error); continue; }
    // Kategorie-Rechte übernehmen (nur das Team sieht es), dazu Betreten nur für die Person
    const ow = parent.permissionOverwrites.cache.map((o) => ({ id: o.id, allow: o.allow.toArray(), deny: o.deny.toArray() }));
    let everyone = ow.find((o) => o.id === guild.id);
    if (!everyone) ow.push(everyone = { id: guild.id, allow: [], deny: [] });
    everyone.deny.push('Connect');
    ow.push({ id, allow: ['ViewChannel', 'Connect', 'Speak', 'Stream', 'UseVAD', 'MoveMembers'] });
    const created = await guild.channels.create({ name, type: ChannelType.GuildVoice, parent: parent.id, permissionOverwrites: ow, reason: `Festes Büro für ${member.user.tag}` });
    state.offices[id] = created.id;
  }
  save();
}

/** Rollen geändert: Büros, Rezeption (wer ein Büro hat) und Zuständigkeiten (wer welche Rolle hat) nachziehen, gebündelt. */
let timer;
export function refreshPeoplePanels(guild) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    await syncOffices(guild).catch(console.error);
    const panels = [['reception', 'reception', () => receptionPanel(guild)], ['teamList', 'teamList', () => dutiesPanel(guild)]];
    for (const [channelKey, key, build] of panels) {
      const channel = guild.channels.cache.get(state.channels[channelKey]);
      if (channel && state.messages[key]) await upsert(channel, key, build()).catch(console.error);
    }
    save();
  }, 15_000);
}
