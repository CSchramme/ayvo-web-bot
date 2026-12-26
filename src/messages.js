// Team-Panel, Bereich Nachrichten: als Bot in einen Kanal schreiben, Bot-Nachrichten nachträglich bearbeiten,
// feste Texte des Bots (z.B. beim Öffnen eines Tickets) und das Handbuch der KI einstellen.
// Nur Founder, Discord Manager und wer "Server verwalten" hat.
import { ChannelType, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { botChannelsOf } from './access.js';
import { OWNER_ID, MANAGER_ID } from './config.js';
import { withEmojis } from './posts.js';
import { manualText } from './triage.js';
import { card, save, state } from './ui.js';

state.texts ??= {};

// Feste Texte. {name} wird beim Senden ersetzt. Leer speichern stellt den Standard wieder her.
export const TEXTS = {
  ticketGreeting: {
    label: 'Ticket: Begrüßung',
    hint: 'Platzhalter: {person} (die Person), {zuständig} (wer sich kümmert: der KI-Assistent, eine Person oder das Team)',
    def: 'Hallo {person}, danke für deine Anfrage. {zuständig}',
  },
  ticketFooter: { label: 'Ticket: Fußzeile', hint: 'Kleine Zeile unten in der Karte', def: 'Schließe das Ticket, sobald dein Anliegen geklärt ist. Teile hier keine Passwörter.' },
};
export const text = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), state.texts[key] || TEXTS[key].def);

export const canMessages = (m) => [OWNER_ID, MANAGER_ID].includes(m.id) || m.permissions.has(PermissionFlagsBits.ManageGuild);
// Freigabe „Als Bot schreiben“ unter Rechte: nur senden, nur in den dort gewählten Kanälen
export const canBotWrite = (m) => canMessages(m) || botChannelsOf(m.id).length > 0;

/** Kanäle, in die der Bot schreiben kann, nach Kategorie sortiert. */
export const botWritable = (guild) => guild.channels.cache.filter((c) => [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(c.type)
  && c.permissionsFor(guild.members.me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]))
  .sort((a, b) => (a.parent?.position ?? -1) - (b.parent?.position ?? -1) || a.position - b.position);

// Texte in einer Karte (Components V2): Textblöcke der Reihe nach, auch in Abschnitten. Buttons und Bilder bleiben, wie sie sind.
const blocksOf = (c, out = []) => {
  if (c.type === 10) out.push(c);
  for (const x of c.components ?? []) blocksOf(x, out);
  return out;
};
const MAX_BLOCK = 4000;

/** /api/messages: [Status, Antwort] */
export async function messagesApi(method, action, body, guild, me) {
  const full = canMessages(me);
  const allowed = botChannelsOf(me.id);
  if (!full && !allowed.length) return [403, { error: 'Nachrichten verwalten nur Founder, Discord Manager und wer „Server verwalten“ hat.' }];
  const writable = () => (full ? botWritable(guild) : botWritable(guild).filter((c) => allowed.includes(c.id)));
  if (method === 'GET' && !full) return [200, { limited: true, channels: writable().map((c) => ({ id: c.id, name: c.name, category: c.parent?.name ?? '' })) }];
  if (method === 'POST' && !full && action !== 'send') return [403, { error: 'Du darfst nur als Bot schreiben, nicht bearbeiten oder Texte ändern.' }];
  if (method === 'GET') {
    return [200, {
      channels: writable().map((c) => ({ id: c.id, name: c.name, category: c.parent?.name ?? '' })),
      texts: Object.entries(TEXTS).map(([key, t]) => ({ key, label: t.label, hint: t.hint, def: t.def, value: state.texts[key] ?? '' })),
      manual: await manualText(), manualCustom: state.aiManual != null,
    }];
  }
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];

  if (action === 'send') {
    const channel = writable().get(String(body.channel));
    const content = String(body.text ?? '').trim();
    if (!channel) return [400, { error: 'Bitte einen Kanal wählen.' }];
    if (!content || content.length > MAX_BLOCK) return [400, { error: `Text leer oder länger als ${MAX_BLOCK} Zeichen.` }];
    // Abschnitte mit einer Zeile aus drei Strichen trennen (wird in der Karte zu einer Linie). Erwähnt niemanden.
    const msg = await channel.send(body.style === 'plain' ? { content: withEmojis(content), allowedMentions: { parse: [] } }
      : card({ sections: content.split(/\n-{3,}\n/).map((s) => withEmojis(s.trim())).filter(Boolean) }));
    return [200, { url: msg.url }];
  }

  // Nachricht laden: Link aus Discord (Rechtsklick, Link kopieren). Nur Nachrichten des Bots lassen sich bearbeiten.
  const m = String(body.link ?? '').match(/channels\/(\d{17,20})\/(\d{17,20})\/(\d{17,20})/);
  if (action === 'load' || action === 'edit') {
    if (!m || m[1] !== guild.id) return [400, { error: 'Bitte einen Nachrichten-Link von diesem Server einfügen.' }];
    const channel = guild.channels.cache.get(m[2]) ?? await guild.channels.fetch(m[2]).catch(() => null);
    const msg = channel?.isTextBased() ? await channel.messages.fetch(m[3]).catch(() => null) : null;
    if (!msg) return [404, { error: 'Nachricht nicht gefunden.' }];
    if (msg.author.id !== guild.client.user.id) return [400, { error: 'Discord erlaubt nur, Nachrichten des Bots zu bearbeiten. Diese ist von jemand anderem.' }];
    const v2 = msg.flags.has(MessageFlags.IsComponentsV2);
    const json = v2 ? msg.components.map((c) => c.toJSON()) : null;
    const blocks = v2 ? json.flatMap((c) => blocksOf(c)) : null;
    if (action === 'load') return [200, { channel: channel.name, url: msg.url, kind: v2 ? 'card' : 'plain', blocks: v2 ? blocks.map((b) => b.content) : [msg.content] }];
    const next = Array.isArray(body.blocks) ? body.blocks.map((s) => String(s ?? '')) : [];
    const count = v2 ? blocks.length : 1;
    if (next.length !== count) return [409, { error: 'Die Nachricht hat sich inzwischen geändert. Bitte neu laden.' }];
    if (next.some((s) => !s.trim() || s.length > MAX_BLOCK)) return [400, { error: `Jeder Textblock braucht Text und höchstens ${MAX_BLOCK} Zeichen.` }];
    if (v2) {
      blocks.forEach((b, n) => { b.content = withEmojis(next[n]); });
      await msg.edit({ components: json, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    } else await msg.edit({ content: withEmojis(next[0]), allowedMentions: { parse: [] } });
    return [200, { url: msg.url }];
  }

  if (action === 'texts') {
    for (const key of Object.keys(TEXTS)) {
      const v = String(body.texts?.[key] ?? '').trim();
      if (v.length > 1000) return [400, { error: `${TEXTS[key].label}: höchstens 1000 Zeichen.` }];
      if (v && v !== TEXTS[key].def) state.texts[key] = v; else delete state.texts[key];
    }
    if (typeof body.manual === 'string') {
      if (body.manual.length > 20_000) return [400, { error: 'Das Handbuch darf höchstens 20 000 Zeichen haben.' }];
      state.aiManual = body.manual.trim() ? body.manual : null; // leer: wieder die Datei vorlagen/handbuch.md
    }
    save();
    return [200, { ok: true }];
  }
  return [404, { error: 'Nicht gefunden' }];
}
