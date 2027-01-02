// Zahlen vom Discord-Server für die Schnittstelle (api.<domain>/v1/public/stats und /v1/discord/stats): Website, Shop und andere Anwendungen fragen den Bot damit ab.
// Nur Zahlen, nie Namen oder Nachrichten. Einzige Ausnahme: der Online-Status des Co-Founders für seine eigene Website (coFounderStatus). Ein Abruf bei Discord höchstens alle 30 Sekunden, egal wie viele Anfragen kommen.
import { GatewayIntentBits, Routes } from 'discord.js';
import { MANAGER_ID } from './config.js';
import { state } from './ui.js';

let cache = { at: 0, data: null };

/** Vollständige Zahlen. client/guild: der Bot und der Server. */
export async function discordStats(client, guild) {
  if (cache.data && Date.now() - cache.at < 30_000) return cache.data;
  let counts = {};
  try {
    const g = await client.rest.get(Routes.guild(guild.id), { query: new URLSearchParams({ with_counts: 'true' }) }); // Mitglieder und Online ohne Presence-Intent
    counts = { members: g.approximate_member_count, online: g.approximate_presence_count };
  } catch { /* Discord antwortet nicht: Zahlen aus dem Zwischenspeicher des Bots */ }
  const voice = guild.voiceStates.cache.filter((v) => v.channelId && !v.member?.user.bot);
  cache = {
    at: Date.now(),
    data: {
      server: guild.name,
      members: counts.members ?? guild.memberCount,
      online: counts.online ?? null,
      voice: { users: voice.size, channels: new Set(voice.map((v) => v.channelId)).size },
      boosts: { count: guild.premiumSubscriptionCount ?? 0, tier: Number(guild.premiumTier) || 0 },
      channels: guild.channels.cache.size,
      roles: guild.roles.cache.size,
      tickets: { open: Object.values(state.tickets).filter((t) => !t.closedAt).length },
      betaTesters: state.roles?.beta ? guild.roles.cache.get(state.roles.beta)?.members.size ?? null : null,
      updatedAt: new Date().toISOString(),
    },
  };
  return cache.data;
}

/**
 * Online-Status des Co-Founders für seine Website: online, idle, dnd oder offline. Feste ID, andere Personen lassen sich nicht abfragen.
 * null ohne Presence Intent: lieber kein Status als ein falscher. Unsichtbar meldet Discord als offline. Aktivitäten gibt der Bot nicht weiter.
 */
export function coFounderStatus(client, guild) {
  if (!client.options.intents.has(GatewayIntentBits.GuildPresences)) return null;
  const status = guild.presences.cache.get(MANAGER_ID)?.status;
  return ['online', 'idle', 'dnd'].includes(status) ? status : 'offline';
}

/** Der öffentliche Ausschnitt: ohne Anmeldung abrufbar, nur das, was auf einer Website stehen darf. */
export const publicStats = (d) => ({ members: d.members, online: d.online, voice: d.voice.users, updatedAt: d.updatedAt });
