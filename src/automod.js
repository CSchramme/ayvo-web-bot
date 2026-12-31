// AutoMod und Verwarnungen. Discords eigener AutoMod blockt Nachrichten (Regeln legt /server update an),
// der Bot macht aus jedem Block eine Verwarnung. Ab WARN_STEPS gibt es automatisch einen Timeout.
import {
  AutoModerationActionType as Action, AutoModerationRuleEventType, AutoModerationRuleKeywordPresetType as Preset,
  AutoModerationRuleTriggerType as Trigger, MessageFlags, PermissionFlagsBits,
} from 'discord.js';
import { PING_TIMEOUT, STAFF, WARN_DAYS, WARN_STEPS } from './config.js';
import { isTeam } from './teamdata.js';
import { card, em, ephemeral, gesetzUrl, save, state } from './ui.js';
import { granted } from './access.js';
import { reviewWarning } from './triage.js';
import { announceLeave, leaveTeam } from './team.js';
import { MAX_WARN, teamAkte, teamEnde, teamVerwarnung, teamVerwarnungWeg } from './teamakte.js';
import { paragrafUrl, verweis, vorschrift, vorschriften } from './teamgesetz.js';

state.warnings ??= {}; // userId -> [{ reason, by, byName, at }]
state.automodWords ??= []; // eigene gesperrte Wörter (Team-Panel)
state.automodOff ??= []; // Namen der Ayvo-Regeln, die im Team-Panel ausgeschaltet wurden

// Regeln, die der Bot verwaltet. Am Namensanfang "Ayvo:" erkennt er sie wieder; andere AutoMod-Regeln bleiben unberührt.
const RULES = [
  { name: 'Ayvo: Beleidigungen', label: 'Beleidigung oder anstößige Wörter', par: 'm_respekt', triggerType: Trigger.KeywordPreset,
    triggerMetadata: { presets: [Preset.Profanity, Preset.SexualContent, Preset.Slurs] } },
  { name: 'Ayvo: Werbung', label: 'Einladung zu einem anderen Server', par: 'm_spam', triggerType: Trigger.Keyword,
    triggerMetadata: { regexPatterns: ['(?i)(discord\\.gg|discord(app)?\\.com/invite)/[a-z0-9-]+'] } },
  { name: 'Ayvo: Massen-Erwähnungen', label: 'zu viele Erwähnungen', par: 'm_spam', triggerType: Trigger.MentionSpam,
    triggerMetadata: { mentionTotalLimit: 5, mentionRaidProtectionEnabled: true } },
  { name: 'Ayvo: Spam', label: 'Spam', par: 'm_spam', triggerType: Trigger.Spam },
  // Wörter pflegt das Team im Team-Panel. Ohne Wörter gibt es die Regel nicht (Discord verlangt mindestens eins).
  { name: 'Ayvo: Eigene Wörter', label: 'gesperrtes Wort', par: 'm_inhalte', triggerType: Trigger.Keyword, words: true },
];

/** Eine Ayvo-Regel in Discord anlegen, ändern oder (eigene Wörter, Liste leer) löschen. Team-Rollen sind ausgenommen. */
async function syncRule(guild, r, old) {
  if (r.words && !state.automodWords.length) return old?.delete('Ayvo: keine eigenen Wörter mehr');
  const alert = state.channels.modLog;
  const data = {
    name: r.name, eventType: AutoModerationRuleEventType.MessageSend, enabled: !state.automodOff.includes(r.name),
    triggerMetadata: r.words ? { keywordFilter: state.automodWords } : r.triggerMetadata,
    exemptRoles: ['founder', 'coFounder', ...STAFF].map((k) => state.roles[k]).filter(Boolean),
    actions: [
      { type: Action.BlockMessage, metadata: { customMessage: 'Blockiert von AutoMod. Das gibt eine Verwarnung, siehe #regeln.' } },
      ...(alert ? [{ type: Action.SendAlertMessage, metadata: { channel: alert } }] : []),
    ],
    reason: 'Ayvo Server-Setup',
  };
  return old ? old.edit(data) : guild.autoModerationRules.create({ ...data, triggerType: r.triggerType });
}

