// Level-System für die Community: XP fürs Schreiben (höchstens einmal pro Minute), Level-Rollen als Belohnung.
import { MessageFlags } from 'discord.js';
import { LEVEL_ROLES, ROLES } from './config.js';
import { card, em, save, state } from './ui.js';

state.levels ??= {}; // userId -> { xp, last }
const COOLDOWN = 60_000;
/** XP von Level n auf n + 1 (wie bei den meisten Level-Bots: wird langsam schwerer). */
export const need = (n) => 5 * n * n + 50 * n + 100;
export function levelOf(xp) {
  let level = 0;
  while (xp >= need(level)) xp -= need(level++);
  return { level, into: xp, next: need(level) };
}
const roleName = (key) => ROLES.find((r) => r.key === key)?.name ?? key;

/** Nur die höchste erreichte Level-Rolle behalten. */
async function syncLevelRoles(member, level) {
  const reached = LEVEL_ROLES.filter(([l]) => level >= l).at(-1)?.[1];
  for (const [, key] of LEVEL_ROLES) {
    const id = state.roles[key];
    if (!id) continue;
    if (key === reached && !member.roles.cache.has(id)) await member.roles.add(id, `Level ${level}`).catch(console.error);
    if (key !== reached && member.roles.cache.has(id)) await member.roles.remove(id, `Level ${level}`).catch(console.error);
  }
}

export async function onMessage(msg) {
  if (!msg.member || msg.author.bot || msg.system || state.tickets[msg.channelId]) return; // Tickets zählen nicht
  const e = (state.levels[msg.author.id] ??= { xp: 0, last: 0 });
  if (Date.now() - e.last < COOLDOWN) return;
  const before = levelOf(e.xp).level;
  e.xp += 15 + Math.floor(Math.random() * 11);
  e.last = Date.now();
  save();
  const { level } = levelOf(e.xp);
  if (level === before) return;
  await syncLevelRoles(msg.member, level);
  const reward = LEVEL_ROLES.find(([l]) => l === level);
  await msg.channel.send({
    content: `${em('erfolg')} <@${msg.author.id}> ist jetzt **Level ${level}**.${reward ? ` Neue Rolle: **${roleName(reward[1])}**.` : ''}`,
    allowedMentions: { users: [msg.author.id] },
  }).catch(() => {}); // Kanal ohne Schreibrecht für den Bot
}

const ranking = () => Object.entries(state.levels).sort((a, b) => b[1].xp - a[1].xp);

/** /level [user] und /rangliste */
export async function levelCommand(i) {
  if (i.commandName === 'rangliste') {
    const top = ranking().slice(0, 10);
    const lines = top.map(([id, e], n) => `**${n + 1}.** <@${id}> · Level ${levelOf(e.xp).level} · ${e.xp} XP`);
    return i.reply(card({
      sections: [`### ${em('erfolg')} Rangliste\n${lines.join('\n') || 'Noch hat niemand XP gesammelt. Schreib etwas!'}`],
      footer: 'XP gibt es fürs Schreiben, höchstens einmal pro Minute. /level zeigt deinen Stand.',
    }));
  }
  const user = i.options.getUser('person') ?? i.user;
  if (user.bot) return i.reply({ content: 'Bots sammeln keine XP.', flags: MessageFlags.Ephemeral });
  const xp = state.levels[user.id]?.xp ?? 0;
  const { level, into, next } = levelOf(xp);
  const rank = ranking().findIndex(([id]) => id === user.id) + 1;
  const goal = LEVEL_ROLES.find(([l]) => l > level);
  return i.reply(card({
    sections: [`### ${em('erfolg')} Level von <@${user.id}>\n**Level ${level}**${rank ? ` · Platz ${rank} von ${ranking().length}` : ''} · ${xp} XP insgesamt\n` +
      `Bis Level ${level + 1}: ${into} von ${next} XP (${Math.floor((into / next) * 100)} %)` +
      (goal ? `\nNächste Rolle: **${roleName(goal[1])}** ab Level ${goal[0]}` : '')],
  }));
}
