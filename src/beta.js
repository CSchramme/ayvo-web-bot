// Beta-Bewerbung: Panel in #beta-bewerbung mit Button und kurzem Formular. Die Anfrage landet in #team-beta-anfragen,
// alle Leitungen (und wer Rollen verwalten darf) nehmen an (Rolle Beta-Tester), setzen auf die Warteliste oder lehnen ab,
// in Discord oder im Team-Panel unter „Beta“. Sie teilen Bewerbungen einem Teammitglied zu, einzeln oder beim Auslosen: Diese Person entscheidet dann
// über ihre Bewerbungen mit und schreibt mit den Leuten in einem privaten Thread (Beta-Gespräch, tickets.js). Begrenzte Plätze: Sind alle belegt, kommt man auf die Warteliste. Die Person bekommt jedes Mal eine DM.
import { randomInt } from 'node:crypto';
import { ActionRowBuilder, ButtonStyle, MessageFlags, ModalBuilder, PermissionFlagsBits, TextInputStyle, UserSelectMenuBuilder, escapeMarkdown } from 'discord.js';
import { APPLY_COOLDOWN_DAYS, TEAMS } from './config.js';
import { signedNda } from './nda.js';
import { isTeam } from './teamdata.js';
import { betaThread, close, moveBetaThread, openBetaThread, reply } from './tickets.js';
import { plain, ticketMessages } from './transcript.js';
import { button, card, em, ephemeral, save, state, webUrl } from './ui.js';

const BETA_LEADS = ['botWeb', ...TEAMS.map((t) => t.lead)];

// userId -> { at, status: 'offen'|'warteliste'|'angenommen'|'abgelehnt', name, setup, why, time, msg, waitAt, decidedAt, by, reason,
//             lead: zuständiges Teammitglied, leadAt, thread: Beta-Gespräch }
state.betaApps ??= {};
state.betaSlots ??= 0; // Plätze in der Beta, 0 = unbegrenzt
const STATUS = { offen: 'Offen', warteliste: 'Warteliste', ausgelost: 'Ausgelost', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt' };

/** Beta-Leitung: „Rollen verwalten“ und jede Leitung (Entwicklung, Support, Moderation, Social Media, Robotik, Cyber Security, Bot & Website). */
export const canDecideBeta = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles) || BETA_LEADS.some((k) => m.roles.cache.has(state.roles[k]));
/** Enger: unterschriebene Vereinbarungen (Name, Anschrift) und Demo-Freigaben bleiben bei Lead Developer und „Rollen verwalten“. */
export const canBetaAdmin = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles) || m.roles.cache.has(state.roles.devLead);
// Zuständig sein kann jedes Teammitglied. Wer das Team verlässt, verliert den Zugriff sofort, auch wenn die Zuteilung noch eingetragen ist.
const canLead = (m) => !m.user?.bot && (isTeam(m) || canDecideBeta(m));
/** Hat dieses Teammitglied zugeteilte Beta-Bewerbungen? Dann sieht es im Panel den Bereich Beta, aber nur mit seinen eigenen. */
export const hasBetaApps = (m) => canLead(m) && Object.values(state.betaApps).some((b) => b.lead === m.id);
const canManageBeta = (m, userId) => canDecideBeta(m) || (state.betaApps[userId]?.lead === m.id && canLead(m));
/** Zuteilungen für die Glocke und die Desktop-App: [Bewerber-ID, Name, Zeitpunkt]. */
export const betaAssigned = (m) => Object.entries(state.betaApps).filter(([, b]) => b.lead === m.id && b.leadBy !== m.id).map(([id, b]) => [id, b.name ?? 'Unbekannt', b.leadAt]);

export const betaPanel = () => card({
  sections: [
    `## ${em('beta')} Beta-Tester werden\nTeste neue Ayvo-Versionen, bevor sie für alle erscheinen, und hilf mit deinem Feedback, sie besser zu machen.`,
    '**Was du mitbringst**\n- Home Assistant läuft bei dir\n- Lust, Neues auszuprobieren und Fehler zu melden\n' +
    '- Feedback in #beta-feedback, immer mit Angabe der Version\n\n' +
    `Bewirb dich mit dem Button. Das Team meldet sich per Direktnachricht. Die Plätze sind begrenzt, ist alles voll, kommst du auf die Warteliste. Nach einer Absage kannst du dich nach ${APPLY_COOLDOWN_DAYS} Tagen erneut bewerben.`,
  ],
  rows: [new ActionRowBuilder().addComponents(button('beta:apply', 'Bewerben', 'beta', ButtonStyle.Primary))],
});

/** Platz auf der Warteliste (1 = als Nächstes dran) oder 0. */
export function waitPos(userId) {
  const list = Object.entries(state.betaApps).filter(([, b]) => b.status === 'warteliste').sort(([, a], [, b]) => (a.waitAt ?? a.at) - (b.waitAt ?? b.at));
  return list.findIndex(([id]) => id === userId) + 1;
}

