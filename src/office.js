// Büro wie eine Rezeption: Wer zu Founder, Discord Manager, Social Media oder Lead Developer möchte, geht in den
// Büro-Warteraum und wählt in #rezeption die Person. Sie bekommt in #büro-anfragen einen Ping mit Annehmen/Ablehnen.
// Jede dieser Personen hat ein festes Büro (Sprachkanal "Büro · Name"): das Team sieht es, betreten kann es nur die Person.
// Annehmen gibt dem Besuch Zutritt und holt ihn hinein. Wer das Büro wieder verlässt, verliert den Zutritt.
// Zu jedem Büro gehört eine Zugangsrolle: Wer sie hat, kommt jederzeit hinein. Die Person mit dem Büro benennt und verteilt sie selbst (/büro).
// Mit /büro anlegen bekommt eine einzelne Person ein Büro, solange sie eine bestimmte Rolle hat. Andere mit dieser Rolle bekommen keins.
import { ActionRowBuilder, ButtonStyle, ChannelType, MessageFlags, PermissionFlagsBits, StringSelectMenuBuilder, escapeMarkdown } from 'discord.js';
import { OFFICE, ROLES } from './config.js';
import { askPanel, dutiesPanel } from './content.js';
import { button, card, em, ephemeral, save, state, upsert } from './ui.js';

state.offices ??= {}; // Personen-ID -> { channel, role }: Sprachkanal und Zugangsrolle des Büros
for (const [id, o] of Object.entries(state.offices)) if (typeof o === 'string') state.offices[id] = { channel: o }; // früher nur die Kanal-ID
state.officeBinds ??= {}; // Personen-ID -> Rollen-ID aus /büro anlegen: Büro nur, solange die Person diese Rolle hat
const requests = new Map(); // Besucher-ID -> { host, msg } (nur im Speicher: nach einem Neustart neu auswählen)
const ch = (k) => `<#${state.channels[k]}>`;
const roleName = (k) => ROLES.find((r) => r.key === k)?.name ?? k;

const officeRole = (m) => OFFICE.some((k) => state.roles[k] && m.roles.cache.has(state.roles[k])); // Büro über eine der Leitungsrollen
const hasOffice = (m) => officeRole(m) || (!!state.officeBinds[m.id] && m.roles.cache.has(state.officeBinds[m.id]));

/** Wer ein Büro hat: jede Person einmal, auch mit mehreren hochrangigen Rollen. Nutzt den Mitglieder-Cache. */
export function hosts(guild) {
  const people = new Map();
  for (const key of OFFICE) {
    for (const m of guild.roles.cache.get(state.roles[key])?.members.values() ?? []) {
      if (m.user.bot) continue;
      if (!people.has(m.id)) people.set(m.id, { member: m, roles: [] });
      people.get(m.id).roles.push(roleName(key));
    }
  }
  for (const [id, role] of Object.entries(state.officeBinds)) {
    const m = guild.members.cache.get(id);
    if (m && !people.has(id) && hasOffice(m)) people.set(id, { member: m, roles: [guild.roles.cache.get(role)?.name ?? 'Büro'] });
  }
  return [...people.values()];
}

