// Giveaways in #giveaways: /giveaway start postet eine Karte mit Teilnehmen-Button, der Bot lost zum Ende selbst aus
// (auch nach einem Neustart, die Daten stehen in state). /giveaway beenden lost früher aus, /giveaway stoppen bricht ohne Gewinner ab, /giveaway nachziehen zieht Ersatzgewinner.
import { randomInt } from 'node:crypto';
import { ActionRowBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits, escapeMarkdown } from 'discord.js';
import { levelOf } from './levels.js';
import { button, card, em, ephemeral, save, state } from './ui.js';
import { granted } from './access.js';

state.giveaways ??= {}; // eigene ID -> { channel, message, prize, text, winners, endsAt, by, entrants: [], won: [], ended }
const MAX_DAYS = 30;
const UNIT = { min: 60_000, m: 60_000, std: 3_600_000, h: 3_600_000, d: 86_400_000, t: 86_400_000 };

/** Founder, Discord Manager, Management (Server verwalten) und Social Media Leitung. */
export const canGiveaway = (m) => m.permissions.has(PermissionFlagsBits.ManageGuild) || ['manager', 'management', 'social'].some((k) => m.roles.cache.has(state.roles[k])) || granted(m, 'giveaways');

/** "30m", "2h", "1d12h", "3 tage" ... -> Millisekunden, oder null (unlesbar, unter 1 Minute, über 30 Tage). */
export function parseDuration(v) {
  const s = String(v ?? '').toLowerCase().replace(/\s+/g, '').replace(/tage?|days?/g, 'd').replace(/stunden?/g, 'h').replace(/minuten?/g, 'm');
  let ms = 0;
  const rest = s.replace(/(\d+)(min|std|m|h|d|t)/g, (_, n, u) => { ms += Number(n) * UNIT[u]; return ''; });
  return !s || rest || ms < 60_000 || ms > MAX_DAYS * 86_400_000 ? null : ms;
}

const e = (s) => escapeMarkdown(String(s));
const ts = (ms, f) => `<t:${Math.floor(ms / 1000)}:${f}>`;
function view(id) {
  const g = state.giveaways[id];
  const head = `## ${em('neu')} Giveaway: ${e(g.prize)}` + (g.text ? `\n${e(g.text)}` : '');
  if (!g.ended) {
    return card({
      sections: [head, `${em('kalender')} **Endet** ${ts(g.endsAt, 'R')} (${ts(g.endsAt, 'f')})\n` +
        `${em('erfolg')} **${g.winners} Gewinner** · ${em('community')} **${g.entrants.length}** dabei\n` +
        (g.minLevel ? `${em('regeln')} **Bedingung:** mindestens Level ${g.minLevel} (deins zeigt /level)\n` : '') +
        '-# Mitmachen mit dem Button. Nochmal drücken, um auszusteigen.'],
      rows: [new ActionRowBuilder().addComponents(button(`giveaway:join:${id}`, 'Teilnehmen', 'erfolg', ButtonStyle.Success))],
    });
  }
  if (g.cancelled) return card({ sections: [head, `${em('fehler')} **Gestoppt** ${ts(g.endedAt, 'f')}, es gibt keine Gewinner.`] });
  return card({
    sections: [head, `${em('kalender')} **Beendet** ${ts(g.endedAt ?? g.endsAt, 'f')} · ${em('community')} **${g.entrants.length}** waren dabei\n` +
      (g.won.length ? `**Gewonnen:** ${g.won.map((u) => `<@${u}>`).join(', ')}` : 'Niemand hat teilgenommen, es gibt keine Gewinner.')],
  });
}

async function messageOf(client, g) {
  const channel = await client.channels.fetch(g.channel).catch(() => null);
  return [channel, channel && (await channel.messages.fetch(g.message).catch(() => null))];
}

/** Zieht n Gewinner aus den Teilnehmern, die noch auf dem Server sind und noch nicht gewonnen haben. */
async function draw(guild, g, n) {
  const pool = [];
  for (const u of g.entrants) if (!g.won.includes(u) && (await guild.members.fetch(u).catch(() => null))) pool.push(u);
  const picked = [];
  while (picked.length < n && pool.length) picked.push(pool.splice(randomInt(pool.length), 1)[0]);
  return picked;
}

async function announce(channel, g, picked, again = false) {
  if (!channel) return;
  await channel.send({
    ...card({ sections: [picked.length
      ? `### ${em('erfolg')} ${again ? 'Neu gezogen' : 'Gewonnen'}: ${e(g.prize)}\nGlückwunsch ${picked.map((u) => `<@${u}>`).join(', ')}! Das Team meldet sich bei ${picked.length > 1 ? 'euch' : 'dir'}.`
      : `### ${em('info')} ${e(g.prize)}: keine ${again ? 'weiteren ' : ''}Gewinner\nEs gibt niemanden mehr, der gezogen werden kann.`],
    mentions: { users: picked } }),
    reply: { messageReference: g.message, failIfNotExists: false },
  }).catch(console.error);
}

