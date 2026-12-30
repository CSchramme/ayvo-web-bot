// Teamdaten: Stammdaten aller Teammitglieder (Vorname, Alter, ...). Eingetragen über /teamdaten auf der Website
// oder aus einer angenommenen Bewerbung. Einsehen nur mit "Rollen verwalten": /teamdaten liste und Reiter Teamdaten im Team-Panel.
// Wer das Team verlässt, dessen Daten löscht der Bot (team.js).
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits, escapeMarkdown } from 'discord.js';
import { ROLES, TEAM_KEYS } from './config.js';
import { stimmeLoeschen } from './stimmen.js';
import { card, em, save, state, webUrl } from './ui.js';

state.teamData ??= {}; // userId -> { firstName, lastName, age, availability, languages, nick, since, at, checked }

/** Nickname auf dem Server: eigener Nick, wenn die Leitung einen gesetzt hat, sonst der Vorname. */
export const nickOf = (d) => (d?.nick || d?.firstName)?.slice(0, 32);

export const isTeam = (member) => TEAM_KEYS.some((k) => member.roles.cache.has(state.roles[k]));

/** Höchste Team-Rolle als Name, z.B. "Support". */
export function teamRole(member) {
  const key = ROLES.map((r) => r.key).find((k) => TEAM_KEYS.includes(k) && member.roles.cache.has(state.roles[k]));
  return key ? member.guild.roles.cache.get(state.roles[key])?.name ?? key : null;
}

const text = (v, min, max) => {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  return s.length >= min && s.length <= max ? s : null;
};

/** Rückgabe: Fehlertext oder die bereinigten Angaben. */
export function validateTeamData(b, needConsent = true) {
  const age = Number(b?.age);
  const data = {
    firstName: text(b?.firstName, 2, 40),
    lastName: text(b?.lastName, 0, 60),
    age: Number.isInteger(age) && age >= 13 && age <= 99 ? age : null,
    availability: text(b?.availability, 2, 120),
    languages: text(b?.languages, 0, 100),
  };
  const missing = {
    firstName: 'Bitte gib deinen Vornamen an (2 bis 40 Zeichen).',
    lastName: 'Der Nachname ist zu lang (höchstens 60 Zeichen).',
    age: 'Bitte gib ein gültiges Alter an (ab 13).',
    availability: 'Bitte gib an, wann und wie viel du fürs Team da bist.',
    languages: 'Die Angabe zu Sprachen ist zu lang (höchstens 100 Zeichen).',
  };
  for (const [k, msg] of Object.entries(missing)) if (data[k] === null) return msg;
  if (needConsent && b?.consent !== true) return 'Bitte bestätige die Einwilligung zur Speicherung deiner Angaben.';
  return data;
}

/** Vom Mitglied selbst geprüft und gespeichert. Rückgabe: Fehlertext oder null. */
export function saveTeamData(member, body) {
  if (!isTeam(member)) return 'Das Formular ist nur für Mitglieder des Ayvo Teams.';
  const data = validateTeamData(body);
  if (typeof data === 'string') return data;
  const old = state.teamData[member.id];
  state.teamData[member.id] = { ...data, nick: old?.nick, since: old?.since ?? Date.now(), at: Date.now(), checked: true };
  save();
  return null;
}

/** Admin ändert die Angaben einer Person im Team-Panel. Der Status (geprüft oder nicht) bleibt, wie er war. */
export function adminSetTeamData(member, body) {
  if (!isTeam(member)) return 'Diese Person ist nicht im Team.';
  const data = validateTeamData(body, false);
  if (typeof data === 'string') return data.replace('deinen Vornamen', 'den Vornamen').replace('wann und wie viel du fürs Team da bist', 'wann und wie viel die Person fürs Team da ist');
  const nick = String(body?.nick ?? '').trim().replace(/\s+/g, ' ');
  if (nick && (nick.length < 2 || nick.length > 32)) return 'Der Nickname muss 2 bis 32 Zeichen haben (leer lassen heißt Vorname).';
  const old = state.teamData[member.id];
  state.teamData[member.id] = { ...data, nick: nick || undefined, since: old?.since ?? Date.now(), at: Date.now(), checked: old?.checked ?? false };
  save();
  return null;
}