/** Stand der eigenen Bewerbung in einem Satz (Bewerben-Knopf und Beta-Portal), oder null. */
export function betaStatusText(userId) {
  const b = state.betaApps[userId];
  if (b?.status === 'offen') return 'Deine Beta-Bewerbung liegt beim Team. Du bekommst eine Direktnachricht, sobald entschieden ist.';
  if (b?.status === 'ausgelost') return `Du wurdest für die Beta ausgelost. Zum Freischalten musst du noch die Geheimhaltungsvereinbarung bestätigen: ${webUrl('/nda') ?? 'siehe Direktnachricht'}`;
  if (b?.status === 'warteliste') return `Du stehst auf der Warteliste für die Beta, auf Platz ${waitPos(userId)}. Sobald ein Platz frei wird, meldet sich das Team per Direktnachricht.`;
  const next = b?.status === 'abgelehnt' ? b.decidedAt + APPLY_COOLDOWN_DAYS * 86_400_000 : 0;
  if (next > Date.now()) return `Deine Beta-Bewerbung wurde diesmal abgelehnt. Ab ${new Date(next).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })} kannst du dich in #beta-bewerbung erneut bewerben.`;
  return null;
}

/** Grund, warum jemand sich gerade nicht bewerben kann, oder null. */
function blocked(member) {
  if (member.roles.cache.has(state.roles.beta)) return 'Du bist schon Beta-Tester.';
  return betaStatusText(member.id);
}

/** Belegte Plätze: alle mit der Rolle Beta-Tester. */
async function testerCount(guild) {
  // shortcut: lädt höchstens 1000 Mitglieder in den Speicher (wie allMembers in web.js), bei größeren Servern weiterblättern.
  await guild.members.list({ limit: 1000 }).catch(() => null);
  return guild.roles.cache.get(state.roles.beta)?.members.size ?? 0;
}

/** Annehmen ('accept'), auf die Warteliste ('wait') oder ablehnen ('decline'). Sind alle Plätze belegt, wird aus Annehmen die Warteliste.
 *  Gibt einen Fehlertext zurück oder { status, sent } (sent: ob die DM ankam). */
export async function decideBeta(guild, userId, action, reason, by) {
  const b = state.betaApps[userId];
  if (!b || !['offen', 'warteliste', 'ausgelost'].includes(b.status)) return 'Darüber ist schon entschieden.';
  if (!['accept', 'wait', 'decline'].includes(action)) return 'Unbekannte Aktion.';
  if (b.status === 'ausgelost' && action !== 'decline') return 'Die Person muss erst die Geheimhaltungsvereinbarung bestätigen. Dann wird sie von selbst freigeschaltet.';
  reason = String(reason ?? '').trim().slice(0, 500);
  const member = await guild.members.fetch(userId).catch(() => null);
  if (action !== 'decline' && !member) return 'Die Person ist nicht mehr auf dem Server.';
  if (action === 'accept' && state.betaSlots > 0 && (await testerCount(guild)) >= state.betaSlots) {
    if (b.status === 'warteliste') return `Alle ${state.betaSlots} Plätze sind belegt. Erst einen Platz frei machen oder mehr Plätze einstellen.`;
    action = 'wait';
  }
  if (action === 'wait' && b.status === 'warteliste') return 'Die Person steht schon auf der Warteliste.';
  if (action === 'accept') await member.roles.add(state.roles.beta, `Beta-Bewerbung angenommen von ${by.username}`);
  const status = { accept: 'angenommen', wait: 'warteliste', decline: 'abgelehnt' }[action];
  Object.assign(b, { status, by: by.id, reason }, action === 'wait' ? { waitAt: Date.now() } : { decidedAt: Date.now() });
  save();
  const why = reason ? `\n\n**Hinweis vom Team:** ${reason}` : '';
  const portal = process.env.BETA_URL?.trim() || webUrl('/beta');
  const dm = {
    accept: `${em('erfolg')} Willkommen im Beta-Team von Ayvo! So geht es weiter:\n- In #beta-infos stehen die Beta-Versionen und wie du sie installierst\n` +
      `- Fehler und Ideen meldest du ${portal ? `im Beta-Portal: ${portal}` : 'in #beta-feedback'}, immer mit Angabe der Version${why}`,
    wait: `${em('info')} Danke für deine Beta-Bewerbung bei Ayvo! Gerade sind alle Plätze in der Beta belegt. Du stehst auf der Warteliste, auf Platz ${waitPos(userId)}. ` +
      `Sobald ein Platz frei wird, bekommst du hier Bescheid. Du musst nichts weiter tun.${why}`,
    decline: `${em('info')} Danke für deine Beta-Bewerbung bei Ayvo. Diesmal hat es leider nicht gepasst. Du kannst dich in ${APPLY_COOLDOWN_DAYS} Tagen in #beta-bewerbung erneut bewerben.${why}`,
  }[action];
  const sent = await member?.send(dm).then(() => true).catch(() => false);
  return { status, sent: !!sent };
}