/** /server update: Regeln anlegen bzw. aktualisieren. */
export async function ensureAutoMod(guild, notes) {
  const existing = await guild.autoModerationRules.fetch();
  for (const r of RULES) {
    try {
      await syncRule(guild, r, existing.find((x) => x.name === r.name));
    } catch (err) { // z.B. Discord-Limit: nur eine Spam- und eine Erwähnungs-Regel pro Server
      notes.push(`AutoMod-Regel „${r.name}“ nicht angelegt (${err.message}). Eine gleichartige Regel von Hand löschen und /server update erneut ausführen.`);
    }
  }
}

// ---------- Anti-Raid: viele Beitritte in kurzer Zeit -> Raid-Modus ----------
// Im Raid-Modus: Einladungen pausiert (optional), neue Konten unter minAgeDays werden gekickt, Meldung an Moderation.
state.antiRaid ??= { enabled: true, joins: 10, seconds: 60, minAgeDays: 7, pauseInvites: true };
state.raid ??= null; // { since, joins, kicked } solange der Raid-Modus läuft
const RAID_MINUTES = 30; // danach endet der Raid-Modus von selbst
const recentJoins = [];
let raidTimer;

async function modLog(guild, text, ping) {
  const roles = ping ? ['modLead', 'manager'].map((k) => state.roles[k]).filter(Boolean) : [];
  await guild.channels.cache.get(state.channels.modLog)?.send(card({
    sections: [`### ${em('warnung')} ${text}${roles.length ? `\n${roles.map((r) => `<@&${r}>`).join(' ')}` : ''}`], mentions: { roles },
  })).catch(console.error);
}

/** Event GuildMemberAdd (braucht den Server Members Intent). */
export async function onJoinRaid(member) {
  const cfg = state.antiRaid;
  if (!cfg.enabled || member.user.bot) return;
  const now = Date.now();
  if (state.raid && now - state.raid.since > RAID_MINUTES * 60_000) await endRaid(member.guild, 'Zeit abgelaufen'); // z.B. nach Neustart
  recentJoins.push(now);
  while (recentJoins[0] < now - cfg.seconds * 1000) recentJoins.shift();
  if (state.raid) {
    state.raid.joins++;
    if (cfg.minAgeDays && now - member.user.createdTimestamp < cfg.minAgeDays * 86_400_000 && member.kickable) {
      await member.send(`Der Ayvo-Server nimmt gerade keine neuen Konten auf (Schutz vor Spam). Bitte versuch es später noch einmal.`).catch(() => {});
      if (await member.kick('Anti-Raid: Konto zu neu').then(() => true, () => false)) state.raid.kicked++;
    }
    return save();
  }
  if (recentJoins.length >= cfg.joins) await startRaid(member.guild, recentJoins.length);
}

async function startRaid(guild, joins) {
  state.raid = { since: Date.now(), joins, kicked: 0 };
  save();
  const paused = state.antiRaid.pauseInvites && await guild.disableInvites(true).then(() => true, () => false);
  await modLog(guild, `Raid-Modus an: ${joins} Beitritte in ${state.antiRaid.seconds} Sekunden.` +
    `${paused ? ' Einladungen sind pausiert.' : ''} Konten jünger als ${state.antiRaid.minAgeDays} Tage werden gekickt.` +
    ` Endet nach ${RAID_MINUTES} Minuten oder im Team-Panel unter AutoMod.`, true);
  clearTimeout(raidTimer);
  raidTimer = setTimeout(() => endRaid(guild, 'Zeit abgelaufen').catch(console.error), RAID_MINUTES * 60_000);
}

export async function endRaid(guild, byName) {
  if (!state.raid) return;
  const { joins, kicked } = state.raid;
  state.raid = null;
  save();
  clearTimeout(raidTimer);
  if (state.antiRaid.pauseInvites) await guild.disableInvites(false).catch(console.error);
  await modLog(guild, `Raid-Modus aus (${byName}). ${joins} Beitritte, ${kicked} neue Konten gekickt. Einladungen sind wieder offen.`);
}