async function finish(client, id) {
  const g = state.giveaways[id];
  if (!g || g.ended) return;
  g.ended = true; // vor dem Warten setzen: der Timer lost nie doppelt aus
  g.endedAt = Date.now();
  save();
  const [channel, msg] = await messageOf(client, g);
  g.won = channel ? await draw(channel.guild, g, g.winners) : [];
  save();
  await msg?.edit(view(id)).catch(console.error);
  await announce(channel, g, g.won);
}

/** Alle 30 Sekunden aus index.js: abgelaufene Giveaways auslosen. */
export async function finishDue(client) {
  for (const [id, g] of Object.entries(state.giveaways)) if (!g.ended && g.endsAt <= Date.now()) await finish(client, id).catch(console.error);
}

// ---------- Aktionen für /giveaway und das Team-Panel. Rückgabe: { error } oder { ok, ... } ----------
export async function startGiveaway(guild, by, { prize, duration, winners = 1, text = '', minLevel = 0 } = {}) {
  prize = String(prize ?? '').trim();
  text = String(text ?? '').trim();
  winners = Number(winners || 1);
  minLevel = Number(minLevel || 0);
  if (!prize || prize.length > 100) return { error: 'Bitte einen Preis angeben (höchstens 100 Zeichen).' };
  if (text.length > 500) return { error: 'Die Beschreibung darf höchstens 500 Zeichen haben.' };
  if (!Number.isInteger(winners) || winners < 1 || winners > 20) return { error: 'Gewinner: 1 bis 20.' };
  if (!Number.isInteger(minLevel) || minLevel < 0 || minLevel > 100) return { error: 'Mindest-Level: 0 bis 100.' };
  const ms = parseDuration(duration);
  if (!ms) return { error: `Die Dauer verstehe ich nicht. Beispiele: 30m, 2h, 1d, 1d12h. Mindestens 1 Minute, höchstens ${MAX_DAYS} Tage.` };
  const channel = guild.channels.cache.get(state.channels.giveaways);
  if (!channel) return { error: 'Den Kanal #giveaways gibt es noch nicht. Bitte erst /server update ausführen.' };
  const id = Date.now().toString(36);
  state.giveaways[id] = { channel: channel.id, prize, text, winners, minLevel, endsAt: Date.now() + ms, by, entrants: [], won: [], ended: false };
  const msg = await channel.send(view(id));
  state.giveaways[id].message = msg.id;
  save();
  return { ok: true, id, channel };
}

export async function endGiveaway(client, id) {
  const g = state.giveaways[id];
  if (!g) return { error: 'Dieses Giveaway gibt es nicht.' };
  if (g.ended) return { error: 'Das Giveaway ist schon beendet. Für neue Gewinner: reroll.' };
  await finish(client, id);
  return { ok: true };
}

/** Abbrechen ohne Auslosung, z.B. bei einem Fehler im Preis. */
export async function stopGiveaway(client, id) {
  const g = state.giveaways[id];
  if (!g) return { error: 'Dieses Giveaway gibt es nicht.' };
  if (g.ended) return { error: 'Das Giveaway ist schon beendet.' };
  Object.assign(g, { ended: true, cancelled: true, endedAt: Date.now() });
  save();
  const [, msg] = await messageOf(client, g);
  await msg?.edit(view(id)).catch(console.error);
  return { ok: true };
}

/** Ersatz, z.B. wenn sich jemand nicht meldet. Wer schon gewonnen hat, wird nicht nochmal gezogen. */
export async function rerollGiveaway(client, id, n = 1) {
  const g = state.giveaways[id];
  n = Number(n || 1);
  if (!g) return { error: 'Dieses Giveaway gibt es nicht.' };
  if (g.cancelled) return { error: 'Das Giveaway wurde gestoppt, da gibt es nichts zu ziehen.' };
  if (!g.ended) return { error: 'Das Giveaway läuft noch. Erst beenden, dann neu ziehen.' };
  if (!Number.isInteger(n) || n < 1 || n > 20) return { error: 'Anzahl: 1 bis 20.' };
  const [channel, msg] = await messageOf(client, g);
  const picked = channel ? await draw(channel.guild, g, n) : [];
  if (!picked.length) return { error: 'Es ist niemand mehr übrig, der gezogen werden kann.' };
  g.won.push(...picked);
  save();
  await msg?.edit(view(id)).catch(console.error);
  await announce(channel, g, picked, true);
  return { ok: true, picked };
}