/** Aus einer angenommenen Bewerbung vorbelegen. Das Mitglied prüft die Angaben danach im Formular (checked: false). */
export function seedTeamData(userId, a) {
  const [firstName, ...rest] = a.name.split(' ');
  state.teamData[userId] = {
    firstName, lastName: rest.join(' '), age: a.age, availability: a.hours, languages: '',
    since: Date.now(), at: Date.now(), checked: false,
  };
  save();
}

/** Teammitglieder heißen auf dem Server immer mit Vornamen (auch vor der Bestätigung, dann aus der Bewerbung).
 *  Den Server-Owner und Rollen über dem Bot kann Discord nicht umbenennen. */
export async function syncNick(member) {
  const name = nickOf(state.teamData[member.id]);
  if (!name || member.nickname === name || !member.manageable) return;
  await member.setNickname(name, 'Teamdaten: Vorname als Nickname');
}

export function dropTeamData(userId) {
  stimmeLoeschen(userId); // eigene Stimme im Speech-Hub, falls es eine gibt
  if (!state.teamData[userId]) return;
  delete state.teamData[userId];
  save();
}

/** Für die Website: gespeicherte Angaben plus das, was Discord ohnehin weiß. */
export const teamDataView = (member) => ({
  name: member.displayName, tag: member.user.username, id: member.id, avatar: member.displayAvatarURL({ size: 64 }),
  role: teamRole(member), team: isTeam(member), data: state.teamData[member.id] ?? null,
});

// ---------- /teamdaten anfrage | liste und Team-Panel (Rollen verwalten: Founder, Discord Manager, Management) ----------
const pos = (m) => m.roles.highest.position;
async function teamMembers(guild) {
  // Braucht den "Server Members Intent", sonst nur Mitglieder, die der Bot schon kennt.
  const full = await guild.members.list({ limit: 1000 }).catch(() => null);
  const team = [...(full ?? guild.members.cache).values()].filter((m) => !m.user.bot && isTeam(m))
    .sort((a, b) => pos(b) - pos(a) || a.displayName.localeCompare(b.displayName));
  return Object.assign(team, { complete: !!full });
}

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const status = (d) => (!d ? 'missing' : d.checked ? 'checked' : 'unchecked');

/** Tabelle fürs Team-Panel: alle Teammitglieder mit ihren Angaben (fehlende Angaben als status "missing"). */
export async function teamDataRows(guild) {
  const team = await teamMembers(guild);
  return {
    complete: team.complete,
    rows: team.map((m) => {
      const r = ROLES.find((x) => TEAM_KEYS.includes(x.key) && m.roles.cache.has(state.roles[x.key]));
      const d = state.teamData[m.id];
      return {
        id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }),
        role: r && { name: guild.roles.cache.get(state.roles[r.key])?.name ?? r.name, color: hex(r.color), color2: r.color2 ? hex(r.color2) : null, rank: ROLES.indexOf(r) },
        status: status(d),
        firstName: d?.firstName ?? '', lastName: d?.lastName ?? '', age: d?.age ?? null,
        availability: d?.availability ?? '', languages: d?.languages ?? '', nick: d?.nick ?? '', since: d?.since ?? null, at: d?.at ?? null,
      };
    }),
  };
}

/** CSV für Excel (Semikolon, BOM). Zellen mit = + - @ am Anfang werden entschärft, damit Excel keine Formel ausführt. */
export async function teamDataCsv(guild) {
  const { rows } = await teamDataRows(guild);
  const cell = (v) => {
    const s = String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&");
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const day = (ms) => (ms ? new Date(ms).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) : '');
  const STATUS = { checked: 'geprüft', unchecked: 'nicht bestätigt', missing: 'fehlt' };
  const lines = [
    ['Discord-Name', 'Benutzername', 'Discord-ID', 'Rolle', 'Vorname', 'Nachname', 'Alter', 'Verfügbarkeit', 'Sprachen', 'Im Team seit', 'Zuletzt geprüft', 'Status'],
    ...rows.map((r) => [r.name, r.tag, r.id, r.role?.name, r.firstName, r.lastName, r.age, r.availability, r.languages, day(r.since),
      r.status === 'checked' ? day(r.at) : '', STATUS[r.status]]),
  ];
  return `﻿${lines.map((l) => l.map(cell).join(';')).join('\r\n')}\r\n`;
}