// ---------- Anti-Spam: zu viele Nachrichten in kurzer Zeit oder dieselbe Nachricht mehrmals -> löschen und verwarnen ----------
// Discords eigene Spam-Regel erkennt verdächtige Inhalte, nicht aber jemanden, der den Kanal flutet. Das macht der Bot.
state.antiSpam ??= { enabled: true, messages: 6, seconds: 8, repeats: 3 };
// shortcut: nur im Speicher und pro Person bis zur nächsten Nachricht, reicht für kurze Zeitfenster
const recentMsgs = new Map(); // userId -> [{ at, text, msg }]
export async function onSpam(msg) {
  const cfg = state.antiSpam;
  if (!cfg.enabled || !msg.member || msg.author.bot || msg.system || isTeam(msg.member) || state.tickets[msg.channelId] || msg.channelId === state.channels.counting) return;
  const now = Date.now();
  const list = (recentMsgs.get(msg.author.id) ?? []).filter((m) => now - m.at < Math.max(cfg.seconds, 30) * 1000);
  list.push({ at: now, text: msg.content.trim().toLowerCase(), msg });
  recentMsgs.set(msg.author.id, list);
  const burst = list.filter((m) => now - m.at < cfg.seconds * 1000);
  const same = list.at(-1).text ? list.filter((m) => m.text === list.at(-1).text) : [];
  const flood = burst.length >= cfg.messages;
  if (!flood && same.length < cfg.repeats) return;
  recentMsgs.delete(msg.author.id);
  const hits = flood ? burst : same;
  const reason = flood ? `Anti-Spam: ${hits.length} Nachrichten in ${cfg.seconds} Sekunden` : `Anti-Spam: dieselbe Nachricht ${hits.length}-mal`;
  const evidence = { content: hits.map((m) => m.msg.content).filter(Boolean).join(' | ').slice(0, 1000), channel: msg.channelId };
  const par = await aiCheck(msg.member, reason, evidence, msg.channel, 'm_spam', hits[0].msg.id);
  if (!par) return; // kein Spam: Nachrichten bleiben stehen
  evidence.chat = await chatExcerpt(msg.guild, msg.channelId, msg.author.id, hits.map((m) => m.msg.id)); // vor dem Löschen sichern
  await Promise.all(hits.map((m) => m.msg.delete().catch(() => {})));
  await warn(msg.member, reason, 'AutoMod', null, 0, evidence, par);
}

// ---------- Honeypot #nicht-schreiben: Spam-Bots schreiben in jeden Kanal, Menschen lesen die Warnung ----------
/** Wer dort schreibt, wird gebannt; dabei löscht Discord seine Nachrichten der letzten Stunde auf dem ganzen Server. Das Team ist ausgenommen. */
export async function onHoneypot(msg) {
  if (msg.channelId !== state.channels.honeypot || !msg.member || msg.author.bot || msg.system) return;
  await msg.delete().catch(() => {});
  if (isTeam(msg.member) || msg.member.permissions.has(PermissionFlagsBits.ManageMessages)) return;
  const who = `${msg.member.displayName} (@${msg.author.username}, ${msg.author.id})`;
  const text = msg.content.replace(/\s+/g, ' ').slice(0, 300);
  if (!msg.member.bannable) return modLog(msg.guild, `Honeypot: ${who} hat in #nicht-schreiben geschrieben, der Bot darf die Person aber nicht bannen.`, true);
  await msg.member.ban({ deleteMessageSeconds: 3600, reason: 'Honeypot: in #nicht-schreiben geschrieben (vermutlich Spam-Bot)' });
  await modLog(msg.guild, `Honeypot: ${who} gebannt, Nachrichten der letzten Stunde gelöscht.${text ? `\n> ${text}` : ''}\nWar es ein Mensch? Unter Servereinstellungen > Banns aufheben.`);
}

// ---------- Team-Panel: AutoMod-Regeln, eigene Wörter, Verwarnungen ----------
export const canMod = (m) => m.permissions.has(PermissionFlagsBits.ModerateMembers) || granted(m, 'automod');
const canEditMod = (m) => m.permissions.has(PermissionFlagsBits.ManageGuild);