export async function giveawayCommand(i) {
  if (!canGiveaway(i.member)) return i.reply(ephemeral(`${em('schloss')} Giveaways verwalten Founder, Discord Manager, Management und Social Media Leitung.`));
  const sub = i.options.getSubcommand();
  const id = i.options.getString('giveaway');
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const r = sub === 'start'
    ? await startGiveaway(i.guild, i.user.id, { prize: i.options.getString('preis'), duration: i.options.getString('dauer'),
      winners: i.options.getInteger('gewinner'), text: i.options.getString('beschreibung'), minLevel: i.options.getInteger('mindestlevel') })
    : sub === 'beenden' ? await endGiveaway(i.client, id)
      : sub === 'stoppen' ? await stopGiveaway(i.client, id)
        : await rerollGiveaway(i.client, id, i.options.getInteger('anzahl'));
  if (r.error) return i.editReply(`${em('info')} ${r.error}`);
  const done = { start: () => `Giveaway läuft in ${r.channel}, Auslosung ${ts(state.giveaways[r.id].endsAt, 'R')}.`, beenden: () => 'Ausgelost.',
    stoppen: () => 'Giveaway gestoppt, niemand wurde gezogen.', nachziehen: () => `Neu gezogen: ${r.picked.map((u) => `<@${u}>`).join(', ')}` };
  return i.editReply(`${em('erfolg')} ${done[sub]()}`);
}

/** Team-Panel (/api/giveaways): [Status, Antwort]. */
export async function giveawayApi(method, id, action, body, guild, me) {
  if (!canGiveaway(me)) return [403, { error: 'Giveaways verwalten Founder, Discord Manager, Management und Social Media Leitung.' }];
  if (method === 'GET' && !id) {
    const list = Object.entries(state.giveaways).map(([gid, g]) => ({
      id: gid, prize: g.prize, text: g.text, winners: g.winners, minLevel: g.minLevel ?? 0, endsAt: g.endsAt, endedAt: g.endedAt ?? null,
      ended: g.ended, cancelled: !!g.cancelled, entrants: g.entrants.length,
      won: g.won.map((u) => guild.members.cache.get(u)?.displayName ?? 'Unbekannt'),
      url: g.message ? `https://discord.com/channels/${guild.id}/${g.channel}/${g.message}` : null,
    })).sort((a, b) => Number(a.ended) - Number(b.ended) || b.endsAt - a.endsAt);
    return [200, { channel: !!state.channels.giveaways, list }];
  }
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  const r = !id ? await startGiveaway(guild, me.id, body)
    : action === 'end' ? await endGiveaway(guild.client, id)
      : action === 'stop' ? await stopGiveaway(guild.client, id)
        : await rerollGiveaway(guild.client, id, body.count);
  return r.error ? [400, { error: r.error }] : [200, { ok: true }];
}

/** Auswahlliste für /giveaway beenden und stoppen (laufende) und nachziehen (beendete, nicht gestoppte). */
export async function giveawayAutocomplete(i) {
  const ended = i.options.getSubcommand() === 'nachziehen';
  const q = i.options.getFocused().toLowerCase();
  const list = Object.entries(state.giveaways).filter(([, g]) => g.ended === ended && !g.cancelled && g.prize.toLowerCase().includes(q))
    .sort(([, a], [, b]) => b.endsAt - a.endsAt).slice(0, 25)
    .map(([id, g]) => ({ name: `${g.prize} (${new Date(g.endsAt).toLocaleDateString('de-DE')}, ${g.entrants.length} dabei)`.slice(0, 100), value: id }));
  return i.respond(list);
}

export async function giveawayJoin(i, id) {
  const g = state.giveaways[id];
  if (!g || g.ended) return i.reply(ephemeral(`${em('info')} Dieses Giveaway ist schon vorbei.`));
  const inIt = g.entrants.includes(i.user.id);
  const level = levelOf(state.levels?.[i.user.id]?.xp ?? 0).level;
  if (!inIt && level < (g.minLevel ?? 0)) return i.reply(ephemeral(`${em('schloss')} Mitmachen ab Level ${g.minLevel}. Du bist Level ${level}, XP gibt es fürs Schreiben auf dem Server. Deinen Stand zeigt /level.`));
  g.entrants = inIt ? g.entrants.filter((u) => u !== i.user.id) : [...g.entrants, i.user.id];
  save();
  await i.update(view(id)); // Teilnehmerzahl sofort aktualisieren
  return i.followUp(ephemeral(inIt ? `${em('info')} Du bist ausgestiegen. Nochmal drücken, um wieder mitzumachen.` : `${em('erfolg')} Du bist dabei. Viel Glück!`));
}