const ndaLink = () => webUrl('/nda');

/** Person, der man Bewerbungen zuteilen darf, oder Fehlertext. */
async function leadOf(guild, leadId) {
  const m = await guild.members.fetch(String(leadId)).catch(() => null);
  if (!m) return 'Diese Person ist nicht auf dem Server.';
  return canLead(m) ? m : 'Zuteilen geht nur an Mitglieder aus dem Team.';
}

/** Bewerbungen einem Teammitglied zuteilen (leadId) oder die Zuteilung aufheben (leadId leer). Ein laufendes Gespräch geht mit.
 *  Gibt einen Fehlertext oder { lead, count, sent } zurück (sent: ob die Nachricht an die zuständige Person ankam). */
export async function assignBeta(guild, userIds, leadId, by) {
  const lead = leadId ? await leadOf(guild, leadId) : null;
  if (typeof lead === 'string') return lead;
  const ids = [...new Set(userIds)];
  for (const id of ids) {
    const b = state.betaApps[id];
    if (!b) return 'Diese Bewerbung gibt es nicht.';
    if (lead?.id === id) return 'Niemand kann für die eigene Bewerbung zuständig sein.';
    if (lead && b.status === 'abgelehnt') return 'Die Bewerbung ist abgelehnt, da gibt es nichts mehr zuzuteilen.';
  }
  const fresh = ids.filter((id) => (state.betaApps[id].lead ?? null) !== (lead?.id ?? null));
  if (!fresh.length) return lead ? `${lead.displayName} ist schon zuständig.` : 'Es ist niemand zugeteilt.';
  for (const id of fresh) {
    const b = state.betaApps[id];
    if (lead) Object.assign(b, { lead: lead.id, leadAt: Date.now(), leadBy: by.id });
    else { delete b.lead; delete b.leadAt; delete b.leadBy; }
  }
  save();
  // Zuteilung aufgehoben: ein laufendes Gespräch geht an die Person, die das gemacht hat, damit der Bewerber nicht allein dasteht
  const next = lead ?? (fresh.some((id) => state.betaApps[id].thread) ? await guild.members.fetch(by.id).catch(() => null) : null);
  for (const id of fresh) {
    if (next && state.betaApps[id].thread) await moveBetaThread(guild.client, state.betaApps[id].thread, next).catch(console.error);
    await refreshCard(guild, id);
  }
  return { lead: lead?.id ?? null, leadName: lead?.displayName ?? null, count: fresh.length, sent: lead ? await tellLead(guild, lead, fresh, by) : true };
}