/** /api/automod: [Status, Antwort]. Ansehen und Verwarnungen entfernen: Moderation. Regeln und Wörter: Server verwalten. */
export async function automodApi(method, action, body, guild, me) {
  if (!canMod(me)) return [403, { error: 'AutoMod sehen Moderation, Leitungen und Management (Recht „Mitglieder moderieren“).' }];
  if (method === 'GET') {
    const existing = await guild.autoModerationRules.fetch().catch(() => null);
    const rules = RULES.map((r) => {
      const x = existing?.find((y) => y.name === r.name);
      return { key: r.name, name: r.name.replace(/^Ayvo: /, ''), label: r.label, exists: !!x, enabled: !!x?.enabled, words: !!r.words };
    });
    const warnings = Object.entries(state.warnings).flatMap(([userId, list]) => list.map((w) => ({
      userId, name: guild.members.cache.get(userId)?.displayName ?? `ID ${userId}`, tag: guild.members.cache.get(userId)?.user.username ?? '',
      avatar: guild.members.cache.get(userId)?.displayAvatarURL?.({ size: 64 }) ?? null, onServer: guild.members.cache.has(userId),
      activeCount: active(userId).length, timeout: guild.members.cache.get(userId)?.communicationDisabledUntilTimestamp > Date.now() ? guild.members.cache.get(userId).communicationDisabledUntilTimestamp : null,
      case: w.case ?? null, reason: w.reason, paragraf: w.paragraf ?? null, paragrafUrl: paragrafUrl(w.paragraf), by: w.byName, at: w.at, active: Date.now() - w.at < WARN_DAYS * 86_400_000,
      evidence: w.evidence ? { ...w.evidence, channelName: guild.channels.cache.get(w.evidence.channel)?.name ?? null } : null,
    }))).sort((a, b) => b.at - a.at).slice(0, 500);
    return [200, { canEdit: canEditMod(me), rules, words: state.automodWords, warnings, warnDays: WARN_DAYS, antiRaid: state.antiRaid, raid: state.raid, antiSpam: state.antiSpam }];
  }
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  if (action === 'unwarn') {
    const list = state.warnings[body.userId];
    const n = list ? list.findIndex((w) => w.at === body.at) : -1;
    if (n < 0) return [404, { error: 'Diese Verwarnung gibt es nicht mehr.' }];
    list.splice(n, 1);
    if (!list.length) delete state.warnings[body.userId];
    save();
    return [200, { ok: true }];
  }
  if (action === 'raidend') { // beenden darf die Moderation
    if (!state.raid) return [400, { error: 'Der Raid-Modus ist gerade nicht an.' }];
    await endRaid(guild, me.displayName);
    return [200, { ok: true }];
  }
  if (!canEditMod(me)) return [403, { error: 'Regeln und Wörter ändern Founder, Discord Manager und Management (Recht „Server verwalten“).' }];
  if (action === 'spam') {
    const int = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
    state.antiSpam = { enabled: body.enabled === true, messages: int(body.messages, 3, 30), seconds: int(body.seconds, 3, 60), repeats: int(body.repeats, 2, 10) };
    save();
    return [200, { ok: true }];
  }
  if (action === 'raid') {
    const int = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
    state.antiRaid = { enabled: body.enabled === true, joins: int(body.joins, 3, 100), seconds: int(body.seconds, 10, 600),
      minAgeDays: int(body.minAgeDays, 0, 90), pauseInvites: body.pauseInvites === true };
    save();
    return [200, { ok: true }];
  }
  let rule;
  if (action === 'rule') {
    rule = RULES.find((x) => x.name === body.key);
    if (!rule) return [404, { error: 'Diese Regel gibt es nicht.' }];
    state.automodOff = state.automodOff.filter((n) => n !== rule.name).concat(body.enabled ? [] : [rule.name]);
  } else if (action === 'words') {
    const words = [...new Set(String(body.words ?? '').split(/[\n,]/).map((w) => w.trim().toLowerCase()).filter(Boolean))];
    if (words.length > 1000) return [400, { error: 'Höchstens 1000 Wörter.' }];
    const long = words.find((w) => w.length > 60);
    if (long) return [400, { error: `„${long.slice(0, 20)}…“ ist zu lang (höchstens 60 Zeichen pro Wort).` }];
    state.automodWords = words;
    rule = RULES.find((x) => x.words);
  } else return [404, { error: 'Nicht gefunden' }];
  save();
  try {
    const existing = await guild.autoModerationRules.fetch();
    await syncRule(guild, rule, existing.find((x) => x.name === rule.name));
  } catch (err) { return [400, { error: `Gespeichert, aber Discord hat die Regel abgelehnt: ${err.message}` }]; }
  return [200, { ok: true }];
}

// ---------- Verwarnungen ----------
const active = (userId) => (state.warnings[userId] ?? []).filter((w) => Date.now() - w.at < WARN_DAYS * 86_400_000);
export const minutes = (m) => (m >= 1440 ? `${m / 1440} ${m === 1440 ? 'Tag' : 'Tage'}` : m >= 60 ? `${m / 60} ${m === 60 ? 'Stunde' : 'Stunden'}` : `${m} Minuten`);

