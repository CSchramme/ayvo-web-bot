// Beta-Bewerbung: Panel in #beta-bewerbung mit Button und kurzem Formular. Die Anfrage landet in #team-beta-anfragen,
// Lead Developer oder die Leitung (Rollen verwalten) nehmen an (Rolle Beta-Tester) oder lehnen ab. Die Person bekommt eine DM.
import { ActionRowBuilder, ButtonStyle, ModalBuilder, PermissionFlagsBits, TextInputStyle, escapeMarkdown } from 'discord.js';
import { APPLY_COOLDOWN_DAYS } from './config.js';
import { button, card, em, ephemeral, save, state } from './ui.js';

state.betaApps ??= {}; // userId -> { at, status: 'offen'|'angenommen'|'abgelehnt', decidedAt, by }

export const canDecideBeta = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles) || m.roles.cache.has(state.roles.devLead);

export const betaPanel = () => card({
  sections: [
    `## ${em('beta')} Beta-Tester werden\nTeste neue Ayvo-Versionen, bevor sie für alle erscheinen, und hilf mit deinem Feedback, sie besser zu machen.`,
    '**Was du mitbringst**\n- Home Assistant läuft bei dir\n- Lust, Neues auszuprobieren und Fehler zu melden\n' +
    '- Feedback in #beta-feedback, immer mit Angabe der Version\n\n' +
    `Bewirb dich mit dem Button. Das Team meldet sich per Direktnachricht. Nach einer Absage kannst du dich nach ${APPLY_COOLDOWN_DAYS} Tagen erneut bewerben.`,
  ],
  rows: [new ActionRowBuilder().addComponents(button('beta:apply', 'Bewerben', 'beta', ButtonStyle.Primary))],
});

/** Grund, warum jemand sich gerade nicht bewerben kann, oder null. */
function blocked(member) {
  if (member.roles.cache.has(state.roles.beta)) return 'Du bist schon Beta-Tester.';
  const b = state.betaApps[member.id];
  if (b?.status === 'offen') return 'Deine Bewerbung liegt schon beim Team. Du bekommst eine Direktnachricht, sobald entschieden ist.';
  const next = b?.status === 'abgelehnt' ? b.decidedAt + APPLY_COOLDOWN_DAYS * 86_400_000 : 0;
  if (next > Date.now()) return `Du kannst dich ab <t:${Math.floor(next / 1000)}:D> wieder bewerben.`;
  return null;
}

export async function betaButton(i, action, userId) {
  if (action === 'apply') {
    const why = blocked(i.member);
    if (why) return i.reply(ephemeral(`${em('info')} ${why}`));
    return i.showModal(new ModalBuilder().setCustomId('beta:submit').setTitle('Beta-Tester werden').addLabelComponents(
      (l) => l.setLabel('Dein Setup').setDescription('Seit wann Home Assistant, welche Geräte (Handy, Tablet, Wanddisplay), Android oder iOS')
        .setTextInputComponent((x) => x.setCustomId('setup').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(500)),
      (l) => l.setLabel('Warum möchtest du testen?')
        .setTextInputComponent((x) => x.setCustomId('why').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(500)),
      (l) => l.setLabel('Wie oft kannst du testen?').setDescription('z.B. jeden Tag kurz, am Wochenende')
        .setTextInputComponent((x) => x.setCustomId('time').setStyle(TextInputStyle.Short).setMaxLength(100)),
    ));
  }
  // Annehmen oder Ablehnen in #team-beta-anfragen
  if (!canDecideBeta(i.member)) return i.reply(ephemeral(`${em('schloss')} Über Beta-Bewerbungen entscheiden Lead Developer und die Leitung.`));
  const b = state.betaApps[userId];
  if (!b || b.status !== 'offen') return i.reply(ephemeral(`${em('info')} Darüber ist schon entschieden.`));
  const accept = action === 'accept';
  const member = await i.guild.members.fetch(userId).catch(() => null);
  if (accept && !member) return i.reply(ephemeral(`${em('info')} Die Person ist nicht mehr auf dem Server.`));
  if (accept) await member.roles.add(state.roles.beta, `Beta-Bewerbung angenommen von ${i.user.username}`);
  Object.assign(b, { status: accept ? 'angenommen' : 'abgelehnt', decidedAt: Date.now(), by: i.user.id });
  save();
  const dm = accept
    ? `${em('erfolg')} Willkommen im Beta-Team von Ayvo! Du siehst jetzt #beta-infos und #beta-feedback. Gib bei Feedback bitte immer die Version an.`
    : `${em('info')} Danke für deine Beta-Bewerbung bei Ayvo. Diesmal hat es leider nicht gepasst. Du kannst dich in ${APPLY_COOLDOWN_DAYS} Tagen erneut bewerben.`;
  const sent = await member?.send(dm).then(() => true).catch(() => false);
  await i.update(view(userId, i.message.components[0].toJSON().components[0].content));
  return i.followUp(ephemeral(`${em('erfolg')} ${accept ? 'Angenommen, Rolle Beta-Tester vergeben.' : 'Abgelehnt.'}${sent ? '' : ' Die Direktnachricht kam nicht an (DMs geschlossen).'}`));
}

/** Karte in #team-beta-anfragen: oben die Angaben, unten Buttons (offen) oder die Entscheidung. */
function view(userId, head) {
  const b = state.betaApps[userId];
  if (b.status === 'offen') {
    return card({ sections: [head], rows: [new ActionRowBuilder().addComponents(
      button(`beta:accept:${userId}`, 'Annehmen', 'erfolg', ButtonStyle.Success),
      button(`beta:decline:${userId}`, 'Ablehnen', 'fehler', ButtonStyle.Danger))] });
  }
  return card({ sections: [head, `${em(b.status === 'angenommen' ? 'erfolg' : 'fehler')} **${b.status === 'angenommen' ? 'Angenommen' : 'Abgelehnt'}** von <@${b.by}> <t:${Math.floor(b.decidedAt / 1000)}:R>`] });
}

export async function submitBeta(i) {
  const why = blocked(i.member);
  if (why) return i.reply(ephemeral(`${em('info')} ${why}`));
  const channel = i.guild.channels.cache.get(state.channels.betaRequests);
  if (!channel) return i.reply(ephemeral(`${em('info')} Beta-Bewerbungen sind gerade nicht möglich. Bitte versuche es später.`));
  const f = (k) => escapeMarkdown(i.fields.getTextInputValue(k).trim());
  state.betaApps[i.user.id] = { at: Date.now(), status: 'offen' };
  save();
  const head = `### ${em('beta')} Beta-Bewerbung von <@${i.user.id}>\n` +
    `Auf dem Server seit <t:${Math.floor(i.member.joinedTimestamp / 1000)}:D>\n\n` +
    `**Setup**\n${f('setup')}\n\n**Warum testen**\n${f('why')}\n\n**Zeit**\n${f('time')}`;
  await channel.send(view(i.user.id, head));
  return i.reply(ephemeral(`${em('erfolg')} Danke! Deine Bewerbung ist beim Team. Du bekommst eine Direktnachricht, sobald entschieden ist.`));
}
