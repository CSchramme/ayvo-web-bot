// Eigene Sprachkanäle: Wer „Zuhause erstellen“ beitritt, bekommt einen Kanal „Zu Hause von …“ und wird hineingeholt. Ist er leer, verschwindet er.
// Im Chat des Kanals steht eine Karte: abschließen, Plätze begrenzen, einladen, rauswerfen. Bedienen kann sie nur, wem das Zuhause gehört.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, escapeMarkdown, PermissionFlagsBits as P, StringSelectMenuBuilder, UserSelectMenuBuilder } from 'discord.js';
import { card, em, ephemeral, save, state } from './ui.js';

state.zuhause ??= {}; // Kanal-ID -> { owner, zu, plaetze }
const H = () => state.zuhause;
const GAST = { ViewChannel: true, Connect: true }, FENSTER = 600_000, HOECHSTENS = 5;
const baut = new Set(), zuletzt = new Map(); // Personen-ID -> Zeitpunkte: höchstens fünf neue Kanäle in zehn Minuten
export const zuhauseName = (m) => `🏠│Zu Hause von ${m.displayName}`.slice(0, 100);
const still = (p, was) => Promise.resolve(p).catch((e) => console.error(`[zuhause] ${was}:`, e.message));

function karte(id) {
  const z = H()[id], reihe = (x) => new ActionRowBuilder().addComponents(x);
  return card({ sections: [`### ${em(z.zu ? 'schloss' : 'community')} Zu Hause von <@${z.owner}>\n${z.zu ? 'Abgeschlossen: Herein kommt nur, wen du einlädst.' : 'Offen: Alle können vorbeikommen.'}${z.plaetze ? ` Platz ist für ${z.plaetze}.` : ''}\nSobald niemand mehr da ist, verschwindet der Kanal.`], rows: [
    reihe(new ButtonBuilder().setCustomId('zuhause:schloss').setLabel(z.zu ? 'Aufschließen' : 'Abschließen').setStyle(ButtonStyle.Secondary)),
    reihe(new StringSelectMenuBuilder().setCustomId('zuhause:plaetze').setPlaceholder('Plätze begrenzen').addOptions([0, 2, 3, 4, 5, 6, 8, 10, 15, 20].map((n) => ({ label: n ? `${n} Personen` : 'Ohne Grenze', value: String(n), default: n === (z.plaetze ?? 0) })))),
    reihe(new UserSelectMenuBuilder().setCustomId('zuhause:einladen').setPlaceholder('Jemanden einladen').setMaxValues(5)),
    reihe(new UserSelectMenuBuilder().setCustomId('zuhause:raus').setPlaceholder('Jemanden rauswerfen')),
  ] });
}
const leer = (kanal) => ![...kanal.members.values()].some((m) => !m.user.bot);
async function raeumeAuf(guild, id) {
  const kanal = guild.channels.cache.get(id);
  if (kanal && !leer(kanal)) return;
  if (kanal) await kanal.delete('Zuhause ist leer').catch((e) => { if (e.code !== 10003) throw e; }); // 10003: schon weg
  delete H()[id]; save();
}
async function baue(m) {
  const guild = m.guild, start = guild.channels.cache.get(state.channels.homeCreate), alt = Object.keys(H()).find((id) => H()[id].owner === m.id && guild.channels.cache.has(id));
  if (alt) return m.voice.setChannel(alt, 'Zurück ins eigene Zuhause');
  const now = Date.now(), zeiten = (zuletzt.get(m.id) ?? []).filter((t) => now - t < FENSTER);
  if (zeiten.length >= HOECHSTENS) { await m.voice.setChannel(null, 'Zu viele neue Kanäle'); return void await m.send(`${em('info')} Du hast gerade oft hintereinander ein Zuhause erstellt. In zehn Minuten geht es wieder.`).catch(() => {}); }
  zuletzt.set(m.id, [...zeiten, now]);
  const kanal = await guild.channels.create({ name: zuhauseName(m), type: ChannelType.GuildVoice, parent: start.parentId, reason: `Zuhause für ${m.user.username}`,
    permissionOverwrites: [...(start.parent?.permissionOverwrites.cache.values() ?? [])].filter((o) => o.id !== m.id).map((o) => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })).concat({ id: m.id, type: 1, allow: [P.ViewChannel, P.Connect, P.Speak, P.Stream] }) });
  H()[kanal.id] = { owner: m.id, zu: false, plaetze: 0 }; save();
  try { await m.voice.setChannel(kanal, 'Eigenes Zuhause'); } catch (e) { await raeumeAuf(guild, kanal.id); if (m.voice.channelId) throw e; return; } // schon wieder weg, bevor der Kanal fertig war
  await still(kanal.send(karte(kanal.id)), 'Karte');
}
export async function zuhauseVoice(alt, neu) {
  if (alt.channelId === neu.channelId) return;
  if (H()[alt.channelId]) await raeumeAuf(neu.guild, alt.channelId);
  const m = neu.member;
  if (!neu.channelId || neu.channelId !== state.channels.homeCreate || !m || m.user.bot || baut.has(m.id)) return;
  baut.add(m.id);
  try { await baue(m); } finally { baut.delete(m.id); }
}

