// Team-Rollen vergeben und entziehen. Gemeinsam für /teamupdate und das Team-Panel, damit überall dieselben Regeln gelten.
import { ChannelType, escapeMarkdown, PermissionFlagsBits as P } from 'discord.js';
import { ASSIGNABLE, OWNER_ID, RESTRICTED_GRANTS, STAFF, TEAMS, TEAM_KEYS } from './config.js';
import { dropTeamData, nickOf, syncNick } from './teamdata.js';
import { akteAufraeumen, imTeam, teamEnde } from './teamakte.js';
import { noteTrainee } from './trainees.js';
import { card, em, state } from './ui.js';

const isOwner = (m) => m.id === m.guild.ownerId || m.permissions.has(P.Administrator);
const roleOf = (guild, key) => guild.roles.cache.get(state.roles[key]);
/** Team-Rollen (ohne Founder) eines Mitglieds, höchste zuerst. */
export const teamRolesOf = (member) => STAFF.filter((k) => member.roles.cache.has(state.roles[k]));
const outranked = (actor, member) => !isOwner(actor) && member.id !== actor.id && member.roles.highest.position >= actor.roles.highest.position;

/**
 * Rollen-Keys, die `actor` vergeben und entziehen darf:
 * - mit "Rollen verwalten" (Founder, Discord Manager, Management) alles unterhalb der eigenen höchsten Rolle,
 * - als Team-Leitung die Rollen des eigenen Teams.
 * Nie Rollen, die über der Bot-Rolle stehen.
 */
export function grantable(actor) {
  const keys = new Set();
  const manager = actor.permissions.has(P.ManageRoles);
  for (const k of ASSIGNABLE) {
    const role = roleOf(actor.guild, k);
    if (role?.editable && (isOwner(actor) || (manager && role.position < actor.roles.highest.position))) keys.add(k);
  }
  for (const t of TEAMS) {
    if (!actor.roles.cache.has(state.roles[t.lead])) continue;
    for (const k of t.roles) if (roleOf(actor.guild, k)?.editable) keys.add(k);
  }
  return ASSIGNABLE.filter((k) => keys.has(k)); // in Hierarchie-Reihenfolge
}

/** Darf eine besonders geschützte Rolle (RESTRICTED_GRANTS) vergeben. Alle anderen Rollen sind davon nicht betroffen. */
export const mayGrant = (actor, key) => !RESTRICTED_GRANTS[key] || actor.id === OWNER_ID || RESTRICTED_GRANTS[key].some((k) => actor.roles.cache.has(state.roles[k]));

const nameOf = (guild, key) => roleOf(guild, key)?.name;
/** Welche Rolle als "Letzte Rolle" gilt, wenn keine wegfällt: die höchste bisherige. Dazu, ob die neue höher steht. */
const step = (guild, had, key) => ({ before: had.slice(0, 1).map((k) => nameOf(guild, k)), up: !!had.length && roleOf(guild, key).position > roleOf(guild, had[0]).position });

/** Vergibt (add) oder entzieht eine Rolle. Rückgabe: Fehlertext oder { role, before, up, leftTeam }. */
export async function setTeamRole(actor, member, key, add) {
  if (!grantable(actor).includes(key)) return 'Diese Rolle darfst du nicht vergeben.';
  if (add && !mayGrant(actor, key)) return RESTRICTED_GRANTS[key].length ? 'Cyber Security vergeben nur der Inhaber und der Security Lead.' : 'Diese Rolle vergibt nur der Inhaber.';
  if (outranked(actor, member)) return `${member.displayName} steht in der Hierarchie nicht unter dir.`;
  const role = roleOf(actor.guild, key);
  const had = teamRolesOf(member).filter((k) => k !== key);
  const reason = `${add ? 'Vergeben' : 'Entzogen'} von ${actor.user.tag}`;
  if (add) {
    const team = TEAMS.find((t) => t.lead === key); // Leitung bekommt die Team-Rolle mit
    member = await member.roles.add([role.id, team && state.roles[team.roles[0]]].filter(Boolean), reason);
  } else {
    member = await member.roles.remove(role, reason);
  }
  await syncTeamRole(member);
  return { role, ...step(actor.guild, had, key), leftTeam: !add && !teamRolesOf(member).length };
}

