// Bewerbungen über die Website: prüfen, als PDF im Ayvo-Design in #team-bewerbungen posten, Ticket mit dem Bewerber öffnen.
// Annehmen/Ablehnen per Button: Annehmen vergibt die Rolle, verkündet sie und legt die Teamdaten an.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits, escapeMarkdown } from 'discord.js';
import { APPLY_COOLDOWN_DAYS, APPLY_POSITIONS, APPLY_ROLES, APPLY_ROUTES, APPLY_VIBE, OWNER_ID, TEAMS } from './config.js';
import { postDevTask } from './devtask.js';
import { triageTicket } from './triage.js';
import { applicationPdf } from './pdf.js';
import { announceTeam, setTeamRole } from './team.js';
import { vorgeschichte } from './teamakte.js';
import { seedTeamData } from './teamdata.js';
import { keepClosed, openThread, openTicketFor } from './tickets.js';
import { button, card, em, save, state, webUrl } from './ui.js';

// userId -> { at, num, status, thread } und bis zur Entscheidung { name, age, position, hours } für die Teamdaten.
state.applications ??= {};
// Vollständige Bewerbungen für die Ansicht im Browser (/bewerbungen): Nummer -> Bewerbung samt Texten.
// Nach der Entscheidung bleiben sie APPLY_KEEP_DAYS Tage online, danach steht alles nur noch im PDF in #team-bewerbungen.
state.applicationDocs ??= {};
const APPLY_KEEP_DAYS = 30;
export function applicationDocs() {
  const cut = Date.now() - APPLY_KEEP_DAYS * 86_400_000;
  const old = Object.keys(state.applicationDocs).filter((n) => state.applicationDocs[n].decidedAt < cut);
  for (const n of old) delete state.applicationDocs[n];
  if (old.length) save();
  return state.applicationDocs;
}

/** Zeitpunkt, ab dem sich die Person wieder bewerben darf, oder null. */
export function nextApplyAt(userId, now = Date.now()) {
  const last = state.applications[userId];
  const next = last ? last.at + APPLY_COOLDOWN_DAYS * 86_400_000 : 0;
  return next > now ? next : null;
}

const text = (v, min, max) => {
  const s = String(v ?? '').trim();
  return s.length >= min && s.length <= max ? s : null;
};

/** "name", "@name" oder ein github.com-Link -> https://github.com/name, sonst null. */
export function githubUrl(v) {
  const m = String(v ?? '').trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/?$/i);
  return m ? `https://github.com/${m[1]}` : null;
}

/** Prüft die Formulardaten. Rückgabe: Fehlertext oder die bereinigten Angaben. */
export function validateApplication(b) {
  const age = Number(b?.age);
  const dev = b?.position === 'Developer';
  const data = {
    name: text(b?.name, 2, 60),
    age: Number.isInteger(age) && age >= 13 && age <= 99 ? age : null,
    position: APPLY_POSITIONS.includes(b?.position) ? b.position : null,
    hours: text(b?.hours, 2, 120),
    github: dev ? githubUrl(b?.github) : '',
    vibe: dev ? (APPLY_VIBE.includes(b?.vibe) ? b.vibe : null) : '',
    about: text(b?.about, 30, 1500),
    experience: text(b?.experience, 0, 1500),
    motivation: text(b?.motivation, 30, 1500),
  };
  const missing = {
    name: 'Bitte gib deinen Namen an (2 bis 60 Zeichen).',
    age: 'Bitte gib ein gültiges Alter an (ab 13).',
    position: 'Bitte wähle eine Position.',
    hours: 'Bitte gib an, wie viel Zeit du hast.',
    github: 'Bitte gib dein GitHub-Profil an (Link oder Benutzername).',
    vibe: 'Bitte sag uns, ob du mit KI programmierst (Vibe Coding).',
    about: 'Erzähl uns etwas mehr über dich (mindestens 30 Zeichen).',
    experience: 'Der Text zur Erfahrung ist zu lang (höchstens 1500 Zeichen).',
    motivation: 'Schreib uns etwas mehr zu deiner Motivation (mindestens 30 Zeichen).',
  };
  for (const [k, msg] of Object.entries(missing)) if (data[k] === null) return msg;
  if (b?.consent !== true) return 'Bitte bestätige die Einwilligung zur Verarbeitung deiner Angaben.';
  return data;
}

const slug = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Bewerber';