/** Knopf und Auswahlen auf der Karte. */
export async function zuhauseAktion(i, was) {
  const z = H()[i.channelId], kanal = i.channel;
  if (!z) return i.reply(ephemeral(`${em('info')} Dieses Zuhause gibt es nicht mehr.`));
  if (i.user.id !== z.owner) return i.reply(ephemeral(`${em('schloss')} Das kann nur <@${z.owner}>.`));
  if (was === 'schloss') {
    const zu = !z.zu, rolle = i.guild.roles.everyone.id;
    await kanal.permissionOverwrites.edit(rolle, { Connect: zu ? false : null }, { reason: zu ? 'Zuhause abgeschlossen' : 'Zuhause aufgeschlossen' });
    z.zu = zu; save(); return i.update(karte(i.channelId));
  }
  if (was === 'plaetze') { const n = Number(i.values[0]); await kanal.setUserLimit(n); z.plaetze = n; save(); return i.update(karte(i.channelId)); }
  const leute = [...i.members.values()].filter((m) => m.id !== z.owner && !m.user?.bot);
  if (!leute.length) return i.reply(ephemeral(`${em('info')} Wähl jemand anderen aus.`));
  if (was === 'einladen') {
    for (const m of leute) await kanal.permissionOverwrites.edit(m.id, GAST, { reason: 'Ins Zuhause eingeladen' });
    return i.reply({ content: `${em('community')} ${leute.map((m) => `<@${m.id}>`).join(', ')}: <@${z.owner}> lädt dich ein. ${kanal}`, allowedMentions: { users: leute.map((m) => m.id) } });
  }
  const ziel = await i.guild.members.fetch(leute[0].id).catch(() => null);
  if (!ziel) return i.reply(ephemeral(`${em('info')} Diese Person ist nicht mehr auf dem Server.`));
  if (ziel.permissions.has(P.ModerateMembers)) return i.reply(ephemeral(`${em('sicherheit')} Moderation und Leitung kannst du nicht rauswerfen.`));
  await kanal.permissionOverwrites.edit(ziel.id, { Connect: false }, { reason: 'Aus dem Zuhause geworfen' });
  if (ziel.voice.channelId === kanal.id) await ziel.voice.setChannel(null, 'Aus dem Zuhause geworfen');
  return i.reply(ephemeral(`${em('erfolg')} ${escapeMarkdown(ziel.displayName)} kommt hier nicht mehr herein. Mit „Jemanden einladen“ hebst du das auf.`));
}

/** Nach einem Neustart: leere Kanäle löschen und alle bedienen, die in der Zwischenzeit warten. */
export async function startZuhause(guild) {
  for (const id of Object.keys(H())) await still(raeumeAuf(guild, id), 'Aufräumen');
  for (const m of guild.channels.cache.get(state.channels.homeCreate)?.members?.values() ?? []) await still(zuhauseVoice({ channelId: null }, m.voice), 'Kanal');
}
