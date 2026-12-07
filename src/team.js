// Team-Rollen vergeben und entziehen. Gemeinsam für /teamupdate und das Team-Panel, damit überall dieselben Regeln gelten.
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { ASSIGNABLE, STAFF, TEAMS } from './config.js';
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
    await member.roles.add([role.id, team && state.roles[team.roles[0]]].filter(Boolean), reason);
  } else {
    await member.roles.remove(role, reason);
  }
  return { role, wasTeam };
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
