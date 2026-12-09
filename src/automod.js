// AutoMod und Verwarnungen. Discords eigener AutoMod blockt Nachrichten (Regeln legt /server update an),
// der Bot macht aus jedem Block eine Verwarnung. Ab WARN_STEPS gibt es automatisch einen Timeout.
import {
  AutoModerationActionType as Action, AutoModerationRuleEventType, AutoModerationRuleKeywordPresetType as Preset,
  AutoModerationRuleTriggerType as Trigger, MessageFlags, PermissionFlagsBits,
} from 'discord.js';
import { PING_TIMEOUT, STAFF, WARN_DAYS, WARN_STEPS } from './config.js';
import { isTeam } from './teamdata.js';
import { card, em, ephemeral, save, state } from './ui.js';

state.warnings ??= {}; // userId -> [{ reason, by, byName, at }]

// Regeln, die der Bot verwaltet. Am Namensanfang "Ayvo:" erkennt er sie wieder; andere AutoMod-Regeln bleiben unberührt.
const RULES = [
  { name: 'Ayvo: Beleidigungen', label: 'Beleidigung oder anstößige Wörter', triggerType: Trigger.KeywordPreset,
    triggerMetadata: { presets: [Preset.Profanity, Preset.SexualContent, Preset.Slurs] } },
  { name: 'Ayvo: Werbung', label: 'Einladung zu einem anderen Server', triggerType: Trigger.Keyword,
    triggerMetadata: { regexPatterns: ['(?i)(discord\\.gg|discord(app)?\\.com/invite)/[a-z0-9-]+'] } },
  { name: 'Ayvo: Massen-Erwähnungen', label: 'zu viele Erwähnungen', triggerType: Trigger.MentionSpam,
    triggerMetadata: { mentionTotalLimit: 5, mentionRaidProtectionEnabled: true } },
  { name: 'Ayvo: Spam', label: 'Spam', triggerType: Trigger.Spam },
];

/** /server update: Regeln anlegen bzw. aktualisieren. Team-Rollen sind ausgenommen. */
export async function ensureAutoMod(guild, notes) {
  const existing = await guild.autoModerationRules.fetch();
  const alert = state.channels.modLog;
  for (const r of RULES) {
    const data = {
      name: r.name, eventType: AutoModerationRuleEventType.MessageSend, triggerMetadata: r.triggerMetadata, enabled: true,
      exemptRoles: ['founder', ...STAFF].map((k) => state.roles[k]).filter(Boolean),
      actions: [
        { type: Action.BlockMessage, metadata: { customMessage: 'Blockiert von AutoMod. Das gibt eine Verwarnung, siehe #regeln.' } },
        ...(alert ? [{ type: Action.SendAlertMessage, metadata: { channel: alert } }] : []),
      ],
      reason: 'Ayvo Server-Setup',
    };
    const old = existing.find((x) => x.name === r.name);
    try {
      await (old ? old.edit(data) : guild.autoModerationRules.create({ ...data, triggerType: r.triggerType }));
    } catch (err) { // z.B. Discord-Limit: nur eine Spam- und eine Erwähnungs-Regel pro Server
      notes.push(`AutoMod-Regel „${r.name}“ nicht angelegt (${err.message}). Eine gleichartige Regel von Hand löschen und /server update erneut ausführen.`);
    }
  }
}

// ---------- Verwarnungen ----------
const active = (userId) => (state.warnings[userId] ?? []).filter((w) => Date.now() - w.at < WARN_DAYS * 86_400_000);
export const minutes = (m) => (m >= 1440 ? `${m / 1440} ${m === 1440 ? 'Tag' : 'Tage'}` : m >= 60 ? `${m / 60} ${m === 60 ? 'Stunde' : 'Stunden'}` : `${m} Minuten`);

/** Verwarnung speichern, per DM mitteilen, protokollieren, ggf. Timeout. Rückgabe: { count, timeout } (timeout in Minuten oder 0). */
export async function warn(member, reason, byName, byId = null, minTimeout = 0) {
  const list = (state.warnings[member.id] ??= []);
  list.push({ reason, by: byId, byName, at: Date.now() });
  save();
  const count = active(member.id).length;
  const timeout = Math.max(WARN_STEPS.filter(([n]) => count >= n).at(-1)?.[1] ?? 0, minTimeout);
  if (timeout && member.moderatable) await member.timeout(timeout * 60_000, `${count}. Verwarnung: ${reason}`).catch(console.error);
  const after = timeout ? `Du bist für **${minutes(timeout)}** stummgeschaltet.` : `Ab ${WARN_STEPS[0][0]} Verwarnungen gibt es einen Timeout.`;
  await member.send(card({
    sections: [`### ${em('warnung')} Verwarnung auf dem Ayvo-Server\n**Grund:** ${reason}\n\nDas ist deine ${count}. Verwarnung in den letzten ${WARN_DAYS} Tagen. ${after}`],
    footer: 'Bitte halte dich an die Regeln. Fragen? Öffne ein Ticket im Support.',
  })).catch(() => {}); // DMs geschlossen
  const log = member.guild.channels.cache.get(state.channels.modLog);
  await log?.send(card({
    sections: [`### ${em('warnung')} Verwarnung ${count}\n<@${member.id}> (@${member.user.username}) · ${reason}\nvon ${byName}` +
      (timeout ? `\n**Timeout ${minutes(timeout)}**${member.moderatable ? '' : ' nicht möglich (Rolle zu hoch)'}` : '')],
  })).catch(console.error);
  return { count, timeout };
}

