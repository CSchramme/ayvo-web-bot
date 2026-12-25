// Ayvo-Demo (die App als eine HTML-Datei, Hosting auf der Adresse DEMO_URL): Zugangscodes für Mitglieder.
// Jede Person bekommt nach dem Discord-Login genau einen Code. Die Demo prüft eigene Codes über einen Hash in ihrer Richtlinie
// (<script id="ayvo-policy">): Der Server setzt beim Ausliefern die Hashes aller vergebenen Codes ein, den Code selbst kennt nur die Person
// (verschlüsselt gespeichert, damit sie ihn nach erneutem Login wieder sehen kann). Die Datei selbst liegt in data/demo/index.html, nicht im Repo.
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { limited, seal, unseal } from './mail.js';
import { canBetaAdmin } from './beta.js';
import { signedNda } from './nda.js';
import { canVault } from './vault.js';
import { card, ephemeral, save, state, webUrl } from './ui.js';

state.demoApp ??= {};
state.demoApp.issued ??= {}; // userId -> { id, at, name, c (verschlüsselter Code), h: { s, n, c } }
const D = state.demoApp;
D.allowed ??= {}; // userId -> { at, by, name }: von Hand freigeschaltet
D.blocked ??= {}; // userId -> true: gesperrt, der Code wirkt nicht mehr
D.revoked ??= []; // Codes, die nach einem Zurücksetzen nicht mehr gelten
D.open ??= false; // true: jedes Mitglied darf einen Code holen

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
    const dead = new Set([...(pol.revoked ?? []), ...D.revoked]);
    for (const [uid, e] of Object.entries(D.issued)) {
      if (D.blocked[uid]) { dead.add(e.id); continue; } // gesperrt: Eintrag weg, Code ungültig
      pol.codes[e.id] = { name: e.name, shots: false, ai: true, hint: '', exp: 'nie', h: e.h };
    }
    pol.revoked = [...dead];
    return `${a}${JSON.stringify(pol).replace(/</g, '\\u003c')}${z}`;
  });
}

/** Darf das Team die Freigaben verwalten? Lead Developer und Management. */
export const canManage = (m) => canVault(m) || canBetaAdmin(m);

/** true = darf einen Code holen, false = noch nicht freigeschaltet, 'blocked' = gesperrt. Frei sind Beta-Tester, von Hand Freigeschaltete und alle, wenn der Zugang offen ist. */
export function eligible(member) {
  if (D.blocked[member.id]) return 'blocked';
  const base = !!(D.open || D.allowed[member.id] || (state.roles?.beta && member.roles.cache.has(state.roles.beta)));
  if (base && !canManage(member) && !signedNda(member.id)) return 'nda'; // ohne Geheimhaltungsvereinbarung keine Demo (außer Team)
  return base;
}

/** Darf diese Person die Geheimhaltungsvereinbarung bestätigen? Ausgeloste, Beta-Tester und von Hand Freigeschaltete. */
export const ndaInvited = (member) => state.betaApps?.[member.id]?.status === 'ausgelost' || !!(state.roles?.beta && member.roles.cache.has(state.roles.beta)) || !!D.allowed[member.id];

const peopleOf = (guild) => {
  const rows = new Map();
  const add = (id, p) => rows.set(id, { ...(rows.get(id) ?? { id, source: 'manuell' }), ...p });
  const betaRole = state.roles?.beta && guild.roles.cache.get(state.roles.beta);
  for (const m of betaRole?.members.values() ?? []) if (!m.user.bot) add(m.id, { source: 'beta' });
  for (const [id, a] of Object.entries(D.allowed)) add(id, { allowed: true, name: a.name });
  for (const [id, e] of Object.entries(D.issued)) add(id, { hasCode: true, codeAt: e.at, name: e.name });
  for (const id of Object.keys(D.blocked)) add(id, { blocked: true });
  return [...rows.values()].map((r) => {
    const m = guild.members.cache.get(r.id);
    return { allowed: false, hasCode: false, blocked: false, nda: signedNda(r.id)?.at ?? null, ...r, name: m?.displayName ?? r.name ?? r.id, avatar: m?.displayAvatarURL({ size: 64 }) ?? null };
  }).sort((a, b) => a.blocked - b.blocked || b.hasCode - a.hasCode || a.name.localeCompare(b.name));
};

/** Freigaben für das Team-Panel: Liste, Suche nach Mitgliedern und Aktionen. Gibt [Status, Antwort] zurück. */
export function accessApi(method, body, guild, me) {
  if (!canManage(me)) return [403, { error: 'Die Demo-Freigaben verwalten Lead Developer und Management.' }];
  const view = () => ({ open: D.open, rows: peopleOf(guild), codes: Object.keys(D.issued).length, max: MAX_CODES });
  if (method !== 'POST') return [200, view()];
  const id = String(body?.userId ?? ''), act = body?.action;
  if (act === 'open') { D.open = body.on === true; save(); return [200, view()]; }
  if (act === 'search') {
    const q = String(body.q ?? '').trim().toLowerCase();
    if (q.length < 2) return [200, { people: [] }];
    const people = [...guild.members.cache.values()].filter((m) => !m.user.bot && `${m.displayName} ${m.user.username}`.toLowerCase().includes(q)).slice(0, 8)
      .map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }) }));
    return [200, { people }];
  }
  if (!/^\d{17,20}$/.test(id)) return [400, { error: 'Person fehlt.' }];
  const m = guild.members.cache.get(id);
  if (act === 'allow') { D.allowed[id] = { at: Date.now(), by: me.displayName, name: m?.displayName ?? id }; delete D.blocked[id]; }
  else if (act === 'unallow') delete D.allowed[id];
  else if (act === 'block') D.blocked[id] = true;
  else if (act === 'unblock') delete D.blocked[id];
  else if (act === 'reset') { const e = D.issued[id]; if (e) { D.revoked.push(e.id); delete D.issued[id]; } } // der alte Code gilt nicht mehr, die Person kann einen neuen holen
  else return [400, { error: 'Unbekannte Aktion.' }];
  save();
  return [200, view()];
}

/** Der Code dieser Person: schon vergeben (dann derselbe) oder neu. Gibt [Status, Antwort] zurück. */
export function codeFor(userId, name, { create }, member) {
  if (!KEY) return [503, { error: 'Der Zugang ist gerade nicht verfügbar.' }];
  const el = eligible(member);
  if (el === 'nda') return [403, { locked: true, nda: true, error: 'Bevor du die Demo bekommst, bestätige bitte die Geheimhaltungsvereinbarung. Das dauert zwei Minuten.' }];
  if (el !== true) return [403, { locked: true, error: el === 'blocked' ? 'Dein Zugang wurde gesperrt. Frag beim Team nach.' : 'Die Demo ist noch nicht für dich freigeschaltet. Sie ist für Beta-Tester und ausgewählte Personen. Bewirb dich für die Beta oder warte auf deine Freischaltung.' }];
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