const cardUrl = (guild, b) => (b.msg ? `https://discord.com/channels/${guild.id}/${state.channels.betaRequests}/${b.msg}` : null);
const panelUrl = () => webUrl('/panel/beta');
/** Eine Zeile je Bewerbung: Person, Stand, Links zur Karte (nur für Leitungen, andere sehen #team-beta-anfragen nicht) und zum Gespräch. */
const line = (guild, id, who) => {
  const b = state.betaApps[id];
  const t = b.thread && state.tickets[b.thread];
  return `- <@${id}> (${escapeMarkdown(b.name ?? 'Unbekannt')}) · ${STATUS[b.status]}${canDecideBeta(who) && cardUrl(guild, b) ? ` · [Bewerbung](${cardUrl(guild, b)})` : ''}${t && !t.closedAt ? ` · [Gespräch](https://discord.com/channels/${guild.id}/${b.thread})` : ''}`;
};
const lines = (guild, ids, who) => ids.slice(0, 15).map((id) => line(guild, id, who)).join('\n') + (ids.length > 15 ? `\nund ${ids.length - 15} weitere` : '');

async function tellLead(guild, lead, ids, by) {
  if (lead.id === by.id) return true; // sich selbst zugeteilt
  return lead.send({ content: `${em('beta')} Dir ${ids.length === 1 ? 'wurde eine Beta-Bewerbung' : `wurden ${ids.length} Beta-Bewerbungen`} zugeteilt:\n${lines(guild, ids, lead)}\n\n` +
    `Du entscheidest darüber und schreibst mit den Leuten: auf dem Server mit \`/beta ansehen\`${panelUrl() ? ` oder im Team-Panel: ${panelUrl()}` : ''}` })
    .then(() => true).catch(() => false);
}

const opening = new Map(); // userId -> laufendes Anlegen, damit ein Doppelklick keine zwei Threads macht
/** Gespräch mit der Person öffnen oder das laufende holen. Wer anfängt, obwohl niemand zuständig ist, wird zuständig. Gibt Fehlertext oder Thread zurück. */
export function talkBeta(guild, userId, me) {
  if (!opening.has(userId)) opening.set(userId, startTalk(guild, userId, me).finally(() => opening.delete(userId)));
  return opening.get(userId);
}
async function startTalk(guild, userId, me) {
  const b = state.betaApps[userId];
  if (!b) return 'Diese Bewerbung gibt es nicht.';
  if (userId === me.id) return 'Das ist deine eigene Bewerbung.';
  const running = b.thread && await betaThread(guild.client, b.thread);
  if (running) { await running.members.add(me.id).catch(() => {}); return running; }
  if (b.status === 'abgelehnt') return 'Die Bewerbung ist abgelehnt.';
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return 'Die Person ist nicht mehr auf dem Server.';
  if (!b.lead) Object.assign(b, { lead: me.id, leadAt: Date.now(), leadBy: me.id });
  const set = await leadOf(guild, b.lead);
  const lead = typeof set === 'string' ? me : set; // zugeteilte Person ist nicht mehr im Team
  if (lead === me && b.lead !== me.id) Object.assign(b, { lead: me.id, leadAt: Date.now(), leadBy: me.id });
  const thread = await openBetaThread(guild, member, lead);
  b.thread = thread.id;
  save();
  if (lead.id !== me.id) await thread.members.add(me.id).catch(() => {});
  await refreshCard(guild, userId);
  return thread;
}

/** Lostopf: offene Bewerbungen und die Warteliste. Zieht count Personen zufällig (kryptografisch), setzt sie auf „ausgelost“ und schreibt ihnen.
 *  Freigeschaltet werden sie erst, wenn sie die Geheimhaltungsvereinbarung bestätigt haben. Mit leadId betreut dieses Teammitglied alle Gezogenen.
 *  Gibt einen Fehlertext oder { drawn, pool, leadName, leadSent } zurück. */
export async function drawBeta(guild, count, by, leadId = null) {
  let n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > 500) return 'Anzahl: eine ganze Zahl von 1 bis 500.';
  const lead = leadId ? await leadOf(guild, leadId) : null;
  if (typeof lead === 'string') return lead;
  if (!ndaLink()) return 'Die Website ist nicht eingerichtet (PUBLIC_URL, DISCORD_CLIENT_SECRET). Ohne sie können die Gewinner die Vereinbarung nicht bestätigen.';
  if (state.betaSlots > 0) {
    const reserved = Object.values(state.betaApps).filter((b) => b.status === 'ausgelost').length;
    const free = state.betaSlots - (await testerCount(guild)) - reserved;
    if (free <= 0) return `Alle ${state.betaSlots} Plätze sind belegt oder schon an Ausgeloste vergeben.`;
    n = Math.min(n, free);
  }
  const pool = [];
  for (const [id, b] of Object.entries(state.betaApps)) {
    if (!['offen', 'warteliste'].includes(b.status) || id === lead?.id) continue; // niemand betreut sich selbst
    const m = await guild.members.fetch(id).catch(() => null);
    if (m && !m.roles.cache.has(state.roles.beta)) pool.push(m);
  }
  if (!pool.length) return 'Im Lostopf ist niemand: keine offenen Bewerbungen oder Warteliste (oder alle schon Tester).';
  for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const drawn = [];
  for (const m of pool.slice(0, n)) {
    Object.assign(state.betaApps[m.id], { status: 'ausgelost', drawnAt: Date.now(), by: by.id });
    save();
    const sent = await m.send(`${em('erfolg')} Du wurdest für die Ayvo-Beta ausgelost! Bevor wir dich freischalten, bestätige bitte die Geheimhaltungsvereinbarung, damit nichts vorab nach außen gelangt:\n${ndaLink()}\nDas dauert zwei Minuten. Danach bekommst du Bescheid und kannst loslegen.`).then(() => true).catch(() => false);
    await refreshCard(guild, m.id);
    drawn.push({ id: m.id, name: m.displayName, sent });
  }
  const given = lead && drawn.length ? await assignBeta(guild, drawn.map((d) => d.id), lead.id, by) : null;
  return { drawn, pool: pool.length, leadName: lead?.displayName ?? null, leadSent: typeof given === 'object' ? given?.sent ?? true : true };
}

