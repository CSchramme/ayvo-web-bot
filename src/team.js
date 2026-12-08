// Team-Rollen vergeben und entziehen. Gemeinsam für /teamupdate und das Team-Panel, damit überall dieselben Regeln gelten.
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { ASSIGNABLE, STAFF, TEAMS, TEAM_KEYS } from './config.js';
import { dropTeamData } from './teamdata.js';
import { card, em, state } from './ui.js';

const isOwner = (m) => m.id === m.guild.ownerId || m.permissions.has(P.Administrator);
const roleOf = (guild, key) => guild.roles.cache.get(state.roles[key]);

/**
 * Rollen-Keys, die `actor` vergeben und entziehen darf:
 * - mit "Rollen verwalten" (Owner, Discord Manager, Management) alles unterhalb der eigenen höchsten Rolle,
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

/** Vergibt (add) oder entzieht eine Rolle. Rückgabe: Fehlertext oder { role, wasTeam }. */
export async function setTeamRole(actor, member, key, add) {
  if (!grantable(actor).includes(key)) return 'Diese Rolle darfst du nicht vergeben.';
  if (!isOwner(actor) && member.id !== actor.id && member.roles.highest.position >= actor.roles.highest.position) {
    return `${member.displayName} steht in der Hierarchie nicht unter dir.`;
  }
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
  return { role, wasTeam };
}

/** Gibt oder nimmt die Rolle "Ayvo Team", je nachdem ob das Mitglied eine Team-Rolle hat. */
export async function syncTeamRole(member) {
  const id = state.roles.team;
  if (!id || member.user.bot) return;
  const should = TEAM_KEYS.some((k) => member.roles.cache.has(state.roles[k]));
  if (!should) dropTeamData(member.id); // Teamdaten nur, solange jemand im Team ist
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
  const msg = await channel.send(card({
    header: 'team', sections: [text],
    footer: `${byName} · Ayvo Team · <t:${Math.floor(Date.now() / 1000)}:D>`,
    mentions: { users: [member.id] },
  }));
  if (channel.type === ChannelType.GuildAnnouncement) await msg.crosspost().catch(console.error);
  return msg;
}
