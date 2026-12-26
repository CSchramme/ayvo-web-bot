// /teamupdate formular: ein Formular für Aufnahme, Rollenwechsel und Rauswurf. Wer es ausführt und die letzte Rolle trägt der Bot selbst ein.
import { MessageFlags, ModalBuilder, TextInputStyle } from 'discord.js';
import { ROLES, STAFF } from './config.js';
import { announceLeave, announceTeam, grantable, leaveTeam, mayGrant, switchTeamRole, teamRolesOf } from './team.js';
import { em, ephemeral } from './ui.js';

const OUT = 'raus';
const roleName = (k) => ROLES.find((r) => r.key === k).name;

/** Das Formular für eine Person. Rückgabe: Fehlertext oder Modal. */
export function teamForm(actor, member) {
  const allowed = grantable(actor).filter((k) => STAFF.includes(k));
  if (!allowed.length) return 'Du darfst keine Team-Rollen vergeben.';
  const had = teamRolesOf(member);
  const drop = had.filter((k) => allowed.includes(k));
  const choices = allowed.filter((k) => had.includes(k) || mayGrant(actor, k)).map((k) => ({ label: roleName(k), value: k }));
  if (had.length) choices.push({ label: 'Keine: raus aus dem Team', value: OUT, description: 'Nimmt alle Team-Rollen und verkündet den Abschied' });
  if (!choices.length) return 'Du darfst dieser Person keine Team-Rolle geben.';
  const modal = new ModalBuilder().setCustomId(`teamform:submit:${member.id}`).setTitle(`Team-Update: ${member.displayName}`.slice(0, 45));
  if (drop.length) {
    modal.addLabelComponents((l) => l.setLabel('Letzte Rolle').setDescription('Fällt weg. Nichts wählen: bisherige Rollen bleiben, die neue kommt dazu')
      .setStringSelectMenuComponent((s) => s.setCustomId('drop').setRequired(false).setMinValues(0).setMaxValues(drop.length)
        .addOptions(drop.map((k) => ({ label: roleName(k), value: k, default: k === had[0] })))));
  }
  return modal.addLabelComponents(
    (l) => l.setLabel('Neue Rolle').setStringSelectMenuComponent((s) => s.setCustomId('role').setPlaceholder('Rolle wählen').addOptions(choices)),
    (l) => l.setLabel('Grund').setDescription('Steht für alle lesbar in #team-updates. Bitte nichts Privates.')
      .setTextInputComponent((x) => x.setCustomId('reason').setStyle(TextInputStyle.Paragraph).setMinLength(3).setMaxLength(300)),
  );
}

export async function openTeamForm(i, member) {
  const form = teamForm(i.member, member);
  return typeof form === 'string' ? i.reply(ephemeral(`${em('fehler')} ${form}`)) : i.showModal(form);
}

export async function submitTeamForm(i, userId) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const fail = (text) => i.editReply(`${em('fehler')} ${text}`);
  // Frisch laden: Seit dem Öffnen des Formulars können sich Rollen geändert haben
  const member = await i.guild.members.fetch({ user: userId, force: true }).catch(() => null);
  if (!member) return fail('Diese Person ist nicht auf dem Server.');
  const key = i.fields.getStringSelectValues('role')[0];
  const reason = i.fields.getTextInputValue('reason').trim();
  if (!reason) return fail('Bitte einen Grund eintragen.');
  const byName = i.member.displayName;
  let text, msg;
  if (key === OUT) {
    const res = await leaveTeam(i.member, member);
    if (typeof res === 'string') return fail(res);
    text = `${member.displayName} ist nicht mehr im Team.`;
    msg = await announceLeave(i.guild, member, res.names, byName, reason).catch(console.error);
  } else {
    const drop = i.fields.fields.has('drop') ? i.fields.getStringSelectValues('drop') : [];
    const res = await switchTeamRole(i.member, member, key, drop);
    if (typeof res === 'string') return fail(res);
    text = `${member.displayName} ist jetzt **${roleName(key)}**.`;
    msg = await announceTeam(i.guild, member, key, { ...res, byName, reason }).catch(console.error);
  }
  return i.editReply(`${em('erfolg')} ${text} ${msg ? `Verkündet: ${msg.url}` : 'Der Post in #team-updates hat nicht geklappt.'}`);
}