/** Verwarnung speichern, per DM mitteilen, protokollieren, ggf. Timeout. Rückgabe: { count, timeout } (timeout in Minuten oder 0). */
// Akte: jede Verwarnung bekommt eine Nummer und, wenn vorhanden, den Beweis (Nachricht, Kanal, Treffer)
state.caseSeq ??= 0;
export async function warn(member, reason, byName, byId = null, minTimeout = 0, evidence = null, par = null) { // par: Kürzel aus dem Gesetzbuch
  if (evidence?.channel && !evidence.chat) evidence.chat = await chatExcerpt(member.guild, evidence.channel, member.id, evidence.msgId ? [evidence.msgId] : []);
  const list = (state.warnings[member.id] ??= []);
  const kase = ++state.caseSeq, paragraf = vorschrift(par);
  list.push({ case: kase, reason, by: byId, byName, at: Date.now(), ...(paragraf ? { paragraf } : {}), ...(evidence ? { evidence } : {}) });
  save();
  const count = active(member.id).length;
  const timeout = Math.max(WARN_STEPS.filter(([n]) => count >= n).at(-1)?.[1] ?? 0, minTimeout);
  if (timeout && member.moderatable) await member.timeout(timeout * 60_000, `${count}. Verwarnung: ${reason}`).catch(console.error);
  const after = timeout ? `Du bist für **${minutes(timeout)}** stummgeschaltet.` : `Ab ${WARN_STEPS[0][0]} Verwarnungen gibt es einen Timeout.`;
  await member.send(card({
    sections: [`### ${em('warnung')} Verwarnung auf dem Ayvo-Server\n${paragraf ? `${em('paragraf')} **Verstoß gegen:** ${verweis(paragraf)}\n` : ''}**Grund:** ${reason}\n\nDas ist deine ${count}. Verwarnung in den letzten ${WARN_DAYS} Tagen. ${after}`],
    footer: `Bitte halte dich an die Regeln${gesetzUrl('/gesetzbuch') ? ` (${gesetzUrl('/strafen')})` : ''}. Fragen? Öffne ein Ticket im Support.`,
  })).catch(() => {}); // DMs geschlossen
  const log = member.guild.channels.cache.get(state.channels.modLog);
  await log?.send(card({
    sections: [`### ${em('warnung')} Akte #${kase} · Verwarnung ${count}\n<@${member.id}> (@${member.user.username}) · ${reason}\n${paragraf ? `${em('paragraf')} **Verstoß gegen:** ${verweis(paragraf)}\n` : ''}von ${byName}` +
      (evidence?.ai ? `\n**KI-Prüfung:** ${evidence.ai}` : '') +
      (evidence?.content ? `\n>>> ${evidence.content.slice(0, 500)}\n` : '') +
      (timeout ? `\n**Timeout ${minutes(timeout)}**${member.moderatable ? '' : ' nicht möglich (Rolle zu hoch)'}` : '')],
  })).catch(console.error);
  return { count, timeout };
}

/** Vor automatischen Verwarnungen schaut die KI drüber. Rückgabe: Kürzel des passenden Paragraphen = verwarnen, null = nicht.
 *  Ohne Ayvo AI oder bei Fehlern wie bisher: verwarnen, mit dem Paragraphen der Regel (par).
 *  Sagt die KI nein, gibt es keine Verwarnung, aber eine Meldung in #team-moderation, damit das Team selbst entscheiden kann. */