/** Erinnerung an eine ausgeloste Person, die noch nicht bestätigt hat. */
export async function remindNda(guild, userId) {
  const b = state.betaApps[userId];
  if (b?.status !== 'ausgelost') return 'Die Person ist nicht ausgelost.';
  if (signedNda(userId)) return 'Die Person hat die Vereinbarung schon bestätigt.';
  const m = await guild.members.fetch(userId).catch(() => null);
  const sent = await m?.send(`${em('info')} Erinnerung: Du wurdest für die Ayvo-Beta ausgelost. Bitte bestätige noch die Geheimhaltungsvereinbarung, dann schalten wir dich frei: ${ndaLink()}`).then(() => true).catch(() => false);
  return sent ? null : 'Die Direktnachricht kam nicht an (DMs geschlossen).';
}

/** Nach der Bestätigung der Vereinbarung: Rolle Beta-Tester vergeben, Bewerbung auf „angenommen“, Bescheid per Nachricht. */
export async function ndaSigned(guild, userId) {
  const b = state.betaApps[userId];
  if (b?.status !== 'ausgelost') return;
  const m = await guild.members.fetch(userId).catch(() => null);
  if (!m) return;
  await m.roles.add(state.roles.beta, 'Beta-Auslosung: Geheimhaltungsvereinbarung bestätigt').catch(console.error);
  Object.assign(b, { status: 'angenommen', decidedAt: Date.now() });
  save();
  const zugang = webUrl('/zugang');
  await m.send(`${em('erfolg')} Danke, deine Geheimhaltungsvereinbarung ist gespeichert. Du bist jetzt Beta-Tester bei Ayvo!${zugang ? `\nDeinen Demo-Zugangscode holst du hier: ${zugang}` : ''}\nBitte gib nichts weiter, was du in der Beta siehst.`).catch(() => {});
  await refreshCard(guild, userId);
  const lead = b.lead && await guild.members.fetch(b.lead).catch(() => null);
  if (lead && canLead(lead)) await lead.send(`${em('erfolg')} <@${userId}> hat die Geheimhaltungsvereinbarung bestätigt und ist jetzt Beta-Tester. Du betreust die Person.`).catch(() => {});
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
  // Knöpfe und Auswahl an der Karte in #team-beta-anfragen
  if (action === 'lead') {
    if (!canDecideBeta(i.member)) return i.reply(ephemeral(`${em('schloss')} Beta-Bewerbungen teilen die Leitungen zu.`));
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const r = await assignBeta(i.guild, [userId], i.values[0] ?? null, i.user);
    await refreshCard(i.guild, userId); // auch bei einem Fehler: die Auswahl springt auf den echten Stand zurück
    return i.editReply(typeof r === 'string' ? `${em('info')} ${r}` : `${em('erfolg')} ${assignedText(r)}`);
  }
  if (!canManageBeta(i.member, userId)) return i.reply(ephemeral(`${em('schloss')} Über diese Bewerbung entscheiden die Leitungen und wem sie zugeteilt ist.`));
  if (action === 'talk') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const t = await talkBeta(i.guild, userId, i.member);
    return i.editReply(typeof t === 'string' ? `${em('info')} ${t}` : `${em('beta')} Hier schreibst du mit <@${userId}>: ${t}`);
  }
  const r = await decideBeta(i.guild, userId, action, '', i.user);
  if (typeof r === 'string') return i.reply(ephemeral(`${em('info')} ${r}`));
  await i.update(view(userId, i.message.components[0].toJSON().components[0].content, canDecideBeta(i.member) || i.message.id === state.betaApps[userId].msg));
  if (i.message.id !== state.betaApps[userId].msg) await refreshCard(i.guild, userId); // entschieden über /beta ansehen: Karte im Kanal nachziehen
  const done = { angenommen: 'Angenommen, Rolle Beta-Tester vergeben.', warteliste: `Alle Plätze belegt, darum auf die Warteliste gesetzt (Platz ${waitPos(userId)}).`, abgelehnt: 'Abgelehnt.' }[r.status];
  return i.followUp(ephemeral(`${em('erfolg')} ${done}${r.sent ? '' : ' Die Direktnachricht kam nicht an (DMs geschlossen).'}`));
}

const assignedText = (r) => (r.lead ? `Zugeteilt an ${r.leadName}.${r.sent ? '' : ' Die Direktnachricht kam nicht an (DMs geschlossen), sag bitte kurz selbst Bescheid.'}` : 'Zuteilung aufgehoben.');

/** Oberer Teil der Karte: wer sich bewirbt und die Angaben aus dem Formular. */
function headOf(userId, member) {
  const b = state.betaApps[userId], e = (s) => escapeMarkdown(s ?? 'Steht nur in #team-beta-anfragen (ältere Bewerbung).');
  return `### ${em('beta')} Beta-Bewerbung von <@${userId}>\n` +
    `${member?.joinedTimestamp ? `Auf dem Server seit <t:${Math.floor(member.joinedTimestamp / 1000)}:D> · ` : ''}Discord-ID: \`${userId}\`\n\n` +
    `**Setup**\n${e(b.setup)}\n\n**Warum testen**\n${e(b.why)}\n\n**Zeit**\n${e(b.time)}`;
}