/** Event AutoModerationActionExecution: jeder Block durch eine Ayvo-Regel ist eine Verwarnung. */
export async function onAutoMod(execution) {
  if (execution.action.type !== Action.BlockMessage) return; // pro Treffer feuert jede Aktion einzeln
  const rule = execution.autoModerationRule ?? await execution.guild.autoModerationRules.fetch(execution.ruleId).catch(() => null);
  const def = RULES.find((r) => r.name === rule?.name);
  if (!def) return;
  const member = execution.member ?? await execution.guild.members.fetch(execution.userId).catch(() => null);
  if (member && !member.user.bot) await warn(member, `AutoMod: ${def.label}`, 'AutoMod');
}

// ---------- Teammitglieder ohne Grund markieren: 1. Mal Verwarnung, ab dem 2. Mal (in WARN_DAYS) zusätzlich Timeout ----------
state.teamPings ??= {}; // userId -> [Zeitpunkte]
export async function onTeamPing(msg) {
  if (!msg.member || msg.author.bot || msg.system || isTeam(msg.member) || state.tickets[msg.channelId]) return; // im Ticket ist Markieren erlaubt
  const replied = msg.mentions.repliedUser?.id; // Antwort auf eine Nachricht aus dem Team pingt automatisch: zählt nicht
  const pinged = [...(msg.mentions.members?.values() ?? [])].filter((m) => m.id !== replied && m.id !== msg.author.id && !m.user.bot && isTeam(m));
  if (!pinged.length) return;
  const since = Date.now() - WARN_DAYS * 86_400_000;
  const list = (state.teamPings[msg.author.id] = [...(state.teamPings[msg.author.id] ?? []).filter((at) => at > since), Date.now()]);
  save();
  const again = list.length >= 2;
  const { timeout } = await warn(msg.member, 'Teammitglied ohne Grund markiert', 'Bot', null, again ? PING_TIMEOUT : 0);
  await msg.reply({
    content: `${em('warnung')} Bitte markiere das Team nicht ohne Grund. Für Fragen öffne ein Ticket im Support. ` +
      (timeout ? `Das war nicht das erste Mal: **${minutes(timeout)}** Timeout.` : 'Das ist eine Verwarnung, beim nächsten Mal gibt es einen Timeout.'),
    allowedMentions: { repliedUser: true, parse: [] },
  }).catch(() => {});
}

// ---------- /verwarnung geben | liste | entfernen (Moderation: "Mitglieder moderieren") ----------
const day = (ms) => `<t:${Math.floor(ms / 1000)}:d>`;
export async function warnCommand(i) {
  const sub = i.options.getSubcommand();
  const user = i.options.getUser('user');
  if (sub === 'liste') {
    const all = state.warnings[user.id] ?? [];
    const now = active(user.id).length;
    const lines = all.map((w, n) => `**${n + 1}.** ${day(w.at)} · ${w.reason} · von ${w.byName}${Date.now() - w.at >= WARN_DAYS * 86_400_000 ? ' · abgelaufen' : ''}`);
    return i.reply({ ...card({ sections: [`### ${em('info')} Verwarnungen von <@${user.id}>\n${now} aktiv (letzte ${WARN_DAYS} Tage), ${all.length} insgesamt` +
      (lines.length ? `\n\n${lines.slice(-20).join('\n')}` : '')] }), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  }
  if (sub === 'entfernen') {
    const list = state.warnings[user.id] ?? [];
    const n = i.options.getInteger('nummer');
    if (!list.length) return i.reply(ephemeral(`${em('info')} ${user.username} hat keine Verwarnungen.`));
    if (n && (n < 1 || n > list.length)) return i.reply(ephemeral(`${em('fehler')} Nummer ${n} gibt es nicht. Siehe /verwarnung liste.`));
    if (n) list.splice(n - 1, 1); else delete state.warnings[user.id];
    save();
    return i.reply(ephemeral(`${em('erfolg')} ${n ? `Verwarnung ${n}` : 'Alle Verwarnungen'} von ${user.username} entfernt.`));
  }
  // geben
  const member = i.options.getMember('user');
  if (!member) return i.reply(ephemeral('Diese Person ist nicht auf dem Server.'));
  const owner = i.member.id === i.guild.ownerId || i.member.permissions.has(PermissionFlagsBits.Administrator);
  if (member.user.bot || member.id === i.user.id) return i.reply(ephemeral(`${em('fehler')} Das geht nicht.`));
  if (!owner && member.roles.highest.position >= i.member.roles.highest.position) {
    return i.reply(ephemeral(`${em('fehler')} ${member.displayName} steht in der Hierarchie nicht unter dir.`));
  }
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const { count, timeout } = await warn(member, i.options.getString('grund'), i.member.displayName, i.user.id);
  return i.editReply(`${em('erfolg')} ${member.displayName} verwarnt (${count}. aktive Verwarnung)${timeout ? `, Timeout ${minutes(timeout)}` : ''}.`);
}