/** Nimmt alle Team-Rollen (Team verlassen). Rückgabe: Fehlertext oder { names } der bisherigen Rollen. */
export async function leaveTeam(actor, member) {
  const keys = teamRolesOf(member);
  if (!keys.length) return `${member.displayName} ist nicht im Team.`;
  if (outranked(actor, member)) return `${member.displayName} steht in der Hierarchie nicht unter dir.`;
  const allowed = grantable(actor);
  const denied = keys.find((k) => !allowed.includes(k));
  if (denied) return `Die Rolle ${roleOf(actor.guild, denied).name} darfst du nicht entziehen.`;
  const names = keys.map((k) => roleOf(actor.guild, k).name);
  member = await member.roles.remove(keys.map((k) => state.roles[k]), `Team verlassen, eingetragen von ${actor.user.tag}`);
  await syncTeamRole(member); // nimmt "Ayvo Team" und löscht die Teamdaten
  return { names };
}

/**
 * Rollenwechsel in einem Schritt (Formular): `key` dazu, `drop` weg. Prüft erst alles und ändert dann alles auf einmal.
 * Rückgabe: Fehlertext oder { before, up }.
 */
export async function switchTeamRole(actor, member, key, drop = []) {
  const allowed = grantable(actor);
  if (!STAFF.includes(key) || !allowed.includes(key)) return 'Diese Rolle darfst du nicht vergeben.';
  if (outranked(actor, member)) return `${member.displayName} steht in der Hierarchie nicht unter dir.`;
  const had = teamRolesOf(member);
  if (!had.includes(key) && !mayGrant(actor, key)) return RESTRICTED_GRANTS[key].length ? 'Cyber Security vergeben nur der Inhaber und der Security Lead.' : 'Diese Rolle vergibt nur der Inhaber.';
  // Eine Leitung behält bzw. bekommt die Team-Rolle ihres Teams mit
  const gain = [key, TEAMS.find((t) => t.lead === key)?.roles[0]].filter(Boolean);
  const gone = had.filter((k) => drop.includes(k) && !gain.includes(k));
  const denied = gone.find((k) => !allowed.includes(k));
  if (denied) return `Die Rolle ${nameOf(actor.guild, denied)} darfst du nicht entziehen.`;
  if (had.includes(key) && !gone.length) return `${member.displayName} hat die Rolle ${nameOf(actor.guild, key)} schon.`;
  const goneIds = gone.map((k) => state.roles[k]);
  const ids = [...member.roles.cache.keys()].filter((id) => id !== actor.guild.id && !goneIds.includes(id));
  const next = await member.roles.set([...new Set([...ids, ...gain.map((k) => state.roles[k]).filter(Boolean)])], `Team-Update von ${actor.user.tag}`);
  await syncTeamRole(next);
  const { before, up } = step(actor.guild, gone.length ? gone : had, key);
  return { before: gone.length ? gone.map((k) => nameOf(actor.guild, k)) : before, up };
}

/** Gibt oder nimmt die Rolle "Ayvo Team", je nachdem ob das Mitglied eine Team-Rolle hat. */
export async function syncTeamRole(member) {
  const id = state.roles.team;
  if (!id || member.user.bot) return;
  noteTrainee(member);
  const should = TEAM_KEYS.some((k) => member.roles.cache.has(state.roles[k]));
  // Team-Akte: Wer die Rolle „Ayvo Team“ schon hat, war vorher dabei, dann ist der Beginn nur aus den Teamdaten bekannt
  if (should) imTeam(member.id, TEAM_KEYS.filter((k) => member.roles.cache.has(state.roles[k])).map((k) => nameOf(member.guild, k) ?? k), member.roles.cache.has(id) ? state.teamData[member.id]?.since ?? null : Date.now());
  else teamEnde(member.id);
  const first = nickOf(state.teamData[member.id]);
  if (!should) { // Teamdaten (und den Vornamen als Nickname) nur, solange jemand im Team ist
    if (first && member.nickname === first && member.manageable) await member.setNickname(null, 'Nicht mehr im Team').catch(console.error);
    dropTeamData(member.id);
  } else await syncNick(member).catch(console.error);
  if (should === member.roles.cache.has(id)) return;
  await (should ? member.roles.add(id, 'Ayvo Team: hat eine Team-Rolle') : member.roles.remove(id, 'Ayvo Team: keine Team-Rolle mehr'));
}