async function aiCheck(member, rule, evidence, channel, par, beforeId) {
  const context = channel ? await recentContext(channel, beforeId, member.id) : '';
  const r = await reviewWarning({ rule, content: evidence.content, context, vorschlag: vorschrift(par) }).catch((err) => { console.error('KI-Prüfung:', err.message); return null; });
  if (!r) return par;
  if (r.reason) evidence.ai = r.reason;
  if (r.warn) return r.par ?? par;
  await modLog(member.guild, `KI-Prüfung: keine Verwarnung für ${member.displayName} (@${member.user.username})\n${rule}${r.reason ? `. ${r.reason}` : ''}` +
    `${evidence.content ? `\n>>> ${evidence.content.slice(0, 500)}` : ''}\nFalls doch: /verwarnung geben, passend wäre ${verweis(vorschrift(r.par ?? par))}`);
  return null;
}
// Die letzten Nachrichten im Kanal als Zusammenhang, ohne Namen (nur Team, Verfasser, Mitglied)
async function recentContext(channel, beforeId, authorId) {
  const msgs = await channel.messages?.fetch({ limit: 6, ...(beforeId ? { before: beforeId } : {}) }).catch(() => null);
  if (!msgs) return '';
  return [...msgs.values()].reverse().filter((m) => m.content).map((m) =>
    `${m.author.bot ? 'Bot' : m.author.id === authorId ? 'Verfasser' : m.member && isTeam(m.member) ? 'Team' : 'Mitglied'}: ${m.content.replace(/\s+/g, ' ').slice(0, 200)}`).join('\n');
}

/** Chat-Auszug für die Akte: die letzten Nachrichten im Kanal, gespeichert beim Verwarnen (später gelöschte Nachrichten bleiben so sichtbar).
 *  hits: IDs der Nachrichten, um die es geht. extra: Nachricht, die Discord blockiert hat (steht nie im Kanal). */
async function chatExcerpt(...args) {
  try { return await buildExcerpt(...args); } catch (err) { console.error('Chat-Auszug:', err.message); return []; } // nie die Verwarnung blockieren
}
async function buildExcerpt(guild, channelId, authorId, hits = [], extra = null) {
  const channel = channelId && guild.channels.cache.get(channelId);
  const msgs = await channel?.messages?.fetch({ limit: 12 }).catch(() => null);
  const list = [...(msgs?.values() ?? [])].reverse().map((m) => ({
    name: m.member?.displayName ?? m.author.globalName ?? m.author.username, avatar: m.author.displayAvatarURL({ size: 64 }), bot: m.author.bot,
    own: m.author.id === authorId, text: (m.cleanContent ?? m.content ?? '').slice(0, 1000), files: m.attachments?.size ?? 0, at: m.createdTimestamp, hit: hits.includes(m.id),
  }));
  if (extra) list.push({ ...extra, own: true, hit: true, blocked: true });
  return list.slice(-12);
}

/** Event AutoModerationActionExecution: jeder Block durch eine Ayvo-Regel ist eine Verwarnung. */
export async function onAutoMod(execution) {
  if (execution.action.type !== Action.BlockMessage) return; // pro Treffer feuert jede Aktion einzeln
  const rule = execution.autoModerationRule ?? await execution.guild.autoModerationRules.fetch(execution.ruleId).catch(() => null);
  const def = RULES.find((r) => r.name === rule?.name);
  if (!def) return;
  const member = execution.member ?? await execution.guild.members.fetch(execution.userId).catch(() => null);
  const evidence = { content: (execution.content ?? '').slice(0, 1000), match: execution.matchedKeyword ?? execution.matchedContent ?? null, channel: execution.channelId ?? null };
  if (!member || member.user.bot) return;
  // Discord hat die Nachricht schon blockiert; die KI entscheidet nur, ob es dafür auch eine Verwarnung gibt
  const channel = execution.channelId ? execution.guild.channels.cache.get(execution.channelId) : null;
  const par = await aiCheck(member, `AutoMod: ${def.label}`, evidence, channel, def.par);
  if (!par) return;
  evidence.chat = await chatExcerpt(execution.guild, execution.channelId, member.id, [],
    { name: member.displayName, avatar: member.displayAvatarURL({ size: 64 }), bot: false, text: evidence.content, files: 0, at: Date.now() });
  await warn(member, `AutoMod: ${def.label}`, 'AutoMod', null, 0, evidence, par);
}

