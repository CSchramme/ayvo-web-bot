// Team-Rollen vergeben und entziehen. Gemeinsam für /teamupdate und das Team-Panel, damit überall dieselben Regeln gelten.
import { ChannelType, escapeMarkdown, PermissionFlagsBits as P } from 'discord.js';
import { ASSIGNABLE, OWNER_ID, RESTRICTED_GRANTS, STAFF, TEAMS, TEAM_KEYS } from './config.js';
import { dropTeamData, nickOf, syncNick } from './teamdata.js';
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

/** Vergibt (add) oder entzieht eine Rolle. Rückgabe: Fehlertext oder { role, wasTeam, leftTeam }. */
export async function setTeamRole(actor, member, key, add) {
  if (!grantable(actor).includes(key)) return 'Diese Rolle darfst du nicht vergeben.';
  if (add && !mayGrant(actor, key)) return RESTRICTED_GRANTS[key].length ? 'Cyber Security vergeben nur der Inhaber und der Security Lead.' : 'Diese Rolle vergibt nur der Inhaber.';
  if (outranked(actor, member)) return `${member.displayName} steht in der Hierarchie nicht unter dir.`;
  const role = roleOf(actor.guild, key);
  const staff = STAFF.map((k) => state.roles[k]);
  const wasTeam = member.roles.cache.some((r) => r.id !== role.id && staff.includes(r.id));
  const reason = `${add ? 'Vergeben' : 'Entzogen'} von ${actor.user.tag}`;
  if (add) {
    const team = TEAMS.find((t) => t.lead === key); // Leitung bekommt die Team-Rolle mit
    member = await member.roles.add([role.id, team && state.roles[team.roles[0]]].filter(Boolean), reason);
  } else {
    member = await member.roles.remove(role, reason);
  }
  await syncTeamRole(member);
  return { role, wasTeam, leftTeam: !add && !teamRolesOf(member).length };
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

/** Gibt oder nimmt die Rolle "Ayvo Team", je nachdem ob das Mitglied eine Team-Rolle hat. */
export async function syncTeamRole(member) {
  const id = state.roles.team;
  if (!id || member.user.bot) return;
  noteTrainee(member);
  const should = TEAM_KEYS.some((k) => member.roles.cache.has(state.roles[k]));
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
  // Wer den Server verlassen hat, taucht in der Liste nicht mehr auf: Teamdaten löschen (nur mit vollständiger Liste).
  if (full && full.size < 1000) for (const id of Object.keys(state.teamData ?? {})) if (!full.has(id)) dropTeamData(id);
}

/** Postet "Willkommen im Team" bzw. "Neue Rolle" in #team-updates. Nur für Team-Rollen. */
export async function announceTeam(guild, member, key, wasTeam, byName) {
  const channel = guild.channels.cache.get(state.channels.teamUpdates);
  if (!channel || !STAFF.includes(key)) return null;
  const name = roleOf(guild, key).name;
  const text = wasTeam
    ? `## ${em('verbessert')} Neue Rolle\n<@${member.id}> ist ab sofort **${name}**. Herzlichen Glückwunsch!`
    : `## ${em('community')} Willkommen im Team\n<@${member.id}> verstärkt ab sofort das Ayvo Team als **${name}**. Herzlich willkommen!`;
  return post(channel, text, byName, [member.id]);
}

/**
 * Postet "Abschied aus dem Team" in #team-updates. names = bisherige Team-Rollen.
 * Ohne byName: Die Person hat den Server verlassen (dann ohne Erwähnung, der Name ginge ins Leere).
 */
export async function announceLeave(guild, member, names, byName, reason) {
  const channel = guild.channels.cache.get(state.channels.teamUpdates);
  if (!channel || !names.length) return null;
  const who = byName ? `<@${member.id}>` : `**${escapeMarkdown(member.displayName ?? member.user.username)}**`;
  const why = reason?.replace(/\s+/g, ' ').trim().slice(0, 300);
  const text = `## ${em('pfeil')} Abschied aus dem Team\n${who} war bei uns **${names.join(', ')}** und verlässt ` +
    `${byName ? 'das Ayvo Team' : 'mit dem Server auch das Ayvo Team'}. Danke für deinen Einsatz und alles Gute!${why ? `\n> ${why}` : ''}`;
  return post(channel, text, byName, byName ? [member.id] : []);
}

async function post(channel, text, byName, users) {
  const msg = await channel.send(card({
    header: 'team', sections: [text],
    footer: `${byName ? `${byName} · ` : ''}Ayvo Team · <t:${Math.floor(Date.now() / 1000)}:D>`,
    mentions: { users },
  }));
  if (channel.type === ChannelType.GuildAnnouncement) await msg.crosspost().catch(console.error);
  return msg;
}
