// Ankündigung und Changelog im Ayvo-Design. Gemeinsam für /ankuendigung, /changelog und den Reiter Updates im Team-Panel.
import { ChannelType } from 'discord.js';
import { card, em, save, state } from './ui.js';

state.changelogs ??= []; // zuletzt veröffentlichte Updates fürs Team-Panel: { version, url, by, at }

export const CL = [['new', 'Neu', 'neu'], ['improved', 'Verbessert', 'verbessert'], ['fixed', 'Behoben', 'behoben'], ['removed', 'Entfernt', 'entfernt']];

// Discord ersetzt :name: in Modals und Webtext nicht, daher eigene Emojis im Text selbst auflösen.
export const withEmojis = (s) => s.replace(/(?<!<):(ayvo(?:_[a-z]+)?):/g, (m, n) => (state.emojis[n] ? `<:${n}:${state.emojis[n]}>` : m));

export const footer = (byName) => `${byName} · Ayvo Team · <t:${Math.floor(Date.now() / 1000)}:D>`;

// Passendes Ayvo-Emoji je Punkt: das erste Stichwort, das passt, sonst das Emoji des Bereichs (Neu, Behoben ...).
// Steht schon ein Emoji vorn (:ayvo_licht: oder ein Discord-Emoji), bleibt es. Das Team-Panel nutzt dieselbe Liste für die Vorschau.
export const POINT_EMOJIS = [
  ['licht', 'licht|lampe|beleuchtung|helligkeit'],
  ['temperatur', 'temperatur|heizung|klima|thermostat'],
  ['wlan', 'wlan|wifi|netzwerk|verbindung|offline'],
  ['schloss', 'login|anmeld|passwort|konto|zugang'],
  ['sicherheit', 'sicherheit|schutz|verschlüssel|datenschutz'],
  ['automation', 'automation|automatisier|szene|zeitplan|routine'],
  ['mikrofon', 'sprache|mikrofon|sprachsteuer'],
  ['kalender', 'kalender|termin|datum'],
  ['chip', 'leistung|performance|schneller|speicher|akku'],
  ['bug', 'absturz|abstürz|crash|bug'],
  ['display', 'display|bildschirm|dashboard|kachel|oberfläche|design|ansicht|layout'],
  ['einstellungen', 'einstellung|option|konfig'],
  ['beta', 'beta'],
  ['support', 'support|ticket|hilfe'],
  ['link', 'link|integration|verknüpf'],
  ['community', 'community|discord|server'],
  ['bald', 'bald|geplant|demnächst'],
];
const LEADING_EMOJI = /^(<a?:\w+:\d+>|:ayvo(_[a-z]+)?:)/;
export const pointEmoji = (line, fallback) => (POINT_EMOJIS.find(([, p]) => new RegExp(p, 'i').test(line)) ?? [fallback])[0];

/** Karte für ein Update. fields: { version, new, improved, fixed, removed } (je ein Punkt pro Zeile). Null, wenn kein Punkt drinsteht.
 *  header: Grafik oben, je nach Kanal (z.B. ankuendigung in #ankündigungen). */
export function changelogCard(fields, byName, header = 'changelog') {
  const sections = CL.map(([id, label, icon]) => {
    const lines = String(fields[id] ?? '').split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
    const point = (l) => (LEADING_EMOJI.test(l) ? withEmojis(l) : `${em(pointEmoji(l, icon))} ${withEmojis(l)}`.trim());
    return lines.length && `### ${em(icon)} ${label}\n${lines.map((l) => `- ${point(l)}`).join('\n')}`;
  }).filter(Boolean);
  if (!sections.length) return null;
  return card({ header, sections: [`## ${em('version')} Ayvo ${fields.version}`, ...sections], footer: footer(byName) });
}
const HEADERS_BY_CHANNEL = { news: 'ankuendigung', teamNews: 'team' }; // sonst die Changelog-Grafik

/** Postet in den Kanal (mit Rollen-Ping, falls pingKey) und veröffentlicht in Ankündigungskanälen für folgende Server. */
export async function publish(guild, channelKey, payload, pingKey) {
  const channel = guild.channels.cache.get(state.channels[channelKey]);
  if (!channel) throw Object.assign(new Error('Den Kanal gibt es noch nicht, bitte /server update ausführen.'), { status: 409 });
  if (pingKey && state.roles[pingKey]) {
    payload.components[0].addTextDisplayComponents((t) => t.setContent(`<@&${state.roles[pingKey]}>`));
    payload.allowedMentions.roles = [state.roles[pingKey]];
  }
  const msg = await channel.send(payload);
  if (channel.type === ChannelType.GuildAnnouncement) await msg.crosspost().catch(console.error);
  return msg;
}

/** Update in #updates veröffentlichen und für die Liste im Panel merken. */
// Kanäle, in die ein Update im Team-Panel gehen darf: [Schlüssel, Name]
export const UPDATE_TARGETS = [['changelog', 'updates'], ['news', 'ankündigungen'], ['betaNews', 'beta-infos'], ['general', 'allgemein'], ['teamNews', 'team-news']];

/** Update in einen oder mehrere Kanäle posten (Ping nur im ersten) und für die Liste im Panel merken. Rückgabe: erste Nachricht. */
export async function postChangelog(guild, fields, byName, ping, targets = ['changelog']) {
  if (!changelogCard(fields, byName)) return null;
  const msgs = [];
  for (const [n, key] of targets.entries()) msgs.push(await publish(guild, key, changelogCard(fields, byName, HEADERS_BY_CHANNEL[key]), n === 0 && ping && 'pingUpdates'));
  state.changelogs = [{ version: fields.version, url: msgs[0].url, channels: msgs.map((m) => m.channel.name), by: byName, at: Date.now(),
    fields: Object.fromEntries(['new', 'improved', 'fixed', 'removed'].map((k) => [k, String(fields[k] ?? '').slice(0, 1500)])) } // Inhalt fürs Beta-Portal
, ...state.changelogs].slice(0, 20);
  save();
  return msgs[0];
}