/** Karte in #team-beta-anfragen: oben die Angaben, unten Buttons (offen, Warteliste) oder die Entscheidung. */
function view(userId, head, canPick = true) {
  const b = state.betaApps[userId];
  const note = b.reason ? `\nGrund: ${escapeMarkdown(b.reason)}` : '';
  const talk = button(`beta:talk:${userId}`, 'Schreiben', 'support');
  const pick = new UserSelectMenuBuilder().setCustomId(`beta:lead:${userId}`).setPlaceholder('Einem Teammitglied zuteilen').setMinValues(0).setMaxValues(1);
  if (b.lead) pick.setDefaultUsers(b.lead);
  const rows = (...buttons) => [new ActionRowBuilder().addComponents(...buttons, talk), ...(canPick ? [new ActionRowBuilder().addComponents(pick)] : [])];
  const buttons = rows(
    button(`beta:accept:${userId}`, 'Annehmen', 'erfolg', ButtonStyle.Success),
    button(`beta:decline:${userId}`, 'Ablehnen', 'fehler', ButtonStyle.Danger));
  const footer = b.lead ? `Zuständig: <@${b.lead}>` : null;
  if (b.status === 'offen') return card({ sections: [head], rows: buttons, footer });
  if (b.status === 'ausgelost') return card({ sections: [head, `${em('info')} **Ausgelost** <t:${Math.floor(b.drawnAt / 1000)}:R> · ${signedNda(userId) ? 'Geheimhaltungsvereinbarung bestätigt' : 'wartet auf die Geheimhaltungsvereinbarung'}\nDiscord-ID: \`${userId}\``], rows: rows(button(`beta:decline:${userId}`, 'Zurückziehen', 'fehler', ButtonStyle.Danger)), footer });
  if (b.status === 'warteliste') return card({ sections: [head, `${em('info')} **Warteliste** seit <t:${Math.floor(b.waitAt / 1000)}:R>, gesetzt von <@${b.by}>${note}`], rows: buttons, footer });
  return card({ sections: [head, `${em(b.status === 'angenommen' ? 'erfolg' : 'fehler')} **${STATUS[b.status]}** von <@${b.by}> <t:${Math.floor(b.decidedAt / 1000)}:R>${note}`], rows: b.status === 'angenommen' ? rows() : [], footer });
}

/** Nach einer Entscheidung im Panel die Karte in #team-beta-anfragen nachziehen (nur Bewerbungen, die sich ihre Karte gemerkt haben). */
async function refreshCard(guild, userId) {
  const b = state.betaApps[userId];
  const msg = b?.msg && (await guild.channels.cache.get(state.channels.betaRequests)?.messages.fetch(b.msg).catch(() => null));
  if (msg) await msg.edit(view(userId, msg.components[0].toJSON().components[0].content)).catch(console.error);
}

export async function submitBeta(i) {
  const why = blocked(i.member);
  if (why) return i.reply(ephemeral(`${em('info')} ${why}`));
  const channel = i.guild.channels.cache.get(state.channels.betaRequests);
  if (!channel) return i.reply(ephemeral(`${em('info')} Beta-Bewerbungen sind gerade nicht möglich. Bitte versuche es später.`));
  const raw = (k) => i.fields.getTextInputValue(k).trim();
  const thread = state.betaApps[i.user.id]?.thread; // neue Bewerbung nach einer Absage: ein noch offenes Gespräch läuft weiter
  state.betaApps[i.user.id] = { at: Date.now(), status: 'offen', name: i.member.displayName, setup: raw('setup'), why: raw('why'), time: raw('time'), ...(thread ? { thread } : {}) };
  save();
  const msg = await channel.send(view(i.user.id, headOf(i.user.id, i.member)));
  state.betaApps[i.user.id].msg = msg.id;
  save();
  return i.reply(ephemeral(`${em('erfolg')} Danke! Deine Bewerbung ist beim Team. Du bekommst eine Direktnachricht, sobald entschieden ist.`));
}

// ---------- /beta auslosen | zuteilen | ansehen | schreiben | meine ----------
/** Vorschläge für „bewerbung“: zuteilen zeigt alle (nur mit Recht), ansehen und schreiben nur, was man selbst betreuen darf. */
export async function betaAutocomplete(i) {
  const q = String(i.options.getFocused()).toLowerCase();
  const all = i.options.getSubcommand() === 'zuteilen' ? canDecideBeta(i.member) : null;
  return i.respond(Object.entries(state.betaApps)
    .filter(([id, b]) => b.status !== 'abgelehnt' && (all ?? canManageBeta(i.member, id)) && (b.name ?? id).toLowerCase().includes(q))
    .sort(([, a], [, b]) => Number(!!a.lead) - Number(!!b.lead) || b.at - a.at).slice(0, 25)
    .map(([id, b]) => ({ name: `${b.name ?? id} · ${STATUS[b.status]}${b.lead ? ` · bei ${i.guild.members.cache.get(b.lead)?.displayName ?? 'zugeteilt'}` : ''}`.slice(0, 100), value: id })));
}