// ---------- Teammitglieder ohne Grund markieren: 1. Mal Verwarnung, ab dem 2. Mal (in WARN_DAYS) zusätzlich Timeout ----------
state.teamPings ??= {}; // userId -> [Zeitpunkte]
export async function onTeamPing(msg) {
  if (!msg.member || msg.author.bot || msg.system || isTeam(msg.member) || state.tickets[msg.channelId]) return; // im Ticket ist Markieren erlaubt
  const replied = msg.mentions.repliedUser?.id; // Antwort auf eine Nachricht aus dem Team pingt automatisch: zählt nicht
  const pinged = [...(msg.mentions.members?.values() ?? [])].filter((m) => m.id !== replied && m.id !== msg.author.id && !m.user.bot && isTeam(m));
  if (!pinged.length) return;
  const evidence = { content: msg.content.slice(0, 1000), channel: msg.channelId, url: msg.url, msgId: msg.id };
  const par = await aiCheck(msg.member, 'Teammitglied ohne Grund markiert', evidence, msg.channel, 'm_ping', msg.id);
  if (!par) return; // Anliegen war berechtigt
  const since = Date.now() - WARN_DAYS * 86_400_000;
  const list = (state.teamPings[msg.author.id] = [...(state.teamPings[msg.author.id] ?? []).filter((at) => at > since), Date.now()]);
  save();
  const again = list.length >= 2;
  const { timeout } = await warn(msg.member, 'Teammitglied ohne Grund markiert', 'Bot', null, again ? PING_TIMEOUT : 0, evidence, par);
  await msg.reply({
    content: `${em('warnung')} Bitte markiere das Team nicht ohne Grund. Für Fragen öffne ein Ticket im Support. ` +
      (timeout ? `Das war nicht das erste Mal: **${minutes(timeout)}** Timeout.` : 'Das ist eine Verwarnung, beim nächsten Mal gibt es einen Timeout.') + ` Verstoß gegen ${verweis(vorschrift(par))}.`,
    flags: MessageFlags.SuppressEmbeds,
    allowedMentions: { repliedUser: true, parse: [] },
  }).catch(() => {});
}

