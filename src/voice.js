// Sprach-Support: Warteraum mit Ansage, Benachrichtigung ans Team, private Support-Räume.
import { createReadStream } from 'node:fs';
import {
  AudioPlayerStatus, StreamType, VoiceConnectionStatus, createAudioPlayer, createAudioResource,
  entersState, getVoiceConnection, joinVoiceChannel,
} from '@discordjs/voice';
import { ActionRowBuilder, ButtonStyle, ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { MANAGER_ID, STAFF, TICKET_PING } from './config.js';
import { ACTIVE_MINUTES, activeTeam, isStaff } from './tickets.js';
import { isRecording } from './protokoll.js';
import { isBridging } from './meet.js';
import { asset, button, card, em, ephemeral, save, state, teamPing } from './ui.js';

const REMINDER_MS = 60_000;     // Erinnerungsansage, solange jemand wartet
const player = createAudioPlayer();
const calls = new Map();        // userId -> { msg: Meldung in #team-ticket-log, since } (nur im Speicher)
let reminder;

const play = (name) => player.play(createAudioResource(createReadStream(asset(`voice/${name}.ogg`)), { inputType: StreamType.OggOpus }));
const callers = (channel) => channel.members.filter((m) => !m.user.bot);
const now = () => Math.floor(Date.now() / 1000);

async function connect(channel) {
  let conn = getVoiceConnection(channel.guild.id);
  if (conn && (conn.joinConfig.channelId !== channel.id || conn.state.status === VoiceConnectionStatus.Disconnected)) {
    conn.destroy();
    conn = undefined;
  }
  if (!conn) {
    conn = joinVoiceChannel({ channelId: channel.id, guildId: channel.guild.id, adapterCreator: channel.guild.voiceAdapterCreator, selfDeaf: true });
    conn.subscribe(player);
  }
  await entersState(conn, VoiceConnectionStatus.Ready, 20_000);
}

function hangUp(guildId) {
  clearInterval(reminder);
  reminder = undefined;
  player.stop();
  const conn = getVoiceConnection(guildId); // nur den Warteraum verlassen, nie ein laufendes Protokoll oder Meeting trennen
  if (conn?.joinConfig.channelId === state.channels.waitingRoom) conn.destroy();
}

async function notify(member, channel) {
  if (calls.has(member.id)) return;
  const log = member.guild.channels.cache.get(state.channels.ticketLog);
  // Wie bei Tickets: nur wer im Team gerade aktiv ist (in den letzten 30 Minuten geschrieben), sonst die Support-Rollen
  const active = (await activeTeam(member.guild, { user: member.id, type: 'general' })).slice(0, 5);
  const ping = active.length ? null : teamPing(TICKET_PING);
  const msg = await log.send(card({
    sections: [`### ${em('mikrofon')} Sprach-Support: <@${member.id}> wartet\n` +
      `im ${channel} seit <t:${now()}:R> · ` +
      (ping ? ping.text : `${active.map((m) => `<@${m.id}>`).join(' ')} (aktiv in den letzten ${ACTIVE_MINUTES} Minuten)`)],
    rows: [new ActionRowBuilder().addComponents(button(`voice:accept:${member.id}`, 'Annehmen', 'support', ButtonStyle.Success))],
    mentions: ping ? { roles: ping.ids } : { users: active.map((m) => m.id) },
  }));
  calls.set(member.id, { msg, since: Date.now() });
}

async function joined(member, channel) {
  await notify(member, channel); // zuerst das Team informieren, auch falls die Ansage scheitert
  if (isRecording(channel.guild.id) || isBridging(channel.guild.id)) return; // der Bot schreibt gerade in einem anderen Kanal mit und kann nicht zugleich im Warteraum sein
  await connect(channel);
  await new Promise((r) => setTimeout(r, 1000)); // der Client des Users braucht kurz, bis er Audio empfängt
  play('warteraum');
  reminder ??= setInterval(() => player.state.status === AudioPlayerStatus.Idle && play('erinnerung'), REMINDER_MS);
}

async function left(member, channel) {
  const pending = calls.get(member.id)?.msg;
  if (pending) {
    calls.delete(member.id);
    await pending.edit(card({ sections: [`### ${em('fehler')} Sprach-Support: aufgelegt\n<@${member.id}> hat den Warteraum vor der Annahme verlassen.`] })).catch(console.error);
  }
  if (!callers(channel).size) hangUp(channel.guild.id);
}

export async function onVoiceState(oldS, newS) {
  const wr = state.channels.waitingRoom;
  if (!wr || newS.member.user.bot || oldS.channelId === newS.channelId) return; // Mute/Deafen ignorieren
  if (newS.channelId === wr) await joined(newS.member, newS.channel);
  if (oldS.channelId === wr) await left(oldS.member, oldS.channel);

  const room = oldS.channel; // leerer Support-Raum wird entfernt
  if (room && state.voiceRooms[room.id] && !room.members.size) {
    delete state.voiceRooms[room.id];
    save();
    await room.delete('Sprach-Support beendet');
  }
}

// Button "Annehmen" -> privaten Raum anlegen und beide hineinverschieben
export async function acceptCall(i, userId) {
  if (!isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Nur das Support-Team kann Anrufe annehmen.`));
  await i.deferUpdate();
  calls.delete(userId);
  const member = await i.guild.members.fetch(userId).catch(() => null);
  if (member?.voice.channelId !== state.channels.waitingRoom) {
    return i.editReply(card({ sections: [`### ${em('fehler')} Sprach-Support\n<@${userId}> ist nicht mehr im Warteraum.`] }));
  }
  const allow = [P.ViewChannel, P.Connect, P.Speak, P.Stream, P.UseVAD];
  const room = await i.guild.channels.create({
    name: `Support · ${member.displayName}`.slice(0, 100),
    type: ChannelType.GuildVoice,
    parent: state.channels.catSupport,
    permissionOverwrites: [
      { id: i.guild.id, deny: [P.ViewChannel] },
      { id: member.id, allow },
      ...STAFF.map((k) => ({ id: state.roles[k], allow })),
    ],
    reason: `Sprach-Support für ${member.user.tag}`,
  });
  state.voiceRooms[room.id] = member.id;
  save();
  await member.voice.setChannel(room, 'Sprach-Support angenommen');
  if (i.member.voice.channelId) await i.member.voice.setChannel(room).catch(console.error);
  await i.editReply(card({ sections: [`### ${em('erfolg')} Sprach-Support angenommen\n<@${member.id}> ist mit <@${i.user.id}> in ${room} · <t:${now()}:t>`] }));
}

/** Nach einem Neustart: verwaiste Support-Räume entfernen, Wartende wieder begrüßen. */
export async function resumeVoice(guild) {
  for (const id of Object.keys(state.voiceRooms)) {
    const room = guild.channels.cache.get(id);
    if (room?.members.size) continue;
    delete state.voiceRooms[id];
    await room?.delete('Sprach-Support beendet').catch(console.error);
  }
  save();
  const wr = guild.channels.cache.get(state.channels.waitingRoom);
  for (const m of wr ? callers(wr).values() : []) await joined(m, wr).catch(console.error);
}

/** Live-Zustand für das Team-Panel. */
export function voiceStatus(guild) {
  const wr = guild.channels.cache.get(state.channels.waitingRoom);
  return {
    waiting: wr ? callers(wr).map((m) => ({ name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), since: calls.get(m.id)?.since ?? null })) : [],
    rooms: Object.keys(state.voiceRooms).map((id) => guild.channels.cache.get(id)).filter(Boolean)
      .map((r) => ({ name: r.name, members: r.members.map((m) => m.displayName) })),
  };
}

/**
 * Hebt eine Server-Stummschaltung (Mikrofon oder Kopfhörer) beim Discord Manager sofort wieder auf, auch wenn er schon stumm in einen Kanal kommt.
 * Selbst stummschalten bleibt möglich. Außerhalb eines Sprachkanals lässt Discord keine Änderung zu, dann greift es beim nächsten Beitritt.
 */
export async function keepUnmuted(state) {
  if (state?.id !== MANAGER_ID || !state.channelId || !(state.serverMute || state.serverDeaf)) return;
  // Beides in einer Anfrage, das ist schneller als zwei. Direkt über REST, ohne vorher das Mitglied zu laden
  await state.guild.members.edit(state.id, { ...(state.serverMute && { mute: false }), ...(state.serverDeaf && { deaf: false }), reason: 'Stummschaltung beim Discord Manager wird automatisch aufgehoben' });
}