export async function betaCommand(i) {
  const sub = i.options.getSubcommand();
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const answer = (icon, t) => i.editReply({ content: `${em(icon)} ${t}`.slice(0, 2000), allowedMentions: { parse: [] } });
  if (sub === 'meine') {
    if (!canLead(i.member)) return answer('schloss', 'Das ist nur fürs Team.');
    const mine = Object.entries(state.betaApps).filter(([, b]) => b.lead === i.user.id).sort(([, a], [, b]) => b.leadAt - a.leadAt).map(([id]) => id);
    return mine.length ? answer('beta', `Dir zugeteilt (${mine.length}):\n${lines(i.guild, mine, i.member)}\n\nAngaben lesen und entscheiden: \`/beta ansehen\`${panelUrl() ? ` oder im Team-Panel: ${panelUrl()}` : ''}`) : answer('info', 'Dir ist gerade keine Beta-Bewerbung zugeteilt.');
  }
  const userId = i.options.getString('bewerbung');
  if (sub === 'ansehen') {
    if (!canManageBeta(i.member, userId)) return answer('schloss', 'Das ist nicht deine Bewerbung. Wähle eine aus der Liste.');
    const { flags, ...v } = view(userId, headOf(userId, i.guild.members.cache.get(userId)), canDecideBeta(i.member));
    return i.editReply({ ...v, flags: MessageFlags.IsComponentsV2 });
  }
  if (sub === 'schreiben') {
    if (!canManageBeta(i.member, userId)) return answer('schloss', 'Das ist nicht deine Bewerbung. Wähle eine aus der Liste.');
    const t = await talkBeta(i.guild, userId, i.member);
    return typeof t === 'string' ? answer('info', t) : answer('beta', `Hier schreibst du mit <@${userId}>: ${t}`);
  }
  if (!canDecideBeta(i.member)) return answer('schloss', 'Auslosen und zuteilen dürfen alle Leitungen.');
  const lead = i.options.getUser('an')?.id;
  if (sub === 'zuteilen') {
    const r = await assignBeta(i.guild, [userId], lead ?? null, i.user);
    return typeof r === 'string' ? answer('info', r) : answer('erfolg', assignedText(r));
  }
  const r = await drawBeta(i.guild, i.options.getInteger('anzahl'), i.user, lead ?? null);
  if (typeof r === 'string') return answer('info', r);
  const missed = r.drawn.filter((d) => !d.sent).length;
  return answer('erfolg', `${r.drawn.length} aus ${r.pool} ausgelost${r.leadName ? ` und ${r.leadName} zugeteilt` : ''}:\n${lines(i.guild, r.drawn.map((d) => d.id), i.member)}` +
    `${missed ? `\n${missed} davon haben keine Direktnachricht bekommen (DMs geschlossen).` : ''}${r.leadSent ? '' : `\n${r.leadName} hat DMs geschlossen, sag bitte kurz selbst Bescheid.`}`);
}

/** Gespräch im Panel lesen: { open, url, messages }. */
async function betaChat(guild, userId) {
  const id = state.betaApps[userId]?.thread, t = id && state.tickets[id];
  if (!t) return { userId, open: false, url: null, messages: [] };
  const thread = await guild.client.channels.fetch(id).catch(() => null);
  return { userId, open: !t.closedAt && !!thread, url: thread ? `https://discord.com/channels/${guild.id}/${id}` : null,
    messages: (await ticketMessages(thread, id)).map((m) => ({ id: m.id, at: m.createdTimestamp, text: plain(m),
      author: { name: m.member?.displayName ?? m.author.displayName, avatar: m.author.displayAvatarURL({ size: 64 }), bot: m.author.bot },
      attachments: m.attachments.map((a) => ({ name: a.name, url: a.url, image: !!a.contentType?.startsWith('image/') })) })) };
}

/** Team-Panel, Reiter „Beta“: GET Übersicht (mit chat=<id> nur das Gespräch), POST { slots } oder { userId, action, reason }. Prüft die Rechte selbst:
 *  Alle Leitungen sehen alles, zuständige Teammitglieder nur ihre eigenen Bewerbungen, ohne Plätze, Auslosen und Zuteilen. */
