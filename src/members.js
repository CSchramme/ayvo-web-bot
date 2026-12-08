// Begrüßung neuer Mitglieder und Abschied in #kommen-und-gehen. Braucht den "Server Members Intent".
import { ContainerBuilder, MessageFlags, escapeMarkdown } from 'discord.js';
import { ACCENT, em, state } from './ui.js';

function memberCard(member, text) {
  const c = new ContainerBuilder().setAccentColor(ACCENT).addSectionComponents((s) => s
    .addTextDisplayComponents((t) => t.setContent(text))
    .setThumbnailAccessory((th) => th.setURL(member.user.displayAvatarURL({ size: 256, extension: 'png' }))));
  return { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}
const channelOf = (guild) => guild.channels.cache.get(state.channels.joins);

export async function welcome(member) {
  if (member.user.bot) return;
  await channelOf(member.guild)?.send(memberCard(member,
    `## ${em('community')} Willkommen bei Ayvo\n<@${member.id}> ist neu dabei. Schön, dass du da bist!\n\n` +
    `Starte in <#${state.channels.rules}>: Regeln bestätigen, dann ist der ganze Server freigeschaltet.\n` +
    `-# Mitglied Nr. ${member.guild.memberCount.toLocaleString('de-DE')}`));
}

export async function goodbye(member) {
  if (member.user.bot) return;
  const name = escapeMarkdown(member.displayName ?? member.user.username);
  await channelOf(member.guild)?.send(memberCard(member,
    `### ${em('pfeil')} Tschüss, ${name}\n@${escapeMarkdown(member.user.username)} hat den Server verlassen.\n` +
    `-# Wir sind jetzt ${member.guild.memberCount.toLocaleString('de-DE')}.`));
}