/** Bitte an alle in #team-news, die Angaben zu prüfen. Rückgabe: Fehlertext oder { channel, open, total }. */
export async function requestTeamData(guild) {
  const channel = guild.channels.cache.get(state.channels.teamNews);
  const form = webUrl('/teamdaten');
  if (!channel || !form) return 'Dafür braucht es #team-news (/server update) und die laufende Website.';
  const team = await teamMembers(guild);
  const role = state.roles.team;
  await channel.send(card({
    header: 'team',
    sections: [
      `## ${em('regeln')} Teamdaten prüfen\n` + (role ? `<@&${role}>, ` : '') +
      'damit unsere Teamliste aktuell ist, prüft bitte eure Angaben: Vorname, Nachname, Alter, Verfügbarkeit und Sprachen. ' +
      'Discord-Name und Team-Rolle trägt der Bot selbst ein.\n\nDas dauert eine Minute: mit Discord anmelden, Angaben prüfen, speichern.',
    ],
    footer: 'Die Teamdaten sehen nur Founder, Discord Manager und Management. Wer das Team verlässt, dessen Daten werden gelöscht.',
    rows: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Teamdaten prüfen').setURL(form))],
    mentions: role ? { roles: [role] } : {},
  }));
  return { channel, open: team.filter((m) => !state.teamData[m.id]?.checked).length, total: team.length };
}

function line(m) {
  const d = state.teamData[m.id];
  const e = (v) => escapeMarkdown(String(v));
  const head = `<@${m.id}> (@${e(m.user.username)}) · ${teamRole(m)}`;
  if (!d) return `${em('warnung')} ${head} · **fehlt**`;
  return `${em(d.checked ? 'erfolg' : 'info')} **${e([d.firstName, d.lastName].filter(Boolean).join(' '))}** · ${head}\n` +
    `Alter ${d.age} · ${e(d.availability)}${d.languages ? ` · ${e(d.languages)}` : ''} · im Team seit <t:${Math.floor(d.since / 1000)}:d> · ` +
    (d.checked ? `geprüft <t:${Math.floor(d.at / 1000)}:R>` : '**noch nicht bestätigt**');
}

export async function teamDataCommand(i) {
  if (!i.memberPermissions.has(PermissionFlagsBits.ManageRoles)) {
    return i.reply({ content: `${em('schloss')} Teamdaten sehen nur Founder, Discord Manager und Management.`, flags: MessageFlags.Ephemeral });
  }
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  if (i.options.getSubcommand() === 'anfrage') {
    const r = await requestTeamData(i.guild);
    if (typeof r === 'string') return i.editReply(`${em('fehler')} ${r}`);
    return i.editReply(`${em('erfolg')} Anfrage in ${r.channel} gepostet. Noch offen: ${r.open} von ${r.total}.`);
  }
  const team = await teamMembers(i.guild);
  const open = team.filter((m) => !state.teamData[m.id]?.checked);

  // liste: in Blöcke teilen, eine Nachricht fasst höchstens 4000 Zeichen Text
  const lines = [`## ${em('community')} Teamdaten\n${team.length - open.length} von ${team.length} geprüft. Nur für dich sichtbar.`, ...team.map(line)];
  const pages = [];
  for (const l of lines) {
    if (!pages.length || pages.at(-1).length + l.length > 3500) pages.push(l);
    else pages[pages.length - 1] += `\n\n${l}`;
  }
  const msg = (text) => ({ ...card({ sections: [text] }), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  await i.editReply(card({ sections: [pages[0]] }));
  for (const p of pages.slice(1)) await i.followUp(msg(p));
}
