// Gespeicherter Zustand (IDs, Ticket-Zähler) und Bausteine für das Ayvo-Design.
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags, SeparatorSpacingSize,
} from 'discord.js';

export const ACCENT = 0xD4D7DC; // Chrom-Silber aus dem Logo
export const asset = (p) => fileURLToPath(new URL(`../assets/${p}`, import.meta.url));

// ---------- Zustand: data/state.json ----------
const DIR = new URL('../data/', import.meta.url);
const FILE = new URL('state.json', DIR);
export const state = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
for (const k of ['roles', 'channels', 'emojis', 'messages', 'tickets', 'voiceRooms']) state[k] ??= {};
state.ticketCount ??= 0;

export function save() {
  mkdirSync(DIR, { recursive: true });
  const tmp = new URL('state.json.tmp', DIR);
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  for (let n = 0; ; n++) { // atomar: ein Absturz beim Schreiben zerstört die Datei nicht
    try { renameSync(tmp, FILE); return; } catch (e) { // Windows: der Virenscanner hält die Datei manchmal einen Moment fest
      if (n >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

// ---------- Emojis ----------
export const ours = (name) => name === 'ayvo' || name.startsWith('ayvo_');
const full = (n) => (n === 'ayvo' ? n : `ayvo_${n}`);
/** Emoji als Text, z.B. em('neu') -> <:ayvo_neu:123>. Leer, solange /setup noch nicht lief. */
export const em = (n) => (state.emojis[full(n)] ? `<:${full(n)}:${state.emojis[full(n)]}>` : '');

/** Gleicht state.emojis mit dem Server ab: gelöschte Emojis fallen raus, sonst lehnt Discord Nachrichten damit ab. */
export async function syncEmojis(guild) {
  const live = await guild.emojis.fetch();
  for (const [name, id] of Object.entries(state.emojis)) if (!live.has(id)) delete state.emojis[name];
  for (const e of live.values()) if (ours(e.name)) state.emojis[e.name] = e.id;
  save();
}

/** Rollen-IDs und Ping-Text für das Ticket-Team (TICKET_PING in config.js). */
export const teamPing = (keys) => {
  const ids = keys.map((k) => state.roles[k]).filter(Boolean);
  return { ids, text: ids.map((id) => `<@&${id}>`).join(' ') };
};

/** Adresse im Team-Panel, oder null, wenn die Website aus ist. */
export const webUrl = (path) => (process.env.DISCORD_CLIENT_SECRET && process.env.PUBLIC_URL
  ? `${process.env.PUBLIC_URL.replace(/\/$/, '')}${path}` : null);

/** Adresse auf der Gesetz-Seite: eigene Subdomain (GESETZ_URL), sonst im Team-Panel. */
export const gesetzUrl = (path) => (webUrl('') === null ? null : `${(process.env.GESETZ_URL || process.env.PUBLIC_URL).trim().replace(/\/$/, '')}${path}`);

export function button(customId, label, emoji, style = ButtonStyle.Secondary) {
  const b = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
  if (state.emojis[full(emoji)]) b.setEmoji({ id: state.emojis[full(emoji)] });
  return b;
}

/** Knopf mit Link, wahlweise mit Ayvo-Emoji. */
export function linkKnopf(label, url, emoji) {
  const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
  if (emoji && state.emojis[full(emoji)]) b.setEmoji({ id: state.emojis[full(emoji)] });
  return b;
}

// ---------- Karte im Ayvo-Stil (Components V2) ----------
/**
 * header: Name einer Grafik aus assets/headers, sections: Textblöcke (durch Linien getrennt),
 * footer: kleine Zeile, rows: ActionRows mit Buttons, mentions: wer gepingt werden darf.
 */
export function card({ header, sections, footer, rows = [], mentions = {}, attachments = [] }) {
  const c = new ContainerBuilder().setAccentColor(ACCENT);
  const files = [];
  if (header) {
    files.push(new AttachmentBuilder(asset(`headers/${header}.png`), { name: `${header}.png` }));
    c.addMediaGalleryComponents((g) => g.addItems((i) => i.setURL(`attachment://${header}.png`)));
  }
  sections.forEach((s, i) => {
    if (i) c.addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(SeparatorSpacingSize.Large));
    c.addTextDisplayComponents((t) => t.setContent(s));
  });
  for (const a of attachments) { // Dateien (z.B. PDF) als eigener Baustein in der Karte
    files.push(new AttachmentBuilder(Buffer.from(a.data), { name: a.name }));
    c.addFileComponents((f) => f.setURL(`attachment://${a.name}`));
  }
  if (footer) c.addTextDisplayComponents((t) => t.setContent(`-# ${footer}`));
  if (rows.length) c.addActionRowComponents(...rows);
  return { components: [c], files, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [], ...mentions } };
}

/** Panel-Nachricht anlegen oder (bei erneutem /setup) die bestehende aktualisieren. */
export async function upsert(channel, key, payload) {
  const old = state.messages[key] && (await channel.messages.fetch(state.messages[key]).catch(() => null));
  const msg = old ? await old.edit({ ...payload, attachments: [] }) : await channel.send(payload);
  state.messages[key] = msg.id;
}

export const ephemeral = (content) => ({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
