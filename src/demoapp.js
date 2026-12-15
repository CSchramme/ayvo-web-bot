// Ayvo-Demo (die App als eine HTML-Datei, Hosting auf der Adresse DEMO_URL): Zugangscodes für Mitglieder.
// Jede Person bekommt nach dem Discord-Login genau einen Code. Die Demo prüft eigene Codes über einen Hash in ihrer Richtlinie
// (<script id="ayvo-policy">): Der Server setzt beim Ausliefern die Hashes aller vergebenen Codes ein, den Code selbst kennt nur die Person
// (verschlüsselt gespeichert, damit sie ihn nach erneutem Login wieder sehen kann). Die Datei selbst liegt in data/demo/index.html, nicht im Repo.
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { limited, seal, unseal } from './mail.js';
import { canVault } from './vault.js';
import { card, ephemeral, save, state, webUrl } from './ui.js';

state.demoApp ??= {};
state.demoApp.issued ??= {}; // userId -> { id, at, name, c (verschlüsselter Code), h: { s, n, c } }
const D = state.demoApp;

const DIR = new URL('../data/demo/', import.meta.url), FILE = new URL('index.html', DIR);
const secret = process.env.SHOP_SECRET || process.env.VAULT_SECRET || process.env.MAIL_SECRET;
const KEY = secret ? createHash('sha256').update(secret).digest() : null;
const MAX_CODES = Number(process.env.DEMO_CODES_MAX) || 500; // Die Demo prüft alle Hashes nacheinander, deshalb eine Obergrenze
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const POLICY = /(<script type="application\/json" id="ayvo-policy">)([\s\S]*?)(<\/script>)/;

export const hasApp = () => { try { return statSync(FILE).size > 0; } catch { return false; } };
export const appInfo = () => { try { const s = statSync(FILE); return { has: true, size: s.size, at: s.mtimeMs, codes: Object.keys(D.issued).length }; } catch { return { has: false, codes: Object.keys(D.issued).length }; } };

/** Neue Demo-Datei speichern (nur die echte Ayvo-Datei: sie muss die Zugangsprüfung und die Richtlinie enthalten). */
export function saveApp(buf) {
  const text = buf.toString('utf8');
  if (!text.includes('/* Ayvo Zugangscode */') || !POLICY.test(text)) return [400, { error: 'Das ist nicht die Ayvo-Demo-Datei (Zugangsprüfung oder Richtlinie fehlt).' }];
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, buf);
  return [200, appInfo()];
}

/** Die Demo mit allen vergebenen Codes in der Richtlinie. Gibt null zurück, wenn noch keine Datei hochgeladen ist. */
export function demoHtml() {
  let html;
  try { html = readFileSync(FILE, 'utf8'); } catch { return null; }
  return html.replace(POLICY, (_, a, json, z) => {
    let pol; try { pol = JSON.parse(json); } catch { pol = { v: 1, revoked: [], codes: {} }; }
    pol.codes ??= {};
    for (const e of Object.values(D.issued)) pol.codes[e.id] = { name: e.name, shots: false, ai: true, hint: '', exp: 'nie', h: e.h };
    return `${a}${JSON.stringify(pol).replace(/</g, '\\u003c')}${z}`;
  });
}

/** Der Code dieser Person: schon vergeben (dann derselbe) oder neu. Gibt [Status, Antwort] zurück. */
export function codeFor(userId, name, { create }) {
  if (!KEY) return [503, { error: 'Der Zugang ist gerade nicht verfügbar.' }];
  const old = D.issued[userId];
  if (old) { try { return [200, { code: unseal(old.c, KEY), has: true }]; } catch { return [500, { error: 'Dein Code lässt sich nicht lesen. Bitte melde dich beim Team.' }]; } }
  if (!create) return [200, { has: false }];
  if (limited(`demo:${userId}`, 5, 10 * 60_000)) return [429, { error: 'Zu viele Versuche. Bitte warte kurz.' }];
  if (Object.keys(D.issued).length >= MAX_CODES) return [409, { error: 'Alle Plätze sind vergeben. Wir melden uns, wenn neue frei werden.' }];
  const code = Array.from(randomBytes(20), (b) => ALPHABET[b % ALPHABET.length]).join('');
  const salt = randomBytes(16), n = 1000; // 20 Zeichen sind zufällig genug: wenige Runden halten das Prüfen in der Demo schnell
  const h = { s: salt.toString('base64'), n, c: pbkdf2Sync(code, salt, n, 32, 'sha256').toString('base64') };
  D.issued[userId] = { id: randomBytes(6).toString('hex'), at: Date.now(), name: String(name).slice(0, 40), c: seal(code, KEY), h };
  save();
  return [200, { code, has: true, fresh: true }];
}

/** /demozugang: postet in #allgemein die Nachricht mit dem Link zum Code. */
export async function demoCommand(i) {
  if (!canVault(i.member)) return i.reply(ephemeral('Den Demo-Zugang posten nur Founder, Co-Founder, Discord Manager und Management.'));
  const link = webUrl('/zugang');
  const channel = i.guild.channels.cache.get(state.channels.general);
  if (!link || !channel) return i.reply(ephemeral('Der Link geht nicht: Die Website (PUBLIC_URL, DISCORD_CLIENT_SECRET) oder der Kanal #allgemein fehlt.'));
  if (!hasApp()) return i.reply(ephemeral('Die Demo ist noch nicht hochgeladen. Lade die Datei in der Verwaltung hoch, dann geht es.'));
  await channel.send(card({
    sections: ['### Ayvo Demo: Zugang holen\nDie Demo von Ayvo ist bereit. Melde dich mit Discord an und hol dir deinen persönlichen Zugangscode. Jede Person bekommt einen Code. Bitte gib ihn nicht weiter.'],
    rows: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link).setLabel('Zugangscode holen'))],
  }));
  return i.reply(ephemeral(`Die Nachricht ist in ${channel} gepostet.`));
}