/** Gleicht "Ayvo Team" für alle Mitglieder ab (fängt auch Rollen auf, die in Discord von Hand geändert wurden). */
export async function syncTeam(guild) {
  // Braucht den "Server Members Intent". Ohne ihn: nur Mitglieder, die der Bot schon kennt.
  // shortcut: höchstens 1000 Mitglieder, bei größeren Servern mit `after` weiterblättern.
  const full = await guild.members.list({ limit: 1000 }).catch(() => null);
  const list = full ?? guild.members.cache;
  for (const m of list.values()) await syncTeamRole(m).catch(console.error);
  akteAufraeumen(full && full.size < 1000 ? full : null);
  // Wer den Server verlassen hat, taucht in der Liste nicht mehr auf: Teamdaten löschen (nur mit vollständiger Liste).
  if (full && full.size < 1000) for (const id of new Set([...Object.keys(state.teamData ?? {}), ...Object.keys(state.stimmen ?? {})])) if (!full.has(id)) dropTeamData(id);
}

/** Angaben unter jedem Team-Update: immer dieselben fünf, damit niemand sie von Hand schreiben muss. */
export function updateFields({ who, by, reason, before = [], after }) {
  const why = reason?.replace(/\s+/g, ' ').trim().slice(0, 300);
  return [
    ['Wer', who],
    ['Ausgeführt von', by && escapeMarkdown(by)],
    ['Grund', why],
    ['Letzte Rolle', before.join(', ') || 'Keine, neu im Team'],
    ['Neue Rolle', after || 'Keine, nicht mehr im Team'],
  ].filter(([, v]) => v).map(([k, v]) => `**${k}:** ${v}`).join('\n');
}

/**
 * Postet "Willkommen im Team", "Beförderung" bzw. "Neue Rolle" in #team-updates. Nur für Team-Rollen.
 * before = Namen der bisherigen Team-Rollen (leer: neu im Team), up = die neue Rolle steht höher als die bisherige.
 */
export async function announceTeam(guild, member, key, { before = [], up = false, byName, reason } = {}) {
  const channel = guild.channels.cache.get(state.channels.teamUpdates);
  if (!channel || !STAFF.includes(key)) return null;
  const title = !before.length ? `${em('community')} Willkommen im Team` : `${em('verbessert')} ${up ? 'Beförderung' : 'Neue Rolle'}`;
  const text = !before.length ? 'Herzlich willkommen im Ayvo Team!\n' : up ? 'Herzlichen Glückwunsch!\n' : '';
  return post(channel, `## ${title}\n${text}${updateFields({ who: `<@${member.id}>`, by: byName, reason, before, after: roleOf(guild, key).name })}`, [member.id]);
}

/**
 * Postet "Abschied aus dem Team" in #team-updates. names = bisherige Team-Rollen.
 * Ohne byName: Die Person hat den Server verlassen (dann ohne Erwähnung, der Name ginge ins Leere).
 */
export async function announceLeave(guild, member, names, byName, reason) {
  if (names.length) teamEnde(member.id, byName ? reason : 'Nicht mehr auf dem Server');
  const channel = guild.channels.cache.get(state.channels.teamUpdates);
  if (!channel || !names.length) return null;
  const who = byName ? `<@${member.id}>` : `**${escapeMarkdown(member.displayName ?? member.user.username)}**`;
  return post(channel, `## ${em('pfeil')} Abschied aus dem Team\n${updateFields({ who, by: byName, reason: byName ? reason : 'Nicht mehr auf dem Server', before: names })}`, byName ? [member.id] : []);
}

async function post(channel, text, users) {
  const msg = await channel.send(card({
    header: 'team', sections: [text],
    footer: `Ayvo Team · <t:${Math.floor(Date.now() / 1000)}:D>`,
    mentions: { users },
  }));
  if (channel.type === ChannelType.GuildAnnouncement) await msg.crosspost().catch(console.error);
  return msg;
}