export function receptionPanel(guild) {
  const options = hosts(guild).slice(0, 25).map(({ member, roles }) => ({
    label: member.displayName.slice(0, 100), description: roles.join(', ').slice(0, 100), value: member.id,
  }));
  return card({
    sections: [`## ${em('community')} Rezeption\n` +
      'Du möchtest mit jemandem sprechen, der hier ein Büro hat?\n\n' +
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
  let room = roomOf(i.guild, i.user.id);
  if (!room) { await syncOffices(i.guild); room = roomOf(i.guild, i.user.id); }
  if (!room) return done('Dein Büro fehlt und konnte nicht angelegt werden. Bitte `/server update` ausführen.');
  await room.permissionOverwrites.edit(visitorId, GUEST, { reason: `Büro-Termin ${visitor.user.tag} bei ${i.user.tag}` });
  await visitor.voice.setChannel(room, 'Büro-Termin angenommen');
  const moved = i.member.voice.channelId && await i.member.voice.setChannel(room).then(() => true, () => false);
  return done(`<@${visitorId}> ist bei <@${i.user.id}> in ${room}${moved ? '' : '. Komm dazu, die Person wartet dort'}.`);
}

/** Verlässt ein Besuch ein Büro, verliert er den Zutritt. Verlässt jemand den Büro-Warteraum vor der Antwort, ist die Anfrage erledigt. */
export async function officeVoice(oldS, newS) {
  if (newS.channelId === oldS.channelId) return;
  const owner = Object.keys(state.offices).find((id) => state.offices[id].channel === oldS.channelId);
  if (owner && owner !== oldS.member.id && oldS.channel?.permissionOverwrites.cache.has(oldS.member.id)) await oldS.channel?.permissionOverwrites.delete(oldS.member.id, 'Besuch beendet').catch(console.error);
  if (oldS.channelId !== state.channels.officeWait) return;
  const r = requests.get(oldS.member.id);
  if (!r) return;
  requests.delete(oldS.member.id);
  await r.msg.edit(card({ sections: [`### ${em('fehler')} Besuch abgebrochen\n<@${oldS.member.id}> hat den Büro-Warteraum vor der Antwort verlassen.`] })).catch(console.error);
}

const GUEST = { ViewChannel: true, Connect: true, Speak: true, Stream: true, UseVAD: true };

const roomOf = (guild, id) => guild.channels.cache.get(state.offices[id]?.channel);

/** Feste Büros abgleichen, nie zwei Läufe gleichzeitig (sonst entstehen Kanäle und Rollen doppelt). */
let running = Promise.resolve();
export const syncOffices = (guild) => (running = running.catch(() => {}).then(() => sync(guild)));

/** Eins pro Person mit Büro (Name folgt dem Anzeigenamen), dazu die Zugangsrolle. Ohne Büro-Rolle fällt beides weg.
 *  Rechte: wie die Kategorie (nur das Team sieht es), betreten können es die Person selbst und wer die Zugangsrolle hat. */
async function sync(guild) {
  const parent = guild.channels.cache.get(state.channels.catOffice);
  if (!parent) return;
  const people = new Map(hosts(guild).map((h) => [h.member.id, h.member]));
  const desk = guild.channels.cache.get(state.channels.officeRequests);
  for (const [id, office] of Object.entries(state.offices)) {
    if (people.has(id)) continue;
    // Frisch bei Discord nachfragen: Fehlt jemand nur im Zwischenspeicher, wären sonst Raum, Rolle und alle Zugänge weg
    const member = await guild.members.fetch({ user: id, force: true }).catch((e) => (e.code === 10007 || e.code === 10013 ? null : undefined));
    if (member === undefined) continue; // Discord antwortet gerade nicht: nichts löschen
    if (member && hasOffice(member)) { people.set(id, member); continue; }
    await guild.channels.cache.get(office.channel)?.delete('Keine Büro-Rolle mehr').catch(console.error);
    await guild.roles.cache.get(office.role)?.delete('Büro gibt es nicht mehr').catch(console.error);
    if (desk?.permissionOverwrites.cache.has(id)) await desk.permissionOverwrites.delete(id, 'Kein Büro mehr').catch(console.error);
    delete state.offices[id];
    save();
  }
  for (const [id, member] of people) {
    const office = state.offices[id] ??= {}, name = `Büro · ${member.displayName}`.slice(0, 100);
    let role = guild.roles.cache.get(office.role);
    if (!role) {
      role = await guild.roles.create({ name, permissions: [], mentionable: false, hoist: false, reason: `Zugang zum Büro von ${member.user.tag}` });
      office.role = role.id;
      save();
    }
    const room = roomOf(guild, id);
    if (room) {
      if (room.name !== name) await room.setName(name).catch(console.error);
      if (!room.permissionOverwrites.cache.has(role.id)) await room.permissionOverwrites.edit(role, GUEST, { reason: 'Zugangsrolle des Büros' }).catch(console.error);
    } else {
      // Kategorie-Rechte übernehmen (nur das Team sieht es), dazu Betreten für die Person und ihre Zugangsrolle
      const ow = parent.permissionOverwrites.cache.map((o) => ({ id: o.id, allow: o.allow.toArray(), deny: o.deny.toArray() }));
      let everyone = ow.find((o) => o.id === guild.id);
      if (!everyone) ow.push(everyone = { id: guild.id, allow: [], deny: [] });
      everyone.deny.push('Connect');
      ow.push({ id, allow: [...Object.keys(GUEST), 'MoveMembers'] }, { id: role.id, allow: Object.keys(GUEST) });
      office.channel = (await guild.channels.create({ name, type: ChannelType.GuildVoice, parent: parent.id, permissionOverwrites: ow, reason: `Festes Büro für ${member.user.tag}` })).id;
      save();
    }
    // Büro über /büro anlegen: die Person muss #büro-anfragen sehen, um Besuch anzunehmen (die Leitungsrollen sehen den Kanal schon)
    if (desk && !officeRole(member) && !desk.permissionOverwrites.cache.has(id)) {
      await desk.permissionOverwrites.edit(member.user, { ViewChannel: true, ReadMessageHistory: true }, { reason: 'Hat ein Büro' }).catch(console.error);
    }
  }
}

// ---------- /büro ----------
const isLead = (m) => m.permissions.has(PermissionFlagsBits.ManageGuild); // Gründer, Discord Manager, Management
const plainName = (s) => s.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().toLowerCase(); // ohne unsichtbare Zeichen vergleichen
/** anlegen und löschen: Leitung. umbenennen, vergeben, entziehen, zugang: wer selbst ein Büro hat, nur für das eigene. */
export async function officeCommand(i) {
  const sub = i.options.getSubcommand(), guild = i.guild, target = i.options.getMember('person'), user = i.options.getUser('person');
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const say = (icon, text) => i.editReply({ content: `${em(icon)} ${text}`, allowedMentions: { parse: [] } });
  const accessIds = Object.values(state.offices).map((o) => o.role);
  if (['anlegen', 'löschen'].includes(sub)) {
    if (!isLead(i.member)) return say('schloss', 'Büros anlegen und entfernen können nur Gründer, Discord Manager und Management.');
    if (sub === 'löschen') {
      if (!state.officeBinds[user.id]) return say('info', `<@${user.id}> hat kein Büro aus \`/büro anlegen\`. Büros der Leitung hängen an deren Rolle.`);
      delete state.officeBinds[user.id];
      save();
      await syncOffices(guild);
      refreshPeoplePanels(guild);
      return say('erfolg', state.offices[user.id] ? `Die Bindung ist weg. <@${user.id}> behält das Büro über eine Leitungsrolle.` : `Das Büro von <@${user.id}> und die Zugangsrolle sind gelöscht.`);
    }
    const role = i.options.getRole('rolle');
    if (!target || target.user.bot) return say('info', 'Diese Person ist nicht auf dem Server oder ein Bot.');
    if (role.id === guild.id || role.managed || accessIds.includes(role.id)) return say('info', 'Diese Rolle geht nicht. Nimm eine normale Rolle, zum Beispiel eine Team-Rolle.');
    if (officeRole(target)) return say('info', `<@${target.id}> hat schon ein Büro über eine Leitungsrolle.`);
    state.officeBinds[target.id] = role.id;
    save();
    await syncOffices(guild);
    refreshPeoplePanels(guild);
    const o = state.offices[target.id];
    return say('erfolg', o ? `<@${target.id}> hat jetzt das Büro <#${o.channel}>, solange die Rolle <@&${role.id}> da ist. Zutritt gibt die Rolle <@&${o.role}>.\n<@${target.id}> benennt sie mit \`/büro umbenennen\` und verteilt sie mit \`/büro vergeben\`.`
      : `Gemerkt. <@${target.id}> hat die Rolle <@&${role.id}> noch nicht. Sobald sie da ist, entsteht das Büro von selbst.`);
  }
  if (!hasOffice(i.member)) return say('info', 'Du hast kein eigenes Büro.');
  if (!guild.roles.cache.has(state.offices[i.user.id]?.role)) await syncOffices(guild);
  const role = guild.roles.cache.get(state.offices[i.user.id]?.role);
  if (!role) return say('fehler', 'Die Zugangsrolle fehlt und konnte nicht angelegt werden. Bitte sag dem Discord Manager Bescheid.');
  if (sub === 'zugang') {
    const ids = [...role.members.keys()];
    return say('info', `Rolle für dein Büro: <@&${role.id}>\n${ids.length ? `Zutritt haben: ${ids.slice(0, 50).map((id) => `<@${id}>`).join(', ')}${ids.length > 50 ? ` und ${ids.length - 50} weitere` : ''}` : 'Zutritt hat noch niemand außer dir.'}`);
  }
  if (sub === 'umbenennen') {
    const name = i.options.getString('name').replace(/\s+/g, ' ').trim();
    // Kein Name, der wie eine echte Rolle aussieht: Sonst gibt sich jemand als Team aus
    const taken = [...guild.roles.cache.filter((r) => r.id !== role.id).map((r) => r.name), ...ROLES.map((r) => r.name)].some((n) => plainName(n) === plainName(name));
    if (!plainName(name) || name.includes('@')) return say('info', 'Dieser Name geht nicht. Bitte ohne @.');
    if (taken) return say('info', 'So heißt schon eine andere Rolle. Bitte nimm einen anderen Namen.');
    await role.setName(name, `Umbenannt von ${i.user.tag}`);
    return say('erfolg', `Deine Büro-Rolle heißt jetzt **${escapeMarkdown(name)}**.`);
  }
  if (!target || target.user.bot) return say('info', 'Diese Person ist nicht auf dem Server oder ein Bot.');
  if (target.id === i.user.id) return say('info', 'Du kommst in dein Büro immer hinein.');
  if (sub === 'vergeben') {
    await target.roles.add(role, `Büro-Zugang von ${i.user.tag}`);
    return say('erfolg', `<@${target.id}> hat jetzt die Rolle <@&${role.id}> und kommt jederzeit in dein Büro.`);
  }
  await target.roles.remove(role, `Büro-Zugang entzogen von ${i.user.tag}`);
  return say('erfolg', `<@${target.id}> hat keinen Zutritt mehr zu deinem Büro.`);
}

/** Rollen geändert: Büros, Rezeption (wer ein Büro hat) und Zuständigkeiten (wer welche Rolle hat) nachziehen, gebündelt. */
let timer;
export function refreshPeoplePanels(guild) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    await syncOffices(guild).catch(console.error);
    const panels = [['reception', 'reception', () => receptionPanel(guild)], ['teamList', 'teamList', () => dutiesPanel(guild)], ['teamList', 'askList', () => askPanel(guild)]];
    for (const [channelKey, key, build] of panels) {
      const channel = guild.channels.cache.get(state.channels[channelKey]);
      if (channel && (state.messages[key] || (key === 'askList' && state.messages.teamList))) await upsert(channel, key, build()).catch(console.error);
    }
    save();
  }, 15_000);
}