/** Rückgabe: Fehlertext oder null. */
export async function submitApplication(guild, member, body) {
  if (nextApplyAt(member.id)) return 'Du hast dich vor Kurzem schon beworben. Bitte warte auf unsere Antwort.';
  const data = validateApplication(body);
  if (typeof data === 'string') return data;
  const route = APPLY_ROUTES[data.position]; // z.B. Robotik: eigener Kanal, eigene Zuständige
  const channel = guild.channels.cache.get(state.channels[route?.channel ?? 'applications']);
  if (!channel) return 'Bewerbungen sind gerade nicht möglich. Bitte versuche es später erneut.';

  state.applicationCount = (state.applicationCount ?? 0) + 1;
  const a = { ...data, num: state.applicationCount, userId: member.id, tag: member.user.username, at: Date.now() };
  // vor dem Warten eintragen: doppeltes Absenden wird abgewiesen
  state.applications[member.id] = { at: a.at, num: a.num, status: 'offen', name: a.name, age: a.age, position: a.position, hours: a.hours };
  state.applicationDocs[a.num] = { ...a, status: 'offen' };
  save();
  try {
    const akte = vorgeschichte(member.id); // nur für die Leitung, nie ins Ticket
    const pdf = await applicationPdf({ ...a, vorgeschichte: akte });
    const e = (s) => escapeMarkdown(String(s));
    const thread = await applicationTicket(guild, member, a).catch((err) => { console.error(err); return null; });
    state.applications[member.id].thread = state.applicationDocs[a.num].thread = thread?.id;
    save();
    if (a.position === 'Developer' && thread) await postDevTask(thread, member.id, a.at).catch(console.error);
    if (thread) triageTicket(guild, thread.id).catch(console.error); // KI-Zusammenfassung ins Ticket-Log, läuft nebenher
    const online = webUrl(`/bewerbung/${a.num}`);
    await channel.send(card({
      sections: [`### ${em('community')} Bewerbung #${a.num}: ${e(a.position)}\n` +
        `**Von:** <@${member.id}> (@${e(a.tag)})\n**Name:** ${e(a.name)}\n**Alter:** ${a.age}\n**Verfügbarkeit:** ${e(a.hours)}` +
        (a.github ? `\n**GitHub:** ${a.github}\n**Vibe Coding:** ${e(a.vibe)}` : '') +
        (thread ? `\n**Ticket:** ${thread}` : ''), `### Vorgeschichte\n${akte.split('\n').map((z) => (z.startsWith('- ') ? `- ${e(z.slice(2))}` : `**${e(z)}**`)).join('\n').slice(0, 2400)}`],
      attachments: [{ name: `Bewerbung-${String(a.num).padStart(4, '0')}-${slug(a.name)}.pdf`, data: pdf }],
      footer: `Eingegangen <t:${Math.floor(a.at / 1000)}:F> über das Bewerbungsformular`,
      rows: [new ActionRowBuilder().addComponents(
        button(`apply:accept:${member.id}`, 'Annehmen', 'erfolg', ButtonStyle.Success),
        button(`apply:decline:${member.id}`, 'Ablehnen', 'fehler', ButtonStyle.Danger),
        ...(online && !route ? [new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Im Browser ansehen').setURL(online)] : []),
      )],
    }));
  } catch (err) {
    delete state.applications[member.id]; // nicht angekommen: erneut bewerben erlauben
    delete state.applicationDocs[a.num];
    save();
    throw err;
  }
  return null;
}

/** Ticket mit dem Bewerber, damit das Team nachfragen und antworten kann. Immer ein eigenes Bewerbungs-Ticket;
 *  nur ein schon offenes Bewerbungs-Ticket wird weiterbenutzt, nie ein Support-Ticket (dort mischt sich sonst die KI-Antwort ein). */
async function applicationTicket(guild, member, a) {
  const summary = `Bewerbung #${a.num} über das Formular. Position: ${a.position}, Alter: ${a.age}, Zeit: ${a.hours}. ` +
    (a.github ? `GitHub: ${a.github}, Vibe Coding: ${a.vibe}. ` : '') +
    'Das vollständige PDF liegt beim Team. Fragen zur Bewerbung klären wir hier.';
  const open = await openTicketFor(guild.client, member.id);
  if (!open || state.tickets[open.id]?.type !== 'apply') return openThread(guild, member, 'apply', `Bewerbung #${a.num}: ${a.position}`, summary, APPLY_ROUTES[a.position]?.ping);
  await open.send({ content: `${em('community')} ${summary}`, allowedMentions: { parse: [] } });
  return open;
}

/** Darf über diese Bewerbung entscheiden. Mit deciders in APPLY_ROUTES: nur der Inhaber und diese Rollen. Sonst: Rollen verwalten oder eine Team-Leitung. */
export const canDecide = (m, position) => {
  const only = APPLY_ROUTES[position]?.deciders;
  return only ? m.id === OWNER_ID || only.some((k) => m.roles.cache.has(state.roles[k])) : general(m);
};
const general = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles) || TEAMS.some((t) => m.roles.cache.has(state.roles[t.lead]));

/** Button "Annehmen"/"Ablehnen" an der Bewerbung in #team-bewerbungen. */
export async function decideApplication(i, accept, userId) {
  const a = state.applications[userId];
  if (!canDecide(i.member, a?.position)) return i.reply({ content: `${em('schloss')} ${APPLY_ROUTES[a?.position]?.deciders ? 'Über diese Bewerbung entscheiden nur der Inhaber und der Security Lead.' : 'Über Bewerbungen entscheiden Management und Team-Leitungen.'}`, flags: MessageFlags.Ephemeral });
  if (!a || a.status !== 'offen') {
    return i.reply({ content: `${em('info')} Über diese Bewerbung wurde schon entschieden${a?.decidedByName ? ` (von ${a.decidedByName})` : ''}.`, flags: MessageFlags.Ephemeral });
  }
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const member = await i.guild.members.fetch(userId).catch(() => null);
  const notes = [];
  if (accept && member) {
    const role = APPLY_ROLES[a.position];
    if (role) {
      const res = await setTeamRole(i.member, member, role, true);
      if (typeof res === 'string') notes.push(`Rolle nicht vergeben: ${res} Bitte per /teamupdate vergeben nachholen.`);
      else await announceTeam(i.guild, member, role, { ...res, byName: i.member.displayName, reason: 'Bewerbung angenommen' }).catch(console.error);
    } else notes.push('Für „Sonstiges“ gibt es keine feste Rolle. Bitte per /teamupdate vergeben eintragen.');
    seedTeamData(userId, a);
  }
  if (!member) notes.push('Die Person ist nicht mehr auf dem Server.');

  // Ab jetzt nur noch Nummer, Zeitpunkt und Ergebnis: Name, Alter usw. stehen danach nur in den Teamdaten bzw. im PDF.
  state.applications[userId] = { at: a.at, num: a.num, thread: a.thread, status: accept ? 'angenommen' : 'abgelehnt', decidedByName: i.member.displayName };
  if (state.applicationDocs[a.num]) Object.assign(state.applicationDocs[a.num], { status: state.applications[userId].status, decidedByName: i.member.displayName, decidedAt: Date.now() });
  save();

  const thread = a.thread && await i.client.channels.fetch(a.thread).catch(() => null);
  const form = webUrl('/teamdaten');
  await thread?.send({
    content: accept
      ? `${em('erfolg')} <@${userId}>, herzlichen Glückwunsch: Deine Bewerbung ist angenommen. Willkommen im Ayvo Team!` +
        (form ? `\nBitte prüfe und ergänze kurz deine Teamdaten: ${form}` : '')
      : `${em('info')} <@${userId}>, danke für deine Bewerbung und dein Interesse an Ayvo. Leider können wir dich diesmal nicht ins Team aufnehmen. ` +
        `Du kannst dich in ${APPLY_COOLDOWN_DAYS} Tagen erneut bewerben.`,
    allowedMentions: { users: [userId] },
  }).catch(console.error);

  keepClosed(a.thread); // schon geschlossen: einen Tag stehen lassen, damit die Person die Antwort noch liest

  // Buttons an der Bewerbung durch das Ergebnis ersetzen (PDF bleibt erhalten)
  const result = `${em(accept ? 'erfolg' : 'fehler')} **${accept ? 'Angenommen' : 'Abgelehnt'}** von <@${i.user.id}> am <t:${Math.floor(Date.now() / 1000)}:D>`;
  const json = i.message.components[0].toJSON();
  const online = webUrl(`/bewerbung/${a.num}`);
  json.components = [...json.components.filter((c) => c.type !== 1), { type: 10, content: result },
    ...(online ? [{ type: 1, components: [{ type: 2, style: ButtonStyle.Link, label: 'Im Browser ansehen', url: online }] }] : [])];
  await i.message.edit({ components: [json], allowedMentions: { parse: [] } }).catch(console.error);

  await i.editReply([`${em('erfolg')} Bewerbung #${a.num} ${accept ? 'angenommen' : 'abgelehnt'}.`, ...notes.map((n) => `- ${n}`)].join('\n'));
}