export async function betaTeamApi(method, body, guild, me, chat = null) {
  let result = null;
  const full = canDecideBeta(me);
  if (!full && !hasBetaApps(me)) return [403, { error: 'Den Bereich Beta sehen die Leitungen und wem eine Bewerbung zugeteilt ist.' }];
  const notMine = [403, { error: 'Diese Bewerbung ist dir nicht zugeteilt.' }];
  if (method === 'GET' && chat !== null) return canManageBeta(me, chat) ? [200, await betaChat(guild, chat)] : notMine;
  if (method === 'POST') {
    if (!full && (body.slots !== undefined || ['draw', 'assign'].includes(body.action))) return [403, { error: 'Plätze, Auslosen und Zuteilen machen die Leitungen.' }];
    if (body.slots !== undefined) {
      const n = Number(body.slots);
      if (!Number.isInteger(n) || n < 0 || n > 10_000) return [400, { error: 'Plätze: eine ganze Zahl ab 0 (0 = unbegrenzt).' }];
      state.betaSlots = n;
      save();
    } else if (body.action === 'draw') {
      result = await drawBeta(guild, body.count, me.user, body.lead || null);
      if (typeof result === 'string') return [409, { error: result }];
    } else {
      const userId = String(body.userId ?? '');
      if (!/^\d{17,20}$/.test(userId)) return [400, { error: 'Ungültige Angaben.' }];
      if (!canManageBeta(me, userId)) return notMine;
      if (body.action === 'say') { // Nachricht aus dem Panel, legt das Gespräch beim ersten Mal an
        const text = String(body.text ?? '').trim();
        if (!text || text.length > 1800) return [400, { error: 'Nachricht leer oder länger als 1800 Zeichen.' }];
        const t = await talkBeta(guild, userId, me);
        const err = typeof t === 'string' ? t : await reply(guild.client, t.id, me, text);
        return err ? [409, { error: err }] : [200, await betaChat(guild, userId)];
      }
      if (body.action === 'endtalk') {
        const err = await close(guild.client, state.betaApps[userId]?.thread, me);
        return err ? [409, { error: 'Das Gespräch ist schon beendet.' }] : [200, await betaChat(guild, userId)];
      }
      if (body.action === 'remind') { const err = await remindNda(guild, userId); if (err) return [409, { error: err }]; result = { reminded: true }; }
      else if (body.action === 'assign') result = await assignBeta(guild, [userId], body.lead || null, me.user);
      else result = await decideBeta(guild, userId, String(body.action), body.reason, me.user);
      if (typeof result === 'string') return [409, { error: result }];
      await refreshCard(guild, userId);
    }
  } else if (method !== 'GET') return [405, { error: 'Nicht erlaubt' }];
  const testers = await testerCount(guild);
  const name = (id) => guild.members.cache.get(id)?.displayName;
  const mine = (b) => full || b.lead === me.id;
  const apps = Object.entries(state.betaApps).filter(([, b]) => mine(b)).map(([id, b]) => ({
    id, status: b.status, at: b.at, name: name(id) ?? b.name ?? `ID ${id}`, avatar: guild.members.cache.get(id)?.displayAvatarURL({ size: 64 }) ?? null,
    setup: b.setup ?? null, why: b.why ?? null, time: b.time ?? null, reason: b.reason ?? '', byName: b.by ? name(b.by) ?? 'Team' : null,
    decidedAt: b.status === 'warteliste' ? b.waitAt : b.decidedAt ?? null, pos: b.status === 'warteliste' ? waitPos(id) : 0,
    nda: signedNda(id)?.at ?? null,
    lead: b.lead ? { id: b.lead, name: name(b.lead) ?? 'Nicht mehr im Team', avatar: guild.members.cache.get(b.lead)?.displayAvatarURL({ size: 64 }) ?? null } : null,
    mine: b.lead === me.id, chat: !b.thread || !state.tickets[b.thread] ? null : state.tickets[b.thread].closedAt ? 'closed' : 'open',
    url: b.msg ? `https://discord.com/channels/${guild.id}/${state.channels.betaRequests}/${b.msg}` : null,
  })).sort((a, b) => (a.pos || 1e9) - (b.pos || 1e9) || b.at - a.at);
  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, apps.filter((a) => a.status === k).length]));
  const reserved = apps.filter((a) => a.status === 'ausgelost').length;
  if (!full) return [200, { full, counts, labels: STATUS, apps, result }];
  const load = (id) => Object.values(state.betaApps).filter((b) => b.lead === id && b.status !== 'abgelehnt').length;
  const team = [...guild.members.cache.values()].filter(canLead).map((m) => ({ id: m.id, name: m.displayName, tag: m.user?.username ?? '', avatar: m.displayAvatarURL({ size: 64 }), load: load(m.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [200, { full, ndaPdf: canBetaAdmin(me), team, slots: state.betaSlots, testers, reserved, pool: counts.offen + counts.warteliste, free: state.betaSlots ? Math.max(0, state.betaSlots - testers - reserved) : null, counts, labels: STATUS, apps, result }];
}