// ---------- /verwarnung geben | liste | entfernen (Moderation: "Mitglieder moderieren") ----------
const day = (ms) => `<t:${Math.floor(ms / 1000)}:d>`;
export const istLeitung = (m) => m.id === m.guild.ownerId || m.permissions.has(PermissionFlagsBits.Administrator) || ['founder', 'coFounder', 'manager', 'management'].some((k) => m.roles.cache.has(state.roles[k]));
/** Paragraphen zur Auswahl. Bei Mitgliedern ohne Team-Rolle nur die Regeln für alle. */
export async function warnAutocomplete(i) {
  const id = i.options.get('person')?.value;
  const member = id && (i.guild.members.cache.get(id) ?? await i.guild.members.fetch(id).catch(() => null));
  await i.respond(vorschriften(i.options.getFocused(), !!member && isTeam(member)));
}
/** Team-Verwarnung nach dem Gesetzbuch: nur die Leitung. Die dritte nimmt sofort alle Team-Rollen. Rückgabe: Satz für die Leitung. */
export async function teamStrafe(m, member, par, grund) {
  const text = vorschrift(par);
  const n = teamVerwarnung(member.id, `${text}: ${grund}`, m.id, m.displayName);
  const folge = n >= MAX_WARN ? 'Das ist die dritte Verwarnung. Damit endet deine Zeit im Team endgültig, eine Wiederaufnahme ist ausgeschlossen.'
    : n === 2 ? 'Das ist die letzte deutliche Warnung. Die dritte Verwarnung führt zum endgültigen Ausschluss aus dem Team.' : 'Das ist eine offizielle Ermahnung. Die dritte Verwarnung führt zum endgültigen Ausschluss aus dem Team.';
  await member.send(card({
    sections: [`### ${em('warnung')} ${n}. Team-Verwarnung\n${em('paragraf')} **Verstoß gegen:** ${verweis(text)}\n**Grund:** ${grund}\n\n${folge}`],
    footer: 'Du siehst das anders? Melde dich bei der Leitung oder nutze die Teambeschwerde im Support.',
  })).catch(() => {});
  let ende = '';
  if (n >= MAX_WARN) {
    const res = await leaveTeam(m, member).catch((e) => e.message);
    if (typeof res === 'string') ende = `Die Team-Rollen konnte der Bot nicht entfernen: ${res}`;
    else {
      ende = 'Alle Team-Rollen sind entfernt.';
      teamEnde(member.id, 'Dritte Team-Verwarnung');
      await announceLeave(m.guild, member, res.names, m.displayName).catch(console.error); // ohne Grund: #team-updates liest jeder
    }
  }
  await m.guild.channels.cache.get(state.channels.managementChat)?.send(card({ sections: [
    `### ${em('warnung')} ${n}. Team-Verwarnung für ${member.displayName}\n<@${member.id}> (@${member.user.username})\n${em('paragraf')} **Verstoß gegen:** ${verweis(text)}\n**Grund:** ${grund}\nvon ${m.displayName}${ende ? `\n\n${ende}` : ''}`] })).catch(console.error);
  return `${member.displayName} hat jetzt ${n} von ${MAX_WARN} Team-Verwarnungen. ${ende}`.trim();
}
/** Neueste Zeilen, die zusammen in max Zeichen passen. Schneidet nie mitten in einem Link ab. */
const kuerze = (lines, max) => { const out = []; let n = 0; for (const l of [...lines].reverse()) { if ((n += l.length + 1) > max) break; out.unshift(l); } return out.join('\n'); };
export async function warnCommand(i) {
  const sub = i.options.getSubcommand();
  const user = i.options.getUser('person');
  if (sub === 'liste') {
    const all = state.warnings[user.id] ?? [];
    const now = active(user.id).length;
    const lines = all.map((w, n) => `**${n + 1}.** ${day(w.at)} · ${w.paragraf ? `${verweis(w.paragraf)}: ` : ''}${w.reason} · von ${w.byName}${Date.now() - w.at >= WARN_DAYS * 86_400_000 ? ' · abgelaufen' : ''}`);
    return i.reply({ ...card({ sections: [`### ${em('info')} Verwarnungen von <@${user.id}>\n${now} aktiv (letzte ${WARN_DAYS} Tage), ${all.length} insgesamt` +
      (lines.length ? `\n\n${kuerze(lines, 2400)}` : ''), ...(istLeitung(i.member) && teamAkte(user.id).warn.length ? [`### Team-Verwarnungen\n${kuerze(teamAkte(user.id).warn.map((w, n) => `**${n + 1}.** ${day(w.at)} · ${String(w.grund).replace(/^§ \d+ [^:]+(?=:)/, verweis)} · von ${w.vonName}`), 1200)}`] : [])] }), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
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
  const team = sub.startsWith('team');
  if (team && !istLeitung(i.member)) return i.reply(ephemeral(`${em('schloss')} Team-Verwarnungen gibt und entfernt nur die Leitung.`));
  if (sub === 'team-entfernen') {
    const n = i.options.getInteger('nummer');
    if (user.id === i.user.id) return i.reply(ephemeral(`${em('fehler')} In eigener Sache geht das nicht.`));
    return i.reply(ephemeral(teamVerwarnungWeg(user.id, n) ? `${em('erfolg')} Team-Verwarnung ${n} von ${user.username} entfernt. Entzogene Rollen kommen dadurch nicht zurück.` : `${em('fehler')} Diese Team-Verwarnung gibt es nicht. Siehe /verwarnung liste.`));
  }
  // geben, team
  const member = i.options.getMember('person');
  if (!member) return i.reply(ephemeral('Diese Person ist nicht auf dem Server.'));
  const owner = i.member.id === i.guild.ownerId || i.member.permissions.has(PermissionFlagsBits.Administrator);
  if (member.user.bot || member.id === i.user.id) return i.reply(ephemeral(`${em('fehler')} Das geht nicht.`));
  if (!owner && member.roles.highest.position >= i.member.roles.highest.position) {
    return i.reply(ephemeral(`${em('fehler')} ${member.displayName} steht in der Hierarchie nicht unter dir.`));
  }
  if (team && !isTeam(member)) return i.reply(ephemeral(`${em('fehler')} ${member.displayName} ist nicht im Team. Nimm dafür /verwarnung geben.`));
  const par = i.options.getString('paragraf');
  if (!vorschrift(par, isTeam(member))) return i.reply(ephemeral(`${em('fehler')} Bitte wähl den Paragraphen aus der Liste aus.${isTeam(member) ? '' : ' Für Mitglieder ohne Team-Rolle gelten nur die Regeln für alle.'}`));
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  if (team) return i.editReply(`${em('erfolg')} ${await teamStrafe(i.member, member, par, i.options.getString('grund'))}`);
  const proof = i.options.getString('beweis')?.trim();
  const { count, timeout } = await warn(member, i.options.getString('grund'), i.member.displayName, i.user.id, 0, { ...(proof ? { content: proof } : {}), channel: i.channelId }, par);
  return i.editReply(`${em('erfolg')} ${member.displayName} verwarnt (${count}. aktive Verwarnung, ${vorschrift(par)})${timeout ? `, Timeout ${minutes(timeout)}` : ''}.`);
}
