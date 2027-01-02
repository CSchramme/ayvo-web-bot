// Team-Panel: Webserver im selben Prozess wie der Bot. Login über Discord, Zugang nur für Team-Rollen.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PermissionFlagsBits } from 'discord.js';
import { applicationDocs, nextApplyAt, submitApplication } from './apply.js';
import { devTaskOf } from './devtask.js';
import { canGiveaway, giveawayApi } from './giveaway.js';
import { automodApi, canMod } from './automod.js';
import { AREAS, anyGrant, botChannelsOf, granted, setAccess } from './access.js';
import { botWritable, canBotWrite, canMessages, messagesApi } from './messages.js';
import { dateienApi, dateiStueck, geteilteDatei, sendeDatei } from './devdateien.js';
import { faelleApi, MAX_FORMULAR, originalVon } from './faelle.js';
import { wahlenApi } from './wahlen.js';
import { canDriveAdmin, canFile, driveApi, driveUpload, sendFile, sharedFile, storageApi } from './drive.js';
import { canLegal, contactEmail, legalApi, legalUpload, sendLegal, setContactEmail } from './legal.js';
import { isTeam } from './teamdata.js';
import { applicationPdf, ndaPdf } from './pdf.js';
import { vorgeschichte } from './teamakte.js';
import { APPLY_POSITIONS, APPLY_VIBE, APPLY_VIEWERS, ASSIGNABLE, GUILD_ID, MANAGER_ID, OWNER_ID, ROLES, TEAM_KEYS as TEAM, TICKET_TYPES, CONTACTS, DUTIES } from './config.js';
import { CL, POINT_EMOJIS, UPDATE_TARGETS, changelogCard, postChangelog } from './posts.js';
import { runSetup } from './setup.js';
import { adminSetTeamData, requestTeamData, saveTeamData, syncNick, teamDataCsv, teamDataRows, teamDataView } from './teamdata.js';
import { announceLeave, announceTeam, grantable, setTeamRole } from './team.js';
import { awayList, endAway, setAway } from './away.js';
import { ticketId, activeTeam, assign, claim, close, closeRequest, isStaff, mayWrite, openWebThread, ownerLastAt, reply, ticketScope, unclaim, visible, writeHint } from './tickets.js';
import { submit as submitSupport } from './websupport.js';
import { aiReady, ayvoChat, ayvoImage } from './aihub.js';
import { aiApi } from './ayvoai.js';
import { coFounderStatus, discordStats, publicStats } from './discordstats.js';
import { askSetup, forgot, kontoApi, login, loginCode, mustChangeFor, provisionApi, reset, revOf, revOk, tidyLogins } from './konten.js';
import { webSearch } from './aitools.js';
import { asStream, authorize, completeFor, generateImage, hubAdmin, modelList, record, touch } from './aihub.js';
import { speak, speechAdmin, speechInfo } from './speech.js';
import { antragApi } from './antraege.js';
import { MAX_AUFNAHME, stimmeApi } from './stimmen.js';
import { codePaket } from './codepaket.js';
import { attachMeet, createMeeting, endMeeting, meetEnabled, meetUrl, roomInfo, setTeamCheck } from './meet.js';
export { ticketScope };
import { COMMANDS, HELP } from './commands.js';
import { canDev, devApi, isDevLead } from './devboard.js';
import { voiceStats } from './voicetime.js';
import { appApi, appAuth, appStatus, deviceAction, deviceList } from './appdata.js';
import { DAV_METHODS, davHandle } from './dav.js';
import { canDrive, desktopCode, driveOf, takeCode } from './desktop.js';
import { esc, plain, ticketMessages, transcriptHtml, transcriptName } from './transcript.js';
import { draftUpdate } from './triage.js';
import { save, state } from './ui.js';
import { REPORT_STATUS, betaApi, betaReportsForDev } from './betaportal.js';
import { betaAssigned, betaTeamApi, canBetaAdmin, canDecideBeta, hasBetaApps, ndaSigned } from './beta.js';
import { ndaPdf as betaNdaPdf, ndaView, signNda, signedNda } from './nda.js';
import { voiceStatus } from './voice.js';
import { canMail, limited, mailApi, mailFeed, mailRaw, watchMail } from './mail.js';
import { canVault, vaultApi } from './vault.js';
import { canObserve, clearObserve, observeCsv, observeDetail, observeList, observed, trackAngaben, trackAufruf } from './beobachtung.js';
import { adminApi, mollieWebhook, orderStatus, placeOrder, publicCatalog, retryAllowed, startMollie } from './shop.js';
import * as waitlist from './warteliste.js';
import { watchApi } from './watch.js';
import { can as canSite, publicSite, websitesApi } from './websites.js';
import { hint, hintHtml, publicNotes } from './weitere.js';
import { PAGES as TEXT_PAGES, apply as applyTexts, noticeHtml } from './seitentexte.js';
import { DEMO_TEXT, demoOn, setDemo } from './demo.js';
import { accessApi, appInfo, codeFor, demoHtml, ndaInvited, saveApp } from './demoapp.js';

const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000); // SERVER_PORT setzt Pterodactyl
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
// Weitere Adressen, unter denen die Seite ebenfalls läuft (jede mit eigenem Login). Komma-getrennt in WEB_URLS.
// Eigene Subdomains: DEV_URL (Entwickler-Dashboard) und DRIVE_URL (Drive) laufen hier mit, Startseite jeweils der passende Bereich.
// BETA_URL: Beta-Portal für Beta-Tester (eigene Seite und eigener Login, nicht das Team-Panel). MAIL_URL: Webmail (src/mail.js). SHOP_URL: Shop (web/shop.html), PARTNER_URL: Partnerprogramm (web/partner.html), VERWALTUNG_URL: Verwaltung von Shop und Bestellungen (web/verwaltung.html, src/shop.js)
const SUB = Object.fromEntries([['dev', process.env.DEV_URL], ['drive', process.env.DRIVE_URL], ['beta', process.env.BETA_URL], ['mail', process.env.MAIL_URL], ['shop', process.env.SHOP_URL], ['demo', process.env.DEMO_URL], ['meet', process.env.MEET_URL], ['ai', process.env.AI_URL], ['api', process.env.API_URL], ['verwaltung', process.env.VERWALTUNG_URL], ['partner', process.env.PARTNER_URL], ['watch', process.env.WATCH_URL], ['websites', process.env.WEBSITES_URL], ['gesetz', process.env.GESETZ_URL]].filter(([, u]) => u).map(([k, u]) => [k, u.trim().replace(/\/$/, '')]));
const BASES = [...new Set([PUBLIC_URL, ...String(process.env.WEB_URLS ?? '').split(',').map((u) => u.trim().replace(/\/$/, '')).filter(Boolean), ...Object.values(SUB)])];
const HOSTS = new Map(BASES.map((b) => [new URL(b).hostname, b]));
const SECURE = PUBLIC_URL.startsWith('https://');
// Die Hauptdomain ohne team. (z.B. ayvo-home.eu) zeigt die öffentliche Seite, bis es dort eine eigene Produktseite gibt
const APEX = /^team\./.test(new URL(PUBLIC_URL).hostname) ? new URL(PUBLIC_URL).hostname.slice(5) : null;
const SITE_FILES = { '/site.css': 'web/site/site.css', '/site.js': 'web/site/site.js', '/theme.js': 'web/site/theme.js', '/partner.css': 'web/site/partner.css', '/assets/logo.svg': 'assets/site/logo.svg', '/assets/logo-hell.svg': 'assets/site/logo-hell.svg', '/assets/geist.svg': 'assets/site/geist.svg', '/assets/favicon.svg': 'assets/site/favicon.svg' };
const GESETZ_SEITEN = new Set(['/recht', '/aygb', '/aytgb', '/gesetzbuch', '/strafen', '/formulare', '/antraege', '/antragsarchiv', '/einreichen', '/wahlen']);
const APEX_FILES = [...Object.keys(SITE_FILES), '/logo.png', '/favicon.png', '/og.png', '/api/public', '/api/site/inhalte', '/api/community/stats', '/impressum', '/datenschutz', '/agb'];
// Öffentliche Hauptadresse für Suchmaschinen (canonical, Sitemap, Vorschaubild)
const SITE = APEX ? `https://${APEX}` : PUBLIC_URL;
// Ohne SESSION_SECRET gelten Logins nur bis zum nächsten Neustart.
const KEY = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
const DAY = 86_400_000;

// ---------- Sitzung: signiertes Cookie, kein Speicher nötig ----------
const sign = (v) => createHmac('sha256', KEY).update(v).digest('base64url');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** k: Stand der E-Mail-Anmeldung (konten.js). Ändert sich dort das Passwort, gilt die Sitzung nicht mehr. */
export function newSession(userId, now = Date.now(), days = 7, k = undefined) {
  const data = Buffer.from(JSON.stringify({ id: userId, exp: now + days * DAY, k })).toString('base64url');
  return `${data}.${sign(data)}`;
}
export function readSession(raw, now = Date.now()) {
  const [data, mac] = String(raw ?? '').split('.');
  if (!data || !mac || !same(sign(data), mac)) return null;
  const s = JSON.parse(Buffer.from(data, 'base64url'));
  return s.exp > now && (!s.k || revOk(s.id.replace(/^\w+:/, ''), s.k)) ? s : null;
}
const cookies = (req) => Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => {
  const i = c.indexOf('=');
  const v = c.slice(i + 1).trim();
  try { return [c.slice(0, i).trim(), decodeURIComponent(v)]; } catch { return [c.slice(0, i).trim(), v]; } // fremde Cookies der Domain
}));
// __Host-: Cookie gilt nur für genau diese Adresse. So kann eine andere Seite der Domain (z.B. ein Discord-Login
// auf ayvo-home.eu für team.ayvo-home.eu) es weder setzen noch überschreiben. Geht nur mit https.
const PRE = SECURE ? '__Host-' : '';
const C = { session: `${PRE}ayvo_session`, apply: `${PRE}ayvo_apply`, oauth: `${PRE}ayvo_oauth`, beta: `${PRE}ayvo_beta`, code: `${PRE}ayvo_code` };
const cookie = (name, value, maxAgeSec) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE ? '; Secure' : ''}`;

// Ziele der Anmeldung: erstes Zeichen im state, gilt für Discord und E-Mail
const GOALS = { bewerben: 'a', teamdaten: 'd', beta: 'e', mail: 'm', demo: 'v', nda: 'n', meet: 'q', ai: 'i', watch: 'w', websites: 's', konto: 'c', stimme: 'u', gesetz: 'g', dateien: 'f' };
const zielVon = (z) => (typeof z === 'string' && Object.hasOwn(GOALS, z) ? GOALS[z] : 'p'); // nur eigene Einträge, nie „constructor“
/** Cookies nach der Anmeldung. Formulare und eigene Seiten bekommen eine Sitzung, die das Panel nicht öffnet. */
const grant = (goal, id, k) => goal === 'e' ? cookie(C.beta, newSession(`beta:${id}`, Date.now(), 7, k), 30 * 86_400)
  : 'advnqiwsugf'.includes(goal) ? cookie(C.apply, newSession(`apply:${id}`, Date.now(), 7, k), 86_400)
  : cookie(C.session, newSession(id, Date.now(), 7, k), 7 * 86_400);

// ---------- Antworten ----------
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com https://media.discordapp.net; " +
    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
function send(res, status, body) {
  if (status === 502 || status === 504) status = 503; // Cloudflare ersetzt 502 und 504 durch eine eigene Seite, die Begründung käme nie an
  res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function text(res, body, type = 'text/plain') {
  res.writeHead(200, { ...HEADERS, 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'public, max-age=3600' });
  res.end(body);
}
function redirect(res, location) {
  res.writeHead(302, { ...HEADERS, Location: location });
  res.end();
}
const FILES = {
  ...SITE_FILES, // öffentliche Seiten der Hauptdomain (web/site/)
  // Die Adresse selbst ist das Team-Panel. Öffentliches (Mitmachen, Bewerben, Wer macht was) liegt auf eigenen Seiten.
  '/': 'web/index.html', '/erste-schritte': 'web/erste-schritte.html', '/mitmachen': 'web/landing.html', '/landing.css': 'web/landing.css', '/landing.js': 'web/landing.js', '/warteliste': 'web/warteliste.html', '/cookie.js': 'web/cookie.js', '/glass.css': 'web/glass.css', '/cookie.css': 'web/cookie.css',
  '/panel': 'web/index.html', '/app.css': 'web/app.css', '/leiste.css': 'web/leiste.css', '/leiste.js': 'web/leiste.js', '/anmelden.js': 'web/anmelden.js', '/anmelden.css': 'web/anmelden.css', '/app.js': 'web/app.js',
  '/panel/team': 'web/index.html', '/panel/teamdaten': 'web/index.html', '/panel/updates': 'web/index.html', '/panel/entwicklung': 'web/index.html', '/panel/bewerbungen': 'web/index.html', '/panel/giveaways': 'web/index.html', '/panel/automod': 'web/index.html', '/panel/rechte': 'web/index.html', '/panel/akten': 'web/index.html', '/panel/nachrichten': 'web/index.html', '/panel/drive': 'web/index.html', '/panel/speicher': 'web/index.html', '/panel/rechtliches': 'web/index.html', '/panel/app': 'web/index.html', '/panel/beta': 'web/index.html', '/panel/ai': 'web/index.html', // eigene Links je Reiter
  '/bewerben': 'web/apply.html', '/apply.js': 'web/apply.js', '/bewerbung.png': 'assets/headers/bewerbung.png',
  '/teamdaten': 'web/teamdata.html', '/teamdata.js': 'web/teamdata.js', '/stimme': 'web/stimme.html', '/stimme.js': 'web/stimme.js', '/stimme.css': 'web/stimme.css', '/recht': 'web/gesetz.html', '/aygb': 'web/gesetz.html', '/aytgb': 'web/gesetz.html', '/gesetzbuch': 'web/gesetz.html', // /gesetzbuch: alte Links
  '/strafen': 'web/gesetz.html', '/formulare': 'web/gesetz.html', '/antraege': 'web/gesetz.html', '/antragsarchiv': 'web/gesetz.html', '/einreichen': 'web/gesetz.html', '/wahlen': 'web/gesetz.html', '/dateien': 'web/dateien.html', '/dateien.js': 'web/dateien.js', '/dateien.css': 'web/dateien.css', '/gesetz.js': 'web/gesetz.js', '/gesetz.css': 'web/gesetz.css', '/wahlen.js': 'web/wahlen.js', '/faelle.js': 'web/faelle.js', '/team.png': 'assets/headers/team.png',
  '/beta': 'web/beta.html', '/beta.js': 'web/beta.js', '/shop': 'web/shop.html', '/shop.css': 'web/shop.css', '/shop.js': 'web/shop.js', '/shop3d.js': 'web/shop3d.js', '/support': 'web/support.html', '/nda': 'web/nda.html', '/nda.js': 'web/nda.js', '/ai.js': 'web/ai.js', '/ai.css': 'web/ai.css', '/meet.js': 'web/meet.js', '/meet.css': 'web/meet.css', '/meet-worklet.js': 'web/meet-worklet.js', '/zugang': 'web/zugang.html', '/zugang.js': 'web/zugang.js', '/partner': 'web/partner.html', '/websites': 'web/websites.html', '/websites.css': 'web/websites.css', '/websites.js': 'web/websites.js', '/verwaltung': 'web/verwaltung.html', '/verwaltung.css': 'web/verwaltung.css', '/verwaltung.js': 'web/verwaltung.js', '/mail': 'web/mail.html', '/mail.js': 'web/mail.js', '/notify.js': 'web/notify.js', '/impressum': 'web/impressum.html', '/datenschutz': 'web/datenschutz.html', '/agb': 'web/agb.html',
  '/logo.png': 'assets/mark.png', '/ayvo-standard.woff2': 'assets/fonts/ayvo-standard.woff2', '/figtree.woff2': 'assets/fonts/figtree.woff2', '/favicon.png': 'assets/emojis/ayvo.png', '/og.png': 'assets/banner.png',
  '/icon-192.png': 'assets/pwa/icon-192.png', '/icon-512.png': 'assets/pwa/icon-512.png', '/maskable-512.png': 'assets/pwa/maskable-512.png', '/apple-touch-icon.png': 'assets/pwa/apple-touch-icon.png',
};
const SPEECH_PATHS = new Set(['/v1/speech', '/api/v1/speech', '/v1/audio/speech']); // der letzte ist der Pfad der OpenAI-SDKs
const HUB_FILES = new Map([
  ['/docs', 'web/api-docs.html'], ['/docs/', 'web/api-docs.html'],
  ['/api-docs.css', 'web/api-docs.css'], ['/api-docs.js', 'web/api-docs.js'],
  ['/openapi.json', 'web/api-openapi.json'],
  ...['/app.css', '/leiste.css', '/leiste.js', '/assets/logo.svg', '/assets/logo-hell.svg', '/logo.png', '/favicon.png', '/ayvo-standard.woff2', '/figtree.woff2'].map((path) => [path, FILES[path]]),
]);
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// Öffentliche Seiten der Hauptdomain: gemeinsamer Kopf und Fuß aus web/site/, absolute Adressen (die Seiten gibt es auch auf team. und shop.)
export const SITE_PAGES = ['web/landing.html', 'web/warteliste.html', 'web/support.html', 'web/impressum.html', 'web/datenschutz.html', 'web/agb.html', 'web/partner.html'];
export async function sitePage(html) {
  const part = (name) => readFile(fileURLToPath(new URL(`../web/site/${name}.html`, import.meta.url)), 'utf8');
  const values = { KOPF: await part('kopf'), FUSS: await part('fuss'), SITE, HOME: APEX ? `${SITE}/` : '/mitmachen', TEAM: PUBLIC_URL, PARTNER: SUB.partner ? `${SUB.partner}/` : '/partner', SHOP: SUB.shop ?? `${PUBLIC_URL}/shop`, EMAIL: contactEmail() };
  return Object.entries(values).reduce((out, [k, v]) => out.replaceAll(`%${k}%`, () => v), html); // Kopf und Fuß zuerst: sie enthalten selbst Adressen
}
/** Skripte und Stile bekommen ihre Version an die Adresse: Cloudflare merkt sie sich vier Stunden, nach einem Update lief sonst altes Skript mit neuer Seite. */
const versionen = new Map();
export async function mitVersion(html) {
  const pfade = [...new Set([...String(html).matchAll(/(?:src|href)="(\/[\w./-]+\.(?:js|css))"/g)].map((m) => m[1]))].filter((p) => FILES[p]);
  for (const p of pfade) if (!versionen.has(p)) versionen.set(p, createHash('sha256').update(await readFile(fileURLToPath(new URL(`../${FILES[p]}`, import.meta.url)))).digest('hex').slice(0, 10));
  return pfade.reduce((out, p) => out.replaceAll(`="${p}"`, `="${p}?v=${versionen.get(p)}"`), String(html));
}
async function file(res, path) {
  let data = await readFile(fileURLToPath(new URL(`../${path}`, import.meta.url)));
  const page = path.slice(4, -5); // web/landing.html wird landing
  if (SITE_PAGES.includes(path)) data = await sitePage(TEXT_PAGES[page] ? applyTexts(String(data).replaceAll('\r\n', '\n'), page).replace(...(page === 'partner' ? ['</header>\n<main', () => `</header>\n${hintHtml('partner')}<main`] : ['%KOPF%', () => `%KOPF%${noticeHtml()}`])) : String(data));
  if (path === 'web/shop.html' && demoOn()) data = String(data).replace('content="index, follow"', 'content="noindex, nofollow"'); // Entwurf: nicht in Suchmaschinen
  if (extname(path) === '.html') data = await mitVersion(data);
  res.writeHead(200, { ...HEADERS, 'Content-Type': MIME[extname(path)], 'Cache-Control': 'no-cache' });
  res.end(data);
}
/** Rohe Anfrage lesen (Datei-Upload), höchstens max Bytes. */
async function rawBody(req, max) {
  const parts = []; let n = 0;
  for await (const chunk of req) { n += chunk.length; if (n > max) throw Object.assign(new Error('zu groß'), { status: 413 }); parts.push(chunk); }
  return Buffer.concat(parts);
}
const previews = new Map(); // Vorschau je Person, nur im Speicher
async function jsonBody(req, max = 10_000) {
  let raw = '';
  req.setEncoding('utf8'); // sonst zerreißt ein Umlaut, der genau zwischen zwei Paketen liegt
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > max) throw Object.assign(new Error('zu groß'), { status: 413 });
  }
  let body; try { body = JSON.parse(raw || '{}'); } catch { throw Object.assign(new Error('ungültiges JSON'), { status: 400 }); }
  req.beobachtet?.(body); return body;
}

// ---------- Daten fürs Panel ----------

// ---------- Team-Verwaltung ----------
const canServer = (member) => [OWNER_ID, MANAGER_ID].includes(member.id);
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
let members = { at: 0, list: null }; // Mitgliederliste, eine Minute zwischengespeichert
async function allMembers(guild) {
  if (Date.now() - members.at > 60_000) {
    // Braucht im Developer Portal den "Server Members Intent". Ohne ihn: nur Mitglieder, die der Bot schon kennt.
    // shortcut: höchstens 1000 Mitglieder, bei größeren Servern mit `after` weiterblättern.
    const list = await guild.members.list({ limit: 1000 }).catch(() => null);
    members = { at: Date.now(), list: list && [...list.values()] };
  }
  return members;
}
async function teamView(guild, me) {
  const { list } = await allMembers(guild);
  const people = (list ?? [...guild.members.cache.values()]).filter((m) => !m.user.bot);
  const keyOf = Object.fromEntries(ASSIGNABLE.map((k) => [state.roles[k], k]));
  const staffIds = new Set(TEAM.map((k) => state.roles[k]));
  const top = (m) => m.roles.cache.filter((r) => staffIds.has(r.id)).reduce((p, r) => Math.max(p, r.position), 0);
  return {
    membersIntent: !!list,
    canServer: canServer(me),
    canAway: canAway(me),
    away: awayList(),
    voice: voiceStats(guild),
    grantable: grantable(me),
    roles: ROLES.filter((r) => ASSIGNABLE.includes(r.key) && guild.roles.cache.has(state.roles[r.key]))
      .map((r) => ({ key: r.key, name: guild.roles.cache.get(state.roles[r.key]).name, color: hex(r.color), color2: r.color2 ? hex(r.color2) : null, team: TEAM.includes(r.key) })),
    team: people.filter((m) => top(m) > 0).sort((a, b) => top(b) - top(a) || a.displayName.localeCompare(b.displayName)).map((m) => ({
      id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }),
      roles: [...m.roles.cache.values()].filter((r) => keyOf[r.id]).sort((a, b) => b.position - a.position).map((r) => keyOf[r.id]),
    })),
    people: people.map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }) })),
  };
}
const canTeamData = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles);
// Andere ab- und zurückmelden: wie Teamdaten ändern (Founder, Discord Manager, Discord-Administratoren)
const canAway = (m) => canServer(m) || m.permissions.has(PermissionFlagsBits.Administrator);
let setupRunning = false;
const status = (t) => (t.closedAt ? 'closed' : t.claimedBy ? 'claimed' : 'open');
const ticketView = (id, t) => ({
  id, num: t.num, kind: t.type === 'apply' ? 'apply' : 'ticket', type: TICKET_TYPES[t.type]?.label ?? t.type, subject: t.subject ?? '', status: status(t),
  user: { name: t.userName ?? 'Unbekannt', tag: t.userTag ?? '', avatar: t.userAvatar ?? null },
  createdAt: t.createdAt ?? null, claimedByName: t.claimedByName ?? null, bot: !!t.bot && !t.closedAt, closedAt: t.closedAt ?? null, closedByName: t.closedByName ?? null,
});

/** Die Bewerbung zu einem Bewerbungs-Ticket, nur für alle, die #team-bewerbungen sehen. */
/** Darf Bewerbungen sehen: wer #team-bewerbungen sieht, oder steht in APPLY_VIEWERS (gilt auch vor /server update). */
const canApps = (m) => {
  const channel = m.guild.channels.cache.get(state.channels.applications);
  return APPLY_VIEWERS.includes(m.id) || granted(m, 'apps') || (!!channel && m.permissionsIn(channel).has(PermissionFlagsBits.ViewChannel));
};
const canSupport = (m) => isStaff(m) || granted(m, 'support');
const canUpdates = (m) => canTeamData(m) || granted(m, 'updates');
const canPanel = (m) => isStaff(m) || isTeam(m) || canApps(m) || canDev(m) || anyGrant(m); // jeder im Team hat mindestens den Drive
// Bewerbungs-Tickets gehören in den Bereich Bewerbungen, alle anderen in Tickets
// Beta-Gespräche sehen nur die zuständige Person und die Beta-Leitung, sie stehen im Bereich Beta statt bei den Tickets
const ticketOk = (m, t) => t.type === 'beta' ? (t.claimedBy === m.id && isTeam(m)) || canDecideBeta(m) : (t.type === 'apply' && canApps(m)) || (canSupport(m) && visible(ticketScope(m), t));
const canApplyTickets = (m) => ticketOk(m, { type: 'apply' });

/** Benachrichtigungen (Desktop-App und Glocke im Web) seit since (ms): neue Tickets, Antworten in eigenen Tickets, Bewerbungen,
 *  Entwickler-Aufgaben (neu oder dir zugewiesen), Beta-Meldungen und neue Mails. area: welcher Bereich der App, path: wohin dort. */
export function desktopFeed(m, since) {
  const out = [];
  const add = (key, at, title, body, area, path) => { if (at > since) out.push({ key, at, title, body: String(body ?? '').slice(0, 140), area, path }); };
  if (isTeam(m) || canDecideBeta(m)) for (const [id, name, at] of betaAssigned(m)) add(`z${id}:${at}`, at, 'Beta-Bewerbung ist dir zugeteilt', name, 'team', '/panel/beta');
  for (const [id, t] of Object.entries(state.tickets)) {
    if (t.type === 'apply' || !ticketOk(m, t)) continue;
    if (t.type === 'beta') {
      if (t.claimedBy === m.id && !t.closedAt) add(`r${id}:${ownerLastAt(id)}`, ownerLastAt(id), `${t.userName} hat geschrieben`, 'Beta-Gespräch', 'team', '/panel/beta');
      continue;
    }
    if (!t.bot) add(`t${id}`, t.teamAt ?? t.createdAt ?? 0, `Neues Ticket #${t.num}`, t.subject ?? TICKET_TYPES[t.type]?.label, 'team', `/ticket/${t.num}`);
    if (t.claimedBy === m.id && !t.closedAt) add(`r${id}:${ownerLastAt(id)}`, ownerLastAt(id), `Neue Antwort in Ticket #${t.num}`, t.subject, 'team', `/ticket/${t.num}`);
  }
  if (canApps(m)) for (const d of Object.values(applicationDocs())) add(`a${d.num}`, d.at, 'Neue Bewerbung', `${d.name}, ${d.position}`, 'team', '/panel/bewerbungen');
  if (canDev(m)) {
    for (const [n, t] of Object.entries(state.tasks)) {
      if (t.by === m.id) continue;
      const mine = t.assignedAt?.[m.id] ?? 0;
      if (mine > since) add(`d${n}:${mine}`, mine, `Aufgabe #${n} ist dir zugewiesen`, t.title, 'dev', '');
      else if (!(t.assignees.length === 1 && t.assignees[0] === t.by)) add(`d${n}`, t.createdAt, `Neue Aufgabe #${n}`, t.title, 'dev', ''); // „Ich arbeite gerade an …“ nicht melden
    }
    for (const [n, r] of Object.entries(state.betaReports)) add(`b${n}`, r.at, r.kind === 'bug' ? 'Neuer Fehler aus der Beta' : 'Neue Idee aus der Beta', r.title, 'dev', '');
  }
  for (const i of mailFeed(m, since)) add(i.key, i.at, i.title, i.body, 'mail', `${SUB.mail ? '/' : '/mail'}?${i.q}`);
  return out.sort((a, b) => b.at - a.at).slice(0, 50);
}

function ticketApplication(id, me) {
  if (!canApps(me)) return null;
  const a = Object.values(applicationDocs()).find((x) => x.thread === id);
  if (!a) return null;
  const { num, name, age, position, hours, github, vibe, about, experience, motivation, status } = a;
  return { num, name, age, position, hours, github: github || null, vibe: vibe || null, about, experience, motivation, status, vorgeschichte: vorgeschichte(a.userId), task: devTaskOf(a.thread) };
}

/** Wen man in einer Panel-Antwort markieren kann: zuerst wer im Ticket ist (Ersteller zuerst), dann das übrige Team. */
async function mentionable(guild, thread, t) {
  const inThread = thread ? [...(await thread.members.fetch().catch(() => new Map())).keys()] : [];
  const ids = [...new Set([t.user, ...inThread, ...guild.members.cache.filter((m) => isStaff(m)).keys()])];
  return ids.map((uid) => guild.members.cache.get(uid)).filter((m) => m && !m.user.bot)
    .map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username, inTicket: m.id === t.user || inThread.includes(m.id) }));
}

async function ticketDetail(client, id, me) {
  const thread = await client.channels.fetch(id).catch(() => null);
  const msgs = await ticketMessages(thread, id);
  return {
    ...ticketView(id, state.tickets[id]),
    details: state.tickets[id].details ?? '',
    writeHint: mayWrite(state.tickets[id], me) ? null : writeHint(state.tickets[id]), // steht statt des Antwortfelds
    application: ticketApplication(id, me),
    // Zuweisen geht nur an Teammitglieder, die in den letzten 30 Minuten geschrieben haben
    active: (await activeTeam(client.guilds.cache.get(GUILD_ID), state.tickets[id])).map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }) })),
    people: await mentionable(client.guilds.cache.get(GUILD_ID), thread, state.tickets[id]),
    url: thread ? `https://discord.com/channels/${GUILD_ID}/${id}` : null, // fertige Tickets löscht der Bot in Discord
    messages: msgs.map((m) => ({
      id: m.id,
      at: m.createdTimestamp,
      author: { name: m.member?.displayName ?? m.author.displayName, avatar: m.author.displayAvatarURL({ size: 64 }), bot: m.author.bot },
      text: plain(m),
      attachments: m.attachments.map((a) => ({ name: a.name, url: a.url, image: !!a.contentType?.startsWith('image/') })),
    })),
  };
}

function overview(guild, me) {
  const all = Object.entries(state.tickets).filter(([, t]) => t.type !== 'beta' && ticketOk(me, t)).map(([id, t]) => ticketView(id, t)).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const tickets = all.filter((t) => t.kind === 'ticket'); // Zahlen oben nur für Tickets, Bewerbungen zählen nicht mit
  const today = new Date().setHours(0, 0, 0, 0);
  return {
    stats: {
      open: tickets.filter((t) => t.status === 'open').length,
      claimed: tickets.filter((t) => t.status === 'claimed').length,
      closedToday: tickets.filter((t) => t.closedAt >= today).length,
      total: tickets.length,
    },
    tickets: all,
    voice: voiceStatus(guild),
  };
}

// ---------- Formulare für Mitglieder (Bewerbung, Teamdaten). Eigene Sitzung, die nie das Panel öffnet ----------
async function memberOf(req, guild) {
  const s = readSession(cookies(req)[C.apply]);
  const id = typeof s?.id === 'string' && s.id.startsWith('apply:') ? s.id.slice(6) : null;
  return id && (await guild.members.fetch(id).catch(() => null));
}

async function teamDataApi(req, res, guild) {
  const member = await memberOf(req, guild);
  if (!member) return send(res, 401, { error: 'Bitte melde dich mit Discord an.' });
  if (req.method === 'GET') return send(res, 200, teamDataView(member));
  if (req.method !== 'POST') return send(res, 405, { error: 'Nicht erlaubt' });
  if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
  const err = saveTeamData(member, await jsonBody(req));
  if (!err) syncNick(member).catch(console.error);
  return err ? send(res, 400, { error: err }) : send(res, 200, { ok: true });
}

/** Eigene Stimme aufnehmen (Seite /stimme). Die Aufnahme kommt als Rohdaten, die Kopfzeile mit der Zustimmung verhindert auch Anfragen von fremden Seiten. */
async function stimmeAnfrage(req, res, path, guild) {
  const member = await memberOf(req, guild);
  if (!member) return send(res, 401, { error: 'Bitte melde dich an.' });
  let body = null;
  if (req.method === 'POST') {
    if (limited(`stimme:${member.id}`, 20, 600_000)) return send(res, 429, { error: 'Das waren viele Versuche. Bitte warte ein paar Minuten.' });
    if (path === '/probe') { if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' }); body = await jsonBody(req, 2000); }
    else if (!req.headers['x-zustimmung']) return send(res, 400, { error: 'Bitte stimme zuerst zu.' });
    else body = await rawBody(req, MAX_AUFNAHME);
  }
  const [code, out] = await stimmeApi(member, req.method, path, body, req.headers['x-zustimmung']);
  if (!Buffer.isBuffer(out)) return send(res, code, out);
  res.writeHead(code, { ...HEADERS, 'Content-Type': 'audio/mpeg', 'Content-Length': out.length, 'Cache-Control': 'no-store' });
  res.end(out);
}

/** Gesetzbuch, Anträge und Archiv: gilt mit der Anmeldung fürs Panel oder für die Formulare. */
async function antragAnfrage(req, res, path, guild, start) {
  let m = null;
  for (const id of sessionIds(req)) if (/^\d+$/.test(id)) m ??= await guild.members.fetch(id).catch(() => null);
  if (!m) return send(res, 401, { error: 'Bitte melde dich mit Discord an.' });
  let body = null, hochladen = null;
  if (req.method === 'POST' && path === '/api/faelle') { // ausgefülltes Formular, roh im Body. Eigener Kopf statt Formulardaten: fremde Seiten können ihn nicht mitschicken
    if (!req.headers['x-datei']) return send(res, 400, { error: 'Dateiname fehlt.' });
    if (limited(`fall:${m.id}`, 20, 3_600_000)) return send(res, 429, { error: 'Das waren viele Formulare. Bitte warte eine Stunde.' });
    if (Number(req.headers['content-length']) > MAX_FORMULAR) return send(res, 413, { error: 'Das Formular darf höchstens 10 MB groß sein.' });
    const ja = (k) => (req.headers[k] ? req.headers[k] === 'ja' : undefined); let dateiname = 'Formular'; try { dateiname = decodeURIComponent(String(req.headers['x-datei'])); } catch { /* Name bleibt allgemein */ }
    hochladen = { daten: await rawBody(req, MAX_FORMULAR), dateiname, ki: ja('x-ki'), kiVertraulich: ja('x-ki-vertraulich'), formular: req.headers['x-formular'] };
  } else if (req.method === 'POST') {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    if (limited(`antrag:${m.id}`, 60, 600_000)) return send(res, 429, { error: 'Das waren viele Anfragen. Bitte warte ein paar Minuten.' });
    body = await jsonBody(req, 20_000);
  }
  const team = ['/api/antraege', '/api/strafen/register', '/api/strafen/aussprechen'].includes(path) && req.method === 'GET' ? (await allMembers(guild)).list ?? [...guild.members.cache.values()] : [];
  let [code, out] = path.startsWith('/api/faelle') ? await faelleApi(m, req.method, path, body, hochladen) : path.startsWith('/api/wahlen') ? await wahlenApi(m, req.method, path, body) : await antragApi(m, req.method, path, body, team);
  if (out.original?.id) out = await originalVon(out.original);
  if (out.datei instanceof Uint8Array) { // Original ansehen: Typ kommt aus der Prüfung beim Hochladen, nie vom Dateinamen
    res.writeHead(200, { ...HEADERS, 'Content-Type': out.typ, 'Content-Length': out.datei.length, 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(out.name)}` });
    return res.end(out.datei);
  }
  if (path === '/api/gesetzbuch' && code === 200) out.start = start;
  if (!out.pdf) return send(res, code, out);
  res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/pdf', 'Content-Length': out.pdf.length, 'Content-Disposition': `attachment; filename="${out.name}"`, 'Cache-Control': 'no-store' });
  res.end(Buffer.from(out.pdf));
}

/** Dateien der Entwicklung (src/devdateien.js): dieselbe Anmeldung wie Panel und Formulare. */
async function dateienAnfrage(req, res, path, guild) {
  let m = null;
  for (const id of sessionIds(req)) if (/^\d+$/.test(id)) m ??= await guild.members.fetch(id).catch(() => null);
  if (!m) return send(res, 401, { error: 'Bitte melde dich mit Discord an.' });
  if (path === '/api/dateien/hochladen') {
    if (req.method !== 'POST' || !req.headers['x-total']) return send(res, 400, { error: 'Datei fehlt.' }); // eigener Kopf: fremde Seiten können nichts hochladen
    return send(res, ...(await dateiStueck(req, m, guild)));
  }
  let body = null;
  if (req.method === 'POST') {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    if (limited(`dateien:${m.id}`, 120, 600_000)) return send(res, 429, { error: 'Das waren viele Anfragen. Bitte warte ein paar Minuten.' });
    body = await jsonBody(req, 4000);
  }
  const [code, out] = await dateienApi(m, guild, req.method, path, body);
  return out.senden ? sendeDatei(res, HEADERS, out.senden) : send(res, code, out);
}

async function applyApi(req, res, path, guild) {
  const member = await memberOf(req, guild);
  if (!member) return send(res, 401, { error: 'Bitte melde dich mit Discord an.' });
  if (req.method === 'GET' && path === '/api/apply/me') {
    return send(res, 200, {
      name: member.displayName, tag: member.user.username, avatar: member.displayAvatarURL({ size: 64 }),
      positions: APPLY_POSITIONS, vibe: APPLY_VIBE, nextAt: nextApplyAt(member.id), open: !!guild.channels.cache.get(state.channels.applications),
    });
  }
  if (req.method !== 'POST' || path !== '/api/apply') return send(res, 405, { error: 'Nicht erlaubt' });
  if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
  const err = await submitApplication(guild, member, await jsonBody(req, 20_000));
  return err ? send(res, 400, { error: err }) : send(res, 200, { ok: true });
}

// ---------- Startseite: dauerhafter Einladungslink ----------
let invite; // pro Prozess einmal prüfen, danach aus dem Speicher
async function inviteUrl(guild) {
  if (invite !== undefined) return invite;
  invite = null;
  try {
    if (guild.vanityURLCode) return (invite = `https://discord.gg/${guild.vanityURLCode}`);
    const codes = await guild.invites.fetch();
    if (!codes.has(state.invite)) {
      const channel = guild.channels.cache.get(state.channels.welcome) ?? guild.channels.cache.get(state.channels.rules);
      state.invite = (await channel.createInvite({ maxAge: 0, maxUses: 0, unique: true, reason: 'Einladung für die Ayvo Website' })).code;
      save();
    }
    invite = `https://discord.gg/${state.invite}`;
  } catch (err) {
    console.error('[web] Einladung:', err.message); // nächster Aufruf versucht es erneut
    invite = undefined;
  }
  return invite ?? null;
}

// ---------- Transkript im Browser: fürs Team (wer das Ticket sehen darf) und für die Person, die es eröffnet hat ----------
const TRANSCRIPT_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src https://cdn.discordapp.com https://media.discordapp.net; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
function plainPage(res, status, text) {
  res.writeHead(status, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}
/** Discord-IDs aus beiden Sitzungen: Panel (Team) und Formular (apply:<id>, z.B. nach dem Login über einen Transkript-Link). */
function sessionIds(req) {
  const jar = cookies(req);
  const apply = readSession(jar[C.apply])?.id;
  return [readSession(jar[C.session])?.id, typeof apply === 'string' && apply.startsWith('apply:') && apply.slice(6)].filter(Boolean);
}

async function transcriptPage(req, res, url, client, guild, id) {
  id = ticketId(id); // mit /reopen in einem neuen Thread fortgesetzt
  const t = state.tickets[id];
  if (!t) return plainPage(res, 404, 'Dieses Ticket gibt es nicht.');
  const ids = sessionIds(req);
  let allowed = ids.includes(t.user);
  for (const uid of ids) {
    const member = !allowed && (await guild.members.fetch(uid).catch(() => null));
    if (member && ticketOk(member, t)) allowed = true;
  }
  if (!allowed) {
    if (url.searchParams.has('fehler')) return plainPage(res, 403, 'Die Anmeldung hat nicht geklappt. Bitte den Link noch einmal öffnen.');
    if (ids.length) return plainPage(res, 403, 'Dieses Transkript kannst du nicht ansehen.');
    return redirect(res, `/auth/login?ziel=transkript&ticket=${id}`);
  }
  const thread = await client.channels.fetch(id).catch(() => null);
  res.writeHead(200, {
    ...HEADERS, 'Content-Security-Policy': TRANSCRIPT_CSP, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex', 'Content-Disposition': `${url.searchParams.has('download') ? 'attachment' : 'inline'}; filename="${transcriptName(t)}"`,
  });
  res.end(transcriptHtml(t, await ticketMessages(thread, id)));
}

// ---------- Bewerbungen im Browser: /bewerbungen (Liste) und /bewerbung/<nr> (eine, ?pdf lädt das PDF) ----------
// Sehen darf, wer #team-bewerbungen sieht: Founder, Discord Manager, Management und Team-Leitungen.
const deDate = (ms) => new Date(ms).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });
const STATUS_TEXT = { offen: 'Offen', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt' };
const teamShell = (title, main) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Ayvo · ${esc(title)}</title><link rel="icon" href="/favicon.png"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/landing.css"><link rel="stylesheet" href="/glass.css"><script src="/landing.js" defer></script><script src="/cookie.js" defer></script></head>
<body class="landing"><header class="topbar"><a class="brand" href="/mitmachen" aria-label="Ayvo Mitmachen"><img src="/logo.png" alt=""><span class="wordmark chrome">AYVO</span></a>
<nav class="nav" aria-label="Bereiche"><a href="/bewerbungen">Bewerbungen</a></nav><a class="btn" href="/"><span data-icon="login"></span>Team-Panel</a></header>
<main class="cmd-page">${main}</main></body></html>`;

function applicationListHtml(list) {
  const row = (a) => `<div><dt><a href="/bewerbung/${a.num}">#${a.num} ${esc(a.name)}</a></dt><dd>${esc(a.position)} · ${a.age} Jahre · eingegangen ${deDate(a.at)}` +
    `${a.decidedAt ? ` · ${STATUS_TEXT[a.status]} von ${esc(a.decidedByName)}` : ''}</dd></div>`;
  const open = list.filter((a) => a.status === 'offen').sort((a, b) => a.at - b.at);
  const done = list.filter((a) => a.status !== 'offen').sort((a, b) => b.decidedAt - a.decidedAt);
  return teamShell('Bewerbungen', `<p class="eyebrow">Team</p><h1>Bewerbungen</h1>
<p class="section-lead">Alle Bewerbungen aus dem Formular. Annehmen und Ablehnen geht über die Buttons in #team-bewerbungen. Nach der Entscheidung bleiben sie 30 Tage hier, das PDF in Discord bleibt.</p>
<section class="cmd-group"><h2>Offen (${open.length})</h2>${open.length ? `<dl class="duties">${open.map(row).join('')}</dl>` : '<p class="muted">Gerade keine offenen Bewerbungen.</p>'}</section>
<section class="cmd-group"><h2>Entschieden (${done.length})</h2>${done.length ? `<dl class="duties">${done.map(row).join('')}</dl>` : '<p class="muted">Noch nichts entschieden.</p>'}</section>`);
}

function applicationHtml(a) {
  const facts = [['Name', a.name], ['Alter', `${a.age} Jahre`], ['Position', a.position], ['Verfügbarkeit', a.hours],
    ...(a.github ? [['GitHub', a.github], ['Vibe Coding', a.vibe], ['Testaufgabe', devTaskOf(a.thread)?.url ?? 'noch nicht abgegeben']] : []), ['Discord', `@${a.tag}`],
    ['Eingegangen', deDate(a.at)], ['Status', `${STATUS_TEXT[a.status]}${a.decidedAt ? ` von ${a.decidedByName}, ${deDate(a.decidedAt)}` : ''}`]];
  const block = (title, text) => (text ? `<section class="cmd-group"><h2>${title}</h2><p class="longtext">${esc(text)}</p></section>` : '');
  return teamShell(`Bewerbung #${a.num}`, `<p class="eyebrow"><a href="/bewerbungen">Alle Bewerbungen</a></p><h1>Bewerbung #${a.num}: ${esc(a.name)}</h1>
<p class="section-lead">${esc(a.position)} · ${STATUS_TEXT[a.status]}</p>
<div class="app-actions"><a class="btn" href="/bewerbung/${a.num}?pdf"><span data-icon="download"></span>PDF herunterladen</a>` +
    (a.thread ? `<a class="btn" href="https://discord.com/channels/${GUILD_ID}/${a.thread}" rel="noopener noreferrer"><span data-icon="message"></span>Ticket in Discord</a>` : '') + `</div>
<dl class="duties">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
${block('Vorgeschichte', vorgeschichte(a.userId))}${block('Über mich', a.about)}${block('Erfahrung', a.experience)}${block('Motivation', a.motivation)}`);
}

async function applicationsPage(req, res, url, guild, num) {
  const ids = sessionIds(req);
  const channel = guild.channels.cache.get(state.channels.applications);
  let allowed = false;
  for (const uid of ids) {
    const m = await guild.members.fetch(uid).catch(() => null);
    if (m && canApps(m)) { allowed = true; break; }
  }
  if (!allowed) {
    if (url.searchParams.has('fehler')) return plainPage(res, 403, 'Die Anmeldung hat nicht geklappt. Bitte den Link noch einmal öffnen.');
    if (ids.length) return plainPage(res, 403, 'Bewerbungen sehen nur Founder, Discord Manager, Management und Team-Leitungen.');
    return redirect(res, `/auth/login?ziel=bewerbungen${num ? `&nr=${num}` : ''}`);
  }
  const docs = applicationDocs();
  const head = { ...HEADERS, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (!num) {
    res.writeHead(200, { ...head, 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(applicationListHtml(Object.values(docs)));
  }
  const a = docs[num];
  if (!a) return plainPage(res, 404, 'Diese Bewerbung ist nicht (mehr) online. Das PDF liegt in #team-bewerbungen.');
  if (url.searchParams.has('pdf')) {
    res.writeHead(200, { ...head, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="Bewerbung-${String(a.num).padStart(4, '0')}.pdf"` });
    return res.end(Buffer.from(await applicationPdf({ ...a, vorgeschichte: vorgeschichte(a.userId) })));
  }
  res.writeHead(200, { ...head, 'Content-Type': 'text/html; charset=utf-8' });
  return res.end(applicationHtml(a));
}

// ---------- /befehle: alle Slash-Befehle mit Erklärung, aus derselben Liste, die der Bot registriert ----------
const OPTION = { 1: 'Unterbefehl', 3: 'Text', 4: 'Zahl', 5: 'Ja/Nein', 6: 'Person', 8: 'Rolle' };
function optionList(options = []) {
  const args = options.filter((o) => o.type !== 1);
  if (!args.length) return '';
  return `<ul class="cmd-opts">${args.map((o) => `<li><code>${esc(o.name)}</code><span class="muted">${OPTION[o.type] ?? ''}${o.required ? '' : ', optional'}</span>` +
    `<p>${esc(o.description)}</p>${o.choices ? `<ul class="cmd-choices">${o.choices.map((c) => `<li>${esc(c.name)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`;
}
/** guild: zeigt bei den Zuständigkeiten auch, wer die Rolle hat (Anzeigenamen aus dem Mitglieder-Cache). */
export function commandsHtml(guild) {
  const byName = Object.fromEntries(COMMANDS.map((c) => [c.name, c.toJSON()]));
  const groups = HELP.map(([title, who, where, texts]) => `<section class="cmd-group" id="${esc(title.toLowerCase())}"><h2>${esc(title)}</h2>` +
    `<p class="cmd-meta"><span data-icon="user"></span>${esc(who)}<span class="sep"></span><span data-icon="pin"></span>${esc(where)}</p>` +
    Object.entries(texts).map(([name, text]) => {
      const c = byName[name];
      const subs = (c.options ?? []).filter((o) => o.type === 1);
      return `<article class="cmd" id="${name}"><h3><code>/${name}</code></h3><p class="cmd-desc">${esc(c.description)}</p><p>${esc(text)}</p>` +
        (subs.length ? subs.map((o) => `<div class="cmd-sub"><h4><code>/${name} ${esc(o.name)}</code></h4><p>${esc(o.description)}</p>${optionList(o.options)}</div>`).join('') : optionList(c.options)) +
        '</article>';
    }).join('') + '</section>').join('');
  const roleName = (k) => ROLES.find((r) => r.key === k)?.name ?? k;
  const people = (k) => [...(guild?.roles.cache.get(state.roles[k])?.members.values() ?? [])].map((m) => m.displayName).join(', ');
  const duties = `<section class="cmd-group" id="zustaendig"><h2>Wer ist wofür zuständig?</h2>` +
    DUTIES.map(([area, list]) => `<h3 class="duty-area">${esc(area)}</h3><dl class="duties">` +
      list.map(([k, text]) => `<div><dt>${esc(roleName(k))}${people(k) ? `<span class="duty-who">${esc(people(k))}</span>` : ''}</dt><dd>${esc(text)}</dd></div>`).join('') + '</dl>').join('') + '</section>' +
    `<section class="cmd-group" id="kontakt"><h2>An wen wende ich mich bei …</h2><dl class="duties">` +
    CONTACTS.map(([q, a]) => `<div><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join('') + '</dl></section>';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ayvo · Wer macht was und Bot-Befehle</title><meta name="description" content="Wer im Ayvo-Team wofür zuständig ist und alle Befehle des Ayvo-Bots.">
<link rel="icon" href="/favicon.png"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/landing.css"><link rel="stylesheet" href="/glass.css"><script src="/landing.js" defer></script><script src="/cookie.js" defer></script></head>
<body class="landing"><header class="topbar"><a class="brand" href="/mitmachen" aria-label="Ayvo Mitmachen"><img src="/logo.png" alt=""><span class="wordmark chrome">AYVO</span></a>
<a class="btn" href="/"><span data-icon="login"></span>Team-Login</a></header>
<main class="cmd-page"><p class="eyebrow">Team und FAQ</p><h1>Wer macht was</h1>
<p class="section-lead">Wer im Ayvo-Team wofür zuständig ist, an wen du dich mit deinem Anliegen wendest und welche Bot-Befehle es gibt.</p>
<nav class="legal-toc" aria-label="Bereiche"><a href="#zustaendig">Zuständig</a><a href="#kontakt">Kontakt</a>${HELP.map(([t]) => `<a href="#${esc(t.toLowerCase())}">${esc(t)}</a>`).join('')}<a href="#fragen">Fragen</a></nav>
${duties}
<h2 class="cmd-title" id="befehle">Bot-Befehle</h2>
<p class="section-lead">Tippe im Discord <code>/</code> und den Namen. Discord zeigt dir nur die Befehle, die du nutzen darfst. Mitglieder brauchen nur /level und /rangliste, im eigenen Ticket /close und danach /reopen: Regeln, Rollen, Support und Teambeschwerde laufen über Buttons in den Kanälen.</p>
${groups}
<section class="cmd-group" id="fragen"><h2>Häufige Fragen</h2>
<article class="cmd"><h3>Ich sehe einen Befehl nicht.</h3><p>Dann fehlt dir das Recht dafür. Team-Befehle zeigt Discord nur dem Team an. /claim, /unclaim, /assign, /add und /close gehen nur im Ticket, /reopen und /call in jedem Kanal.</p></article>
<article class="cmd"><h3>Der Befehl antwortet „nicht verfügbar“.</h3><p>Manche Befehle prüft der Bot zusätzlich, etwa /setup und /server. Melde dich beim Discord Manager.</p></article>
<article class="cmd"><h3>Wo geht das ohne Discord?</h3><p>Tickets, Team-Rollen, Teamdaten und Updates gibt es auch im <a href="/">Team-Panel</a>.</p></article>
</section></main>
<footer class="footer"><div class="brand"><img src="/logo.png" alt=""><span class="wordmark chrome">AYVO</span></div>
<nav class="footer-links" aria-label="Weitere Seiten"><a href="/mitmachen">Mitmachen</a><a href="/bewerben">Bewerben</a><a href="/">Team-Panel</a><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a><a href="/agb">AGB</a></nav></footer></body></html>`;
}

// ---------- Routen ----------
/** Schreibende Anfrage von einer anderen Seite? SameSite-Cookies gelten auch zwischen Subdomains, darum zählt nur genau dieselbe Adresse.
 *  Der Browser setzt beide Kopfzeilen selbst, eine Seite kann sie nicht fälschen. Programme (Desktop-App, Mollie, Drive-Laufwerk) schicken keine. */
export function fremdeSeite(headers, host) {
  const von = headers['sec-fetch-site'];
  if (von) return von !== 'same-origin' && von !== 'none';
  if (!headers.origin) return false;
  try { return new URL(headers.origin).hostname.toLowerCase() !== host; } catch { return true; }
}
export async function handle(req, res, client, guild) {
  let url; try { url = new URL(req.url.replace(/^[/\\]{2,}/, '/'), PUBLIC_URL); } catch { return send(res, 400, { error: 'Diese Adresse ist ungültig.' }); } // „//name“ wäre sonst eine fremde Domain
  const path = url.pathname;

  // Adressen aus PUBLIC_URL und WEB_URLS laufen direkt, jede mit eigenem Discord-Redirect (Cookies gelten je Adresse).
  // Jede andere Domain leitet auf PUBLIC_URL um, team.<domain> als Kurzlink ins Panel.
  // X-Forwarded-Host zuerst: Ein Proxy, der Host umschreibt, löst so keine Endlos-Weiterleitung aus.
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0].trim().replace(/:\d+$/, '').toLowerCase();
  const REDIRECT = `${HOSTS.get(host) ?? PUBLIC_URL}/auth/callback`;
  // Hauptdomain (team.ayvo-home.eu -> ayvo-home.eu, auch www.): zeigt die öffentliche Ayvo-Seite, alles andere geht zum Team
  if (SECURE && APEX && (host === APEX || host === `www.${APEX}`)) {
    if (req.method === 'GET' && path === '/') return file(res, 'web/landing.html');
    if (req.method === 'GET' && path === '/robots.txt') return text(res, `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
    if (req.method === 'GET' && path === '/sitemap.xml') return text(res, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}/</loc></url><url><loc>${SITE}/warteliste</loc></url><url><loc>${SITE}/support</loc></url><url><loc>${SITE}/impressum</loc></url><url><loc>${SITE}/datenschutz</loc></url><url><loc>${SITE}/agb</loc></url></urlset>\n`, 'application/xml');
    if (!(req.method === 'GET' && APEX_FILES.includes(path)) && path !== '/api/warteliste' && path !== '/warteliste' && path !== '/support' && path !== '/api/support' && !path.startsWith('/warteliste/')) return redirect(res, `${PUBLIC_URL}${path}${url.search}`);
  } else if (SECURE && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host) && !HOSTS.has(host)) {
    // 302 statt 301: Browser merken sich die Weiterleitung nicht, falls die Domain später eine eigene Seite bekommt
    res.writeHead(302, { ...HEADERS, Location: `${PUBLIC_URL}${path}${url.search}` });
    return res.end();
  }

  // Weitere Websites aus dem Panel: Hinweis für genau diese Adresse (web/leiste.js) und Meldungen für die Status-Seite (holt die Messung bei GitHub ab)
  if (req.method === 'GET' && path === '/api/site/hinweis') return send(res, 200, hint(host === new URL(PUBLIC_URL).hostname ? 'team' : Object.entries(SUB).find(([, u]) => new URL(u).hostname === host)?.[0]));
  if (req.method === 'GET' && path === '/api/site/meldungen') return send(res, 200, publicNotes());

  // WebDAV (Drive im Explorer): Windows fragt vor der Anmeldung mit OPTIONS, welche Methoden es gibt
  if (req.method === 'OPTIONS') {
    res.writeHead(200, { ...HEADERS, DAV: '1, 2', 'MS-Author-Via': 'DAV', Allow: DAV_METHODS, 'Content-Length': 0 });
    return res.end();
  }

  // Beta-Portal auf eigener Subdomain: die Startseite ist das Portal, nicht das Team-Panel
  const betaHost = SUB.beta && host === new URL(SUB.beta).hostname;
  if (betaHost && req.method === 'GET' && path === '/') return file(res, 'web/beta.html');
  // Webmail auf eigener Subdomain: Startseite ist die Webmail, Login wie im Team-Panel
  const mailHost = SUB.mail && host === new URL(SUB.mail).hostname;
  if (mailHost && req.method === 'GET' && path === '/') return file(res, 'web/mail.html');
  // Shop auf eigener Subdomain: Startseite ist der Shop (kein Login, Warenkorb nur im Browser)
  const shopHost = SUB.shop && host === new URL(SUB.shop).hostname;
  if (shopHost && req.method === 'GET' && path === '/') return file(res, 'web/shop.html');
  // Partnerprogramm auf eigener Subdomain: öffentliche Seite ohne Login
  const partnerHost = SUB.partner && host === new URL(SUB.partner).hostname;
  if (partnerHost && req.method === 'GET' && path === '/') return file(res, 'web/partner.html');
  if (partnerHost && req.method === 'GET' && path === '/robots.txt') return text(res, 'User-agent: *\nAllow: /\n');
  // Verwaltung auf eigener Subdomain: Startseite ist die Verwaltung, Login wie im Team-Panel (Rechte prüft src/shop.js bei jeder Anfrage)
  const verwaltungHost = SUB.verwaltung && host === new URL(SUB.verwaltung).hostname;
  if (verwaltungHost && req.method === 'GET' && path === '/') return file(res, 'web/verwaltung.html');
  // Zentrales Panel für Shop, Website und Marketplace: Login mit Discord, Zugriff pro Person (src/websites.js)
  const websitesHost = SUB.websites && host === new URL(SUB.websites).hostname;
  if (websitesHost && req.method === 'GET' && (path === '/' || path === '/anmeldung')) return file(res, 'web/websites.html');
  // Ayvo-Demo auf eigener Subdomain: nur die Demo-Datei, der Code kommt über die Team-Adresse (/zugang)
  // Gesetz auf eigener Subdomain: Gesetzbuch, Strafen, Formulare und Anträge. Die alten Adressen im Team-Panel gehen dorthin weiter
  const gesetzHost = SUB.gesetz && host === new URL(SUB.gesetz).hostname;
  if (gesetzHost && req.method === 'GET' && path === '/') return file(res, 'web/gesetz.html');
  if (gesetzHost && req.method === 'GET' && path === '/recht') return redirect(res, '/');
  if (SUB.gesetz && !gesetzHost && req.method === 'GET' && GESETZ_SEITEN.has(path)) return redirect(res, `${SUB.gesetz}${path === '/recht' ? '/' : path}${url.search}`);
  const demoHost = SUB.demo && host === new URL(SUB.demo).hostname;
  if (demoHost && req.method === 'GET' && path === '/') {
    const html = demoHtml();
    // Die Demo startet ihren Code aus Textblöcken und eigenen Skripten: eigene, lockerere Regeln, nur für diese Adresse (ohne Anmeldung, ohne Cookies)
    res.writeHead(html ? 200 : 404, { ...HEADERS, 'Content-Security-Policy': "default-src * data: blob:; script-src * 'unsafe-inline' 'unsafe-eval' blob: data:; style-src * 'unsafe-inline'; img-src * data: blob:; connect-src *; worker-src blob:; frame-ancestors 'none'",
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' });
    return res.end(html ?? '<!doctype html><meta charset="utf-8"><title>Ayvo Demo</title><body style="background:#0d0e12;color:#ffffff;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>Die Demo ist noch nicht verfügbar.</p>');
  }
  if (demoHost && path !== '/manifest.webmanifest' && path !== '/favicon.png') return redirect(res, path === '/zugang' ? `${PUBLIC_URL}/zugang` : '/');
  // KI-Hub auf eigener Subdomain: OpenAI-kompatible Schnittstelle für Anwendungen, Anmeldung mit Hub-Schlüssel (src/aihub.js)
  if (SUB.api && host === new URL(SUB.api).hostname) {
    const err = (status, message, code) => send(res, status, { error: { message, type: 'ayvo_hub', code } });
    try {
      if (req.method === 'GET' && path === '/') return send(res, 200, { name: 'Ayvo KI-Hub', chat: '/v1/chat/completions', images: '/v1/images/generations', speech: '/v1/speech', models: '/v1/models', docs: '/docs', openapi: '/openapi.json' });
      if (req.method === 'GET' && HUB_FILES.has(path)) return await file(res, HUB_FILES.get(path));
      if (['GET', 'HEAD'].includes(req.method) && path === '/code/ayvo-code.tgz') { // Ayvo Code installieren: npm install -g <diese Adresse>. Ohne Anmeldung, enthält keine Geheimnisse
        const paket = await codePaket();
        res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/octet-stream', 'Content-Length': paket.length, 'Cache-Control': 'no-cache', ETag: `"${createHash('sha256').update(paket).digest('hex').slice(0, 32)}"` });
        return res.end(req.method === 'HEAD' ? undefined : paket);
      }
      if (req.method === 'OPTIONS' && path.startsWith('/v1/public/')) { res.writeHead(204, { ...HEADERS, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400' }); return res.end(); }
      if (req.method === 'GET' && (path === '/v1/public/stats' || path === '/v1/public/status')) { // ohne Schlüssel, für Websites (gewollt öffentlich: Zahlen und der Status des Co-Founders), höchstens 60 Abrufe pro Minute und Adresse
        const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').pop().trim();
        if (limited(`pub:${ip}`, 60, 60_000)) return err(429, 'Zu viele Anfragen, bitte langsamer.', 'rate_limit');
        const data = path === '/v1/public/status' ? { status: coFounderStatus(client, guild) } : publicStats(await discordStats(client, guild));
        res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${path === '/v1/public/status' ? 10 : 30}`, 'Access-Control-Allow-Origin': '*' });
        return res.end(JSON.stringify(data));
      }
      if (req.method === 'GET' && path === '/v1/discord/stats') { authorize(req.headers.authorization, 'discord'); return send(res, 200, await discordStats(client, guild)); }
      if (SPEECH_PATHS.has(path) && ['GET', 'POST'].includes(req.method)) { // Text sprechen lassen, Haupt- oder Zweitstimme (src/speech.js)
        const rec = authorize(req.headers.authorization, 'speech');
        if (req.method === 'GET') return send(res, 200, speechInfo());
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return err(415, 'Content-Type muss application/json sein.', 'invalid_request');
        const { audio, type, voice, chars } = await speak(await jsonBody(req, 40_000));
        touch(rec);
        res.writeHead(200, { ...HEADERS, 'Content-Type': type, 'Content-Length': audio.length, 'Cache-Control': 'no-store', 'X-Ayvo-Voice': voice, 'X-Ayvo-Characters': chars });
        return res.end(audio);
      }
      if (req.method === 'GET' && path === '/v1/models') { authorize(req.headers.authorization); return send(res, 200, modelList()); }
      if (req.method === 'POST' && (path === '/v1/chat/completions' || path === '/v1/images/generations')) {
        const rec = authorize(req.headers.authorization);
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return err(415, 'Content-Type muss application/json sein.', 'invalid_request');
        const body = await jsonBody(req, 400_000);
        const isChat = path === '/v1/chat/completions';
        const { out, hit } = isChat ? await completeFor(rec, body, webSearch) : { out: await generateImage(body) };
        if (isChat) res.setHeader('X-Ayvo-Cache', hit ? 'HIT' : 'MISS');
        record(rec, out.model, out.usage);
        if (isChat && body.stream) { res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(asStream(out)); }
        return send(res, 200, out);
      }
      return err(404, 'Nicht gefunden.', 'not_found');
    } catch (e) { return err(e.status ?? 500, e.status ? e.message : 'Interner Fehler', e.code ?? (e.status ? 'invalid_request' : 'server_error')); }
  }
  // Ab hier zählt die Anmeldung im Cookie: Was eine andere Seite im Namen des Nutzers abschickt, wird abgelehnt (die API oben arbeitet mit Schlüsseln)
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && fremdeSeite(req.headers, host)) return send(res, 403, { error: 'Diese Anfrage kam von einer anderen Seite und wurde abgelehnt.' });
  // Meet auf eigener Subdomain: Startseite und Räume sind eine Seite (web/meet.html), Gäste brauchen kein Konto
  const meetHost = SUB.meet && host === new URL(SUB.meet).hostname;
  if (meetHost && req.method === 'GET' && (path === '/' || path === '/anmeldung' || /^\/r\/[a-z0-9]{12}$/.test(path))) {
    const data = await readFile(fileURLToPath(new URL('../web/meet.html', import.meta.url)));
    res.writeHead(200, { ...HEADERS, 'Content-Security-Policy': `default-src 'self'; connect-src 'self' wss://${host} ws://${host}; media-src 'self' blob: mediastream:; img-src 'self' data: blob: https://cdn.discordapp.com https://media.discordapp.net; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex', 'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self)' });
    return res.end(await mitVersion(data));
  }
  // Ayvo AI auf eigener Subdomain: eine Seite, Anmeldung mit Discord, Chats und Limits je Person
  const aiHost = SUB.ai && host === new URL(SUB.ai).hostname;
  if (aiHost && req.method === 'GET' && (path === '/' || path === '/anmeldung')) {
    res.writeHead(200, { ...HEADERS, 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com https://media.discordapp.net; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' });
    return res.end(await mitVersion(await readFile(fileURLToPath(new URL('../web/ai.html', import.meta.url)))));
  }
  if ((betaHost || mailHost || shopHost || verwaltungHost || meetHost || aiHost || websitesHost || gesetzHost || (SUB.watch && host === new URL(SUB.watch).hostname)) && /^\/(panel|ticket)(\/|$)/.test(path)) return redirect(res, `${PUBLIC_URL}${path}`); // Team-Panel nur auf der Team-Adresse
  // Web-App (PWA): installierbar vom Handy-Startbildschirm, Name je Adresse (Team, Drive, Entwicklung, Mail, Beta)
  if (req.method === 'GET' && path === '/manifest.webmanifest') {
    const area = Object.entries(SUB).find(([, u]) => new URL(u).hostname === host)?.[0];
    const [name, short] = { dev: ['Ayvo Entwicklung', 'Ayvo Dev'], drive: ['Ayvo Drive', 'Ayvo Drive'], beta: ['Ayvo Beta', 'Ayvo Beta'], mail: ['Ayvo Mail', 'Ayvo Mail'], shop: ['Ayvo Shop', 'Ayvo Shop'], verwaltung: ['Ayvo Verwaltung', 'Ayvo Verwaltung'], watch: ['Ayvo Watch', 'Ayvo Watch'], websites: ['Ayvo Panel', 'Ayvo Panel'], gesetz: ['Ayvo Gesetz', 'Ayvo Gesetz'] }[area] ?? ['Ayvo Team', 'Ayvo Team'];
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(JSON.stringify({
      id: '/', name, short_name: short, start_url: '/', scope: '/', display: 'standalone', lang: 'de', background_color: '#000000', theme_color: '#000000',
      icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    }));
  }
  if (req.method === 'GET' && FILES[path]) return file(res, FILES[path]);
  // Team-Adresse: Panel-Seiten tragen selbst noindex; API und Login sind für Suchmaschinen tabu
  if (req.method === 'GET' && path === '/robots.txt') return text(res, 'User-agent: *\nDisallow: /api/\nDisallow: /auth/\n');
  if (req.method === 'GET' && /^\/panel\/akten\/\d{1,7}$/.test(path)) return file(res, 'web/index.html'); // eigene Adresse je Akte
  if (req.method === 'GET' && /^\/ticket\/\d{1,7}$/.test(path)) return file(res, 'web/index.html'); // eigener Link je Ticket, das Panel öffnet es
  if (req.method === 'GET' && path === '/befehle') {
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(commandsHtml(guild));
  }

  const homes = { a: '/bewerben', d: '/teamdaten', u: '/stimme', g: gesetzHost ? '/' : '/recht', f: '/dateien', v: '/zugang', n: '/nda', q: '/anmeldung', i: '/anmeldung', w: '/anmeldung', c: '/konto', s: websitesHost ? '/' : '/websites', e: betaHost ? '/' : '/beta', m: mailHost ? '/' : '/mail' };
  // Anmeldung mit E-Mail, Passwort und Code (src/konten.js), auf jeder Adresse. Nur fürs Team: Das Konto gehört zu einer Discord-ID mit Team-Rolle.
  if (req.method === 'GET' && path === '/auth/email') return file(res, 'web/anmelden.html');
  if (req.method === 'GET' && path === '/konto') return file(res, 'web/anmelden.html');
  const em = path.match(/^\/auth\/email\/(login|code|vergessen|neu)$/);
  if (em && req.method === 'POST') {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const b = await jsonBody(req, 4000), ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').pop().trim();
    if (em[1] === 'login' || em[1] === 'vergessen') {
      const [status, out, token] = await (em[1] === 'login' ? login : forgot)(b, ip);
      if (token) res.setHeader('Set-Cookie', cookie(C.code, token, 600));
      return send(res, status, out);
    }
    const token = cookies(req)[C.code];
    const { err, uid, rev } = await (em[1] === 'code' ? loginCode(token, b?.code) : reset(token, b, ip));
    if (err) return send(res, ...err);
    const member = await guild.members.fetch(uid).catch(() => null);
    if (!member || !canPanel(member)) return send(res, 403, { error: 'Dieses Konto gehört nicht mehr zum Ayvo-Team.' });
    if (b.ziel === 'server') { res.setHeader('Set-Cookie', cookie(C.code, '', 0)); return send(res, 200, { ok: true, uid: member.id, rev }); } // Server-Verwaltung (serverpanel/mail.js): eigene Sitzung und eigene Rechte
    const goal = zielVon(b.ziel);
    res.setHeader('Set-Cookie', [grant(goal, member.id, rev), cookie(C.code, '', 0)]);
    return send(res, 200, { ok: true, to: homes[goal] ?? '/' });
  }

  // Eigene Anmeldung mit E-Mail einrichten: mit jeder Sitzung dieser Adresse (Panel, Formulare, Beta), aber nur fürs Team
  const km = path.match(/^\/api\/konto(?:\/(start|code|entfernen|pflicht))?$/);
  if (km) {
    const jar = cookies(req);
    for (const name of [C.session, C.apply, C.beta]) {
      const s = readSession(jar[name]), id = String(s?.id ?? '').replace(/^(apply|beta):/, '');
      const m = /^\d+$/.test(id) && (await guild.members.fetch(id).catch(() => null));
      if (!m || !canPanel(m)) continue;
      if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
      const [status, out, token] = await kontoApi(req.method, km[1], req.method === 'POST' ? await jsonBody(req, 4000) : null, m, jar[C.code]);
      if (token) res.setHeader('Set-Cookie', cookie(C.code, token, 600));
      else if (status === 200 && (km[1] === 'code' || km[1] === 'pflicht') && s.k) res.setHeader('Set-Cookie', cookie(name, newSession(s.id, Date.now(), 7, revOf(id)), 7 * 86_400)); // dieses Gerät bleibt angemeldet
      return send(res, status, out);
    }
    return send(res, 401, { error: 'Nicht angemeldet' });
  }

  if (req.method === 'GET' && path === '/auth/login') {
    // Erstes Zeichen merkt sich das Ziel: a = Bewerbungsformular, d = Teamdaten, p = Team-Panel
    // t<ticket-id>x: Transkript, nach dem Login direkt dorthin
    const ticket = url.searchParams.get('ticket');
    // k<port>x: Desktop-Installer, nach dem Login zurück an 127.0.0.1:<port> auf dem PC
    const port = url.searchParams.get('port');
    // b<nr>x: Bewerbung (ohne Nummer: Liste)
    const nr = url.searchParams.get('nr');
    const goal = url.searchParams.get('ziel') === 'desktop' && /^\d{4,5}$/.test(port ?? '') && port < 65536 ? `k${port}x`
      : url.searchParams.get('ziel') === 'transkript' && /^\d{17,20}$/.test(ticket ?? '') ? `t${ticket}x`
      : url.searchParams.get('ziel') === 'bewerbungen' ? `b${/^\d{1,6}$/.test(nr ?? '') ? nr : ''}x`
      : zielVon(url.searchParams.get('ziel'));
    const nonce = goal + randomBytes(16).toString('hex');
    res.setHeader('Set-Cookie', cookie(C.oauth, nonce, 600));
    return redirect(res, `https://discord.com/oauth2/authorize?${new URLSearchParams({
      client_id: client.user.id, response_type: 'code', redirect_uri: REDIRECT, scope: 'identify', state: nonce, prompt: 'none',
    })}`);
  }
  if (req.method === 'GET' && path === '/auth/callback') {
    const code = url.searchParams.get('code');
    const nonce = cookies(req)[C.oauth];
    const home = nonce?.[0] === 'k' ? `http://127.0.0.1:${nonce.slice(1, nonce.indexOf('x'))}/`
      : nonce?.[0] === 't' ? `/transkript/${nonce.slice(1, nonce.indexOf('x'))}`
      : nonce?.[0] === 'b' ? (nonce[1] === 'x' ? '/bewerbungen' : `/bewerbung/${nonce.slice(1, nonce.indexOf('x'))}`) : homes[nonce?.[0]] ?? '/';
    if (!code || !nonce || url.searchParams.get('state') !== nonce) {
      // Grund in die Konsole (ohne Code/Token): Abbruch bei Discord, fehlendes Cookie (anderer Browser/In-App-Browser) oder abgelaufen
      console.warn(`Login fehlgeschlagen: ${url.searchParams.get('error') ?? (!code ? 'kein Code' : !nonce ? 'Cookie fehlt (anderer Browser oder älter als 10 Minuten)' : 'state passt nicht')}`);
      return redirect(res, `${home}?fehler=login`);
    }
    const token = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: client.user.id, client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code', code, redirect_uri: REDIRECT,
      }),
    }).then((r) => r.json());
    if (!token.access_token) { console.warn(`Login fehlgeschlagen: Discord-Token ${token.error ?? 'fehlt'} (${token.error_description ?? ''})`); return redirect(res, `${home}?fehler=login`); }
    const user = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${token.access_token}` } }).then((r) => r.json());
    const member = user.id && (await guild.members.fetch(user.id).catch(() => null));
    if (nonce[0] === 'k') { // Desktop-Installer: Einmal-Code an den PC, der ihn gegen den App-Schlüssel tauscht
      res.setHeader('Set-Cookie', cookie(C.oauth, '', 0));
      return redirect(res, member && canPanel(member) ? `${home}?code=${desktopCode(member.id)}` : `${home}?fehler=team`);
    }
    // Team ohne E-Mail-Anmeldung: erst fragen, dann weiter zum Ziel. „Später“ überspringt es bis zur nächsten Anmeldung.
    const next = member && canPanel(member) && !'anvcg'.includes(nonce[0]) && askSetup(member.id) ? `/konto?weiter=${encodeURIComponent(home)}` : home;
    if (nonce[0] === 'e') { // Beta-Portal: eigene Sitzung, öffnet nie das Team-Panel
      if (!member) return redirect(res, `${home}?fehler=server`);
      res.setHeader('Set-Cookie', [cookie(C.beta, newSession(`beta:${member.id}`), 30 * 86_400), cookie(C.oauth, '', 0)]);
      return redirect(res, next);
    }
    if ((home !== '/' && !'mc'.includes(nonce[0])) || 'sg'.includes(nonce[0])) { // Formulare: eigene Sitzung, die nur die Formulare öffnet, nie das Panel
      if (!member) return redirect(res, `${home}?fehler=server`);
      res.setHeader('Set-Cookie', [cookie(C.apply, newSession(`apply:${member.id}`), 86_400), cookie(C.oauth, '', 0)]);
      return redirect(res, next);
    }
    if (!member || !canPanel(member)) return redirect(res, `${home}?fehler=team`); // Team-Panel und Webmail (m)
    res.setHeader('Set-Cookie', [cookie(C.session, newSession(member.id), 7 * 86_400), cookie(C.oauth, '', 0)]);
    return redirect(res, next);
  }
  if (req.method === 'POST' && path === '/auth/logout') {
    res.setHeader('Set-Cookie', [cookie(C.session, '', 0), cookie(C.apply, '', 0), cookie(C.beta, '', 0)]);
    return send(res, 200, { ok: true });
  }
  // Desktop-Apps: Einmal-Code (nach dem Login) oder bisheriger Schlüssel -> neuer Schlüssel (30 Tage) und erlaubte Apps.
  // Rechte werden jedes Mal neu geprüft; wer nicht mehr im Team ist, bekommt 401 und das Skript entfernt die Apps.
  if (path === '/api/desktop' && req.method === 'POST') {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const { code } = await jsonBody(req, 1000);
    const old = readSession(String(req.headers.authorization ?? '').replace(/^Bearer /i, ''));
    const id = code ? takeCode(code) : old?.id?.startsWith('desk:') ? old.id.slice(5) : null;
    const m = id && (await guild.members.fetch(id).catch(() => null));
    if (!m || !canPanel(m)) return send(res, 401, { error: 'Nicht angemeldet oder nicht im Team.' });
    // session: Panel-Sitzung, die die App als Cookie für jede Adresse in areas setzt (eigene Adressen für Entwicklung und Drive)
    return send(res, 200, { name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), token: newSession(`desk:${m.id}`, Date.now(), 30),
      session: { name: C.session, value: newSession(m.id) }, areas: { team: PUBLIC_URL, dev: SUB.dev ?? null, drive: SUB.drive ?? null, mail: SUB.mail ?? null },
      drive: driveOf(m, SUB.drive ?? PUBLIC_URL) });
  }
  if (path === '/api/desktop/feed' && req.method === 'GET') {
    const s = readSession(String(req.headers.authorization ?? '').replace(/^Bearer /i, ''));
    const m = s?.id?.startsWith('desk:') && (await guild.members.fetch(s.id.slice(5)).catch(() => null));
    if (!m || !canPanel(m)) return send(res, 401, { error: 'Nicht angemeldet oder nicht im Team.' });
    const since = Math.max(Number(url.searchParams.get('since')) || 0, Date.now() - 7 * DAY);
    return send(res, 200, { now: Date.now(), items: desktopFeed(m, since) });
  }
  // Drive als Laufwerk im Explorer: Basic-Auth, Passwort ist der App-Schlüssel (Windows lässt Basic nur über https zu)
  if (path === '/dav' || path.startsWith('/dav/')) {
    const basic = Buffer.from(String(req.headers.authorization ?? '').replace(/^Basic /i, ''), 'base64').toString();
    const s = readSession(basic.slice(basic.indexOf(':') + 1));
    const m = s?.id?.startsWith('desk:') && (await guild.members.fetch(s.id.slice(5)).catch(() => null));
    if (!m || !canPanel(m) || !canDrive(m)) {
      res.writeHead(401, { ...HEADERS, 'WWW-Authenticate': 'Basic realm="AYVO Drive", charset="UTF-8"', 'Content-Length': 0 });
      return res.end();
    }
    return davHandle(req, res, m, path, HEADERS, SUB.drive ?? HOSTS.get(host) ?? PUBLIC_URL);
  }
  // Schnittstelle für die Ayvo-App und die Geräte: kein Login, sondern APP_API_KEY (Authorization: Bearer ...)
  if (path.startsWith('/api/app/')) {
    const denied = appAuth(req);
    if (denied) return send(res, ...denied);
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [code, out] = appApi(req.method, path.slice(8), req.method === 'POST' ? await jsonBody(req, 4_000) : {});
    return send(res, code, out);
  }
  if (path.startsWith('/api/aichat/')) { // Ayvo AI (ai.<domain>): jedes Server-Mitglied, Verlauf und Limit je Person
    const m = await memberOf(req, guild);
    if (!m || m.user.bot) return send(res, path === '/api/aichat/me' ? 200 : 401, { loggedIn: false, error: 'Bitte mit Discord anmelden.' });
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [code, out] = await aiApi(req.method, path.slice(12), req.method === 'POST' ? await jsonBody(req, 20_000) : {}, m, canPanel(m), { stats: () => discordStats(client, guild) });
    return send(res, code, out);
  }
  if (path.startsWith('/api/watch/')) { // Ayvo Watch: Schwachstellen melden, jedes Server-Mitglied sieht nur seine eigenen Meldungen (src/watch.js)
    const m = await memberOf(req, guild);
    if (!m || m.user.bot) return send(res, 401, { error: 'Bitte mit Discord anmelden.' });
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [code, out] = await watchApi(req.method, path.slice(11), req.method === 'POST' ? await jsonBody(req, 60_000) : {}, m, guild);
    return send(res, code, out);
  }
  if (path.startsWith('/api/websites/')) { // Zentrales Panel: jedes Server-Mitglied mit Freigabe, Rechte je Bereich prüft src/websites.js
    const m = await memberOf(req, guild), sub = path.slice(14);
    if (!m || m.user.bot) return send(res, 401, { error: 'Bitte mit Discord anmelden.' });
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    if (req.method === 'GET' && (sub === 'waitlist/preview' || sub === 'waitlist/csv')) {
      if (!canSite(m, 'waitlist', true)) return send(res, 403, { error: 'Dieser Bereich ist für dich nicht freigegeben.' });
      if (sub.endsWith('csv')) { res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="warteliste.csv"', 'Cache-Control': 'private, no-store' }); return res.end('\ufeff' + waitlist.csv()); }
      res.writeHead(200, { ...HEADERS, 'Content-Security-Policy': "default-src 'none'; img-src * data:; style-src 'unsafe-inline'; frame-ancestors 'self'", 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN' });
      return res.end(previews.get(m.id) ?? '<p>Keine Vorschau.</p>');
    }
    const members = async () => (await allMembers(guild)).list ?? [...guild.members.cache.values()];
    const urls = { website: SITE, shop: SUB.shop ?? (APEX ? `https://shop.${APEX}` : `${PUBLIC_URL}/shop`), market: APEX ? `https://marketplace.${APEX}` : null, verwaltung: SUB.verwaltung ?? `${PUBLIC_URL}/verwaltung`, partner: SUB.partner ?? (APEX ? `https://partner.${APEX}` : PUBLIC_URL) };
    const [code, out] = await websitesApi(req.method, sub, req.method === 'POST' ? await jsonBody(req, /^addons\/\w+\/paket$/.test(sub) && canSite(m, 'addons', true) ? 6_000_000 : /^addons\/\w+\/icon$/.test(sub) ? 450_000 : 60_000) : {}, m, { client, guild, members, urls, mailbox: previews });
    return send(res, code, out);
  }
  if (path === '/api/site/inhalte' && req.method === 'GET') return send(res, 200, await publicSite(url.searchParams.get('seite') === 'partner')); // geänderte Texte für die Container von ayvo-home.eu und partner.
  if (path.startsWith('/api/meet/')) { // Ayvo Meet: Räume. Gäste brauchen kein Konto, Anlegen darf nur das Team
    if (!meetEnabled()) return send(res, 503, { error: 'Meet ist nicht eingerichtet.' });
    const m = await memberOf(req, guild);
    if (path === '/api/meet/me') return send(res, 200, m ? { loggedIn: true, name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), team: canPanel(m) } : { loggedIn: false });
    if (path === '/api/meet/config') {
      const turn = process.env.MEET_TURN_URL?.trim(), secret = process.env.MEET_TURN_SECRET?.trim();
      let relay = [];
      if (turn && secret) { // Zugangsdaten, die nach 12 Stunden ablaufen (TURN-REST-Verfahren): niemand kann den Server mit einem abgeschriebenen Passwort dauerhaft nutzen
        const username = `${Math.floor(Date.now() / 1000) + 12 * 3600}:meet`;
        relay = [{ urls: turn.split(',').map((u) => u.trim()), username, credential: createHmac('sha1', secret).update(username).digest('base64') }];
      } else if (turn) relay = [{ urls: turn.split(',').map((u) => u.trim()), username: process.env.MEET_TURN_USER ?? '', credential: process.env.MEET_TURN_PASS ?? '' }];
      return send(res, 200, { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, ...relay] });
    }
    const rm = /^\/api\/meet\/room\/([a-z0-9]{12})$/.exec(path);
    if (rm && req.method === 'GET') { const info = roomInfo(guild, rm[1]); return info ? send(res, 200, info) : send(res, 404, { error: 'Dieses Meeting gibt es nicht.' }); }
    if (path === '/api/meet/create' && req.method === 'POST') {
      if (!m) return send(res, 401, { error: 'Bitte melde dich mit Discord an.' });
      if (!canPanel(m)) return send(res, 403, { error: 'Meetings legt das Team an.' });
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
      const b = await jsonBody(req, 1_000);
      const mt = await createMeeting(guild, m, { name: b.name, open: b.open === true, discord: b.discord !== false });
      return send(res, 200, { id: mt.id, url: meetUrl(mt.id), channelId: mt.channelId });
    }
    const em = /^\/api\/meet\/end\/([a-z0-9]{12})$/.exec(path);
    if (em && req.method === 'POST') {
      const mt = roomInfo(guild, em[1]);
      if (!mt) return send(res, 404, { error: 'Dieses Meeting gibt es nicht.' });
      if (!m || !canPanel(m)) return send(res, 403, { error: 'Meetings beendet das Team.' });
      await endMeeting(guild, em[1]);
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Nicht gefunden' });
  }
  if (path === '/api/nda' || path === '/api/nda/pdf') { // Geheimhaltungsvereinbarung der Beta: eigene Sitzung wie bei den Formularen
    const m = await memberOf(req, guild);
    if (!m) return send(res, 401, { error: 'Bitte melde dich mit Discord an.' });
    if (path === '/api/nda/pdf') {
      const pdf = await betaNdaPdf(m.id);
      if (!pdf) return send(res, 404, { error: 'Du hast die Vereinbarung noch nicht bestätigt.' });
      res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="Ayvo-Beta-Geheimhaltung.pdf"', 'Cache-Control': 'private, no-store' });
      return res.end(Buffer.from(pdf));
    }
    const signed = signedNda(m.id);
    if (!signed && !ndaInvited(m)) return send(res, 403, { locked: true, error: 'Du bist nicht zur Beta eingeladen. Bewirb dich im Discord in #beta-bewerbung, vielleicht wirst du ausgelost.' });
    if (req.method === 'POST') {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
      const [code, out] = signNda(m.id, m.displayName, await jsonBody(req, 1_000));
      if (code === 200 && !out.again) await ndaSigned(guild, m.id).catch(console.error);
      return send(res, code, { ...out, zugangUrl: `${PUBLIC_URL}/zugang` });
    }
    return send(res, 200, { name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), signed: signed ? { at: signed.at, name: signed.name } : null, nda: ndaView(), zugangUrl: `${PUBLIC_URL}/zugang` });
  }
  if (path === '/api/demo/code') { // Zugangscode für die Demo: eigene Sitzung wie bei den Formularen, jede Person genau einen Code
    const m = await memberOf(req, guild);
    if (!m) return send(res, 401, { error: 'Bitte melde dich mit Discord an.' });
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Nicht erlaubt' });
    const [code, out] = codeFor(m.id, m.displayName, { create: req.method === 'POST' }, m);
    return send(res, code, { ...out, name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), demoUrl: SUB.demo ?? null });
  }
  if (path === '/api/apply' || path === '/api/apply/me') return applyApi(req, res, path, guild);
  if (path === '/api/teamdata') return teamDataApi(req, res, guild);
  if (path === '/api/stimme' || path === '/api/stimme/probe') return stimmeAnfrage(req, res, path.slice(11), guild);
  if (path === '/api/gesetzbuch' || /^\/api\/(antraege|strafen|formulare|faelle|wahlen)(\/|$)/.test(path)) return antragAnfrage(req, res, path, guild, gesetzHost ? '/' : '/recht');
  if (/^\/api\/dateien(\/|$)/.test(path)) return dateienAnfrage(req, res, path, guild);
  if (path === '/api/beta') { // Beta-Portal: eigene Sitzung, Rolle wird bei jeder Anfrage neu geprüft
    const bs = readSession(cookies(req)[C.beta]);
    const tester = bs?.id?.startsWith('beta:') && (await guild.members.fetch(bs.id.slice(5)).catch(() => null));
    if (!tester) return send(res, 401, { error: 'Nicht angemeldet' });
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [code, out] = betaApi(req.method, req.method === 'POST' ? await jsonBody(req, 8_000) : {}, tester);
    return send(res, code, out);
  }
  // Shop: Katalog und Bestellung ohne Login. Preise rechnet der Server, nicht der Browser (src/shop.js)
  if (path === '/api/shop/catalog' && req.method === 'GET') return send(res, 200, { ...publicCatalog(), demo: demoOn() });
  if (path === '/api/shop/order' && req.method === 'POST') {
    if (demoOn()) return send(res, 403, { error: DEMO_TEXT });
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').pop().trim(); // Caddy hängt die echte Adresse hinten an
    const [code, out] = placeOrder(await jsonBody(req, 20_000), ip);
    if (code === 200 && out.payment === 'mollie') { // Online-Zahlung: Zahlung bei Mollie anlegen, der Browser geht dorthin
      try { out.checkoutUrl = await startMollie(out.number, SUB.shop ?? `${PUBLIC_URL}/shop`, SUB.shop ?? PUBLIC_URL); } catch (err) { console.error('[shop]', err.message); out.payError = true; }
    }
    return send(res, code, out);
  }
  if (path === '/api/shop/order-status' && req.method === 'GET') { const [code, out] = await orderStatus(url.searchParams.get('nr'), url.searchParams.get('t')); return send(res, code, out); }
  if (path === '/api/shop/order/pay' && req.method === 'POST') { // neuer Zahlungsversuch
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const { nr, t } = await jsonBody(req, 500);
    if (!retryAllowed(nr, t)) return send(res, 404, { error: 'Bestellung nicht gefunden oder schon bezahlt.' });
    try { return send(res, 200, { checkoutUrl: await startMollie(nr, SUB.shop ?? `${PUBLIC_URL}/shop`, SUB.shop ?? PUBLIC_URL) }); } catch (err) { console.error('[shop]', err.message); return send(res, 502, { error: 'Die Zahlung konnte nicht gestartet werden. Bitte versuche es später noch einmal.' }); }
  }
  if (path === '/api/shop/mollie-webhook' && req.method === 'POST') { // Mollie sendet nur id=tr_..., den Status holt shop.js bei Mollie
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 500) break; }
    await mollieWebhook(new URLSearchParams(raw).get('id') ?? '');
    res.writeHead(200, HEADERS); return res.end();
  }
  const tm = path.match(/^\/transkript\/(\d{17,20})$/);
  if (req.method === 'GET' && tm) return transcriptPage(req, res, url, client, guild, tm[1]);
  const bm = path.match(/^\/bewerbung(?:en|\/(\d{1,6}))$/);
  if (req.method === 'GET' && bm) return applicationsPage(req, res, url, guild, bm[1]);
  // Warteliste: ohne Login. Eintragen, Bestätigen und Abmelden (src/warteliste.js)
  if (path === '/api/support' && req.method === 'POST') { // Online-Support: ohne Login, Ticket im Discord, Antworten per Mail
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').pop().trim();
    const [code, out] = await submitSupport(await jsonBody(req, 10_000), ip, guild, openWebThread);
    return send(res, code, out);
  }
  if (path === '/api/warteliste' && req.method === 'GET') return send(res, 200, waitlist.publicCount());
  if (path === '/api/warteliste' && req.method === 'POST') {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').pop().trim();
    const [code, out] = waitlist.join(await jsonBody(req, 2_000), ip);
    return send(res, code, out);
  }
  if (req.method === 'GET' && (path === '/warteliste/bestaetigen' || path === '/warteliste/abmelden')) {
    const ok = (path.endsWith('bestaetigen') ? waitlist.confirm : waitlist.leave)(url.searchParams.get('t'));
    res.writeHead(302, { ...HEADERS, Location: `${SITE}/warteliste?warteliste=${ok ? (path.endsWith('bestaetigen') ? 'ok' : 'weg') : 'fehler'}` });
    return res.end();
  }
  // Zahlen und Einladung für die Startseite. /community ist der feste Link zum Discord, die Einladung dahinter darf wechseln.
  if (req.method === 'GET' && path === '/api/community/stats') return send(res, 200, publicStats(await discordStats(client, guild)));
  if (req.method === 'GET' && path === '/community') { const invite = await inviteUrl(guild); return invite ? redirect(res, invite) : send(res, 503, { error: 'Die Einladung ist gerade nicht verfügbar.' }); }
  if (req.method === 'GET' && path === '/api/public') return send(res, 200, { invite: await inviteUrl(guild), members: guild.memberCount });
  // Dauerhaft freigegebene Drive-Datei: lädt ohne Anmeldung
  const dm = path.match(/^\/d\/([\w-]{20,30})$/);
  if (req.method === 'GET' && dm) { const fid = sharedFile(dm[1]); return fid ? sendFile(res, HEADERS, fid) : send(res, 404, { error: 'Diese Freigabe gibt es nicht mehr.' }); }
  const fm0 = path.match(/^\/f\/([\w-]{32})$/); // geteilte Datei der Entwicklung (src/devdateien.js)
  if (req.method === 'GET' && fm0) { const id = geteilteDatei(fm0[1]); return id ? sendeDatei(res, HEADERS, id) : send(res, 404, { error: 'Dieser Link ist abgelaufen oder wurde zurückgenommen.' }); }
  if (!path.startsWith('/api/')) return send(res, 404, { error: 'Nicht gefunden' });

  // Ab hier nur fürs Team. Die Rolle wird bei jeder Anfrage neu geprüft: Wer sie verliert, verliert sofort den Zugang.
  const session = readSession(cookies(req)[C.session]);
  const me = session && (await guild.members.fetch(session.id).catch(() => null));
  if (!me || !canPanel(me)) return send(res, 401, { error: 'Nicht angemeldet' });
  // Beobachtung: sichtbare Nutzung der Panels festhalten (nur solange die Person die Rolle trägt); häufige Abfragen ausgenommen
  if (observed(me) && !['/api/me', '/api/overview', '/api/feed', '/api/ai/status'].includes(path) && !path.startsWith('/api/observe')) { const e = trackAufruf(me, req.method, path); if (req.method === 'POST') req.beobachtet = (body) => trackAngaben(e, body, guild); }
  // Drive (jeder im Team): Upload kommt roh, nicht als JSON. Der eigene Header X-File-Name erzwingt wie JSON einen Preflight (CSRF-Schutz).
  const driveOk = canDrive(me);
  const base = SUB.drive ?? HOSTS.get(host) ?? PUBLIC_URL;
  if (path === '/api/drive/upload' && req.method === 'POST') {
    if (!driveOk) return send(res, 403, { error: 'Den Drive hat nur das Team.' });
    const [code, out] = await driveUpload(req, me, base);
    return send(res, code, out);
  }
  // Beobachtung: Aktivitätsprotokoll der Rolle „Beobachtung“. Sieht und steuert nur der Discord Manager (MANAGER_ID).
  if (path === '/api/observe' || path.startsWith('/api/observe/')) {
    if (!canObserve(me)) return send(res, 403, { error: 'Das Beobachtungs-Protokoll sieht nur der Discord Manager.' });
    if (path === '/api/observe' && req.method === 'GET') return send(res, 200, { people: observeList(), roleReady: !!state.roles.observe });
    const csv = path.match(/^\/api\/observe(?:\/(\d{17,20}))?\/export\.csv$/); // alle oder eine Person, nur lesend
    if (csv && req.method === 'GET') {
      if (csv[1] && !observeDetail(csv[1])) return send(res, 404, { error: 'Zu dieser ID gibt es kein Protokoll.' });
      res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="Ayvo-Beobachtung-${csv[1] ?? 'alle'}-${new Date().toISOString().slice(0, 10)}.csv"` });
      return res.end(observeCsv(csv[1]));
    }
    const dm = path.match(/^\/api\/observe\/(\d{17,20})(?:\/(clear|add|remove))?$/);
    if (dm && !dm[2] && req.method === 'GET') { const d = observeDetail(dm[1]); return d ? send(res, 200, d) : send(res, 404, { error: 'Zu dieser ID gibt es kein Protokoll.' }); }
    if (dm && req.method === 'POST') {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
      if (dm[2] === 'clear') return send(res, 200, { ok: clearObserve(dm[1]) });
      const roleId = state.roles.observe;
      if (!roleId) return send(res, 400, { error: 'Die Rolle „Beobachtung“ gibt es noch nicht. Bitte /setup im Discord ausführen.' });
      const target = await guild.members.fetch(dm[1]).catch(() => null);
      if (!target) return send(res, 404, { error: 'Diese Person ist nicht auf dem Server.' });
      try { await target.roles[dm[2] === 'add' ? 'add' : 'remove'](roleId, `Beobachtung über das Panel (${me.user.tag})`); }
      catch { return send(res, 502, { error: 'Discord hat die Rollenänderung abgelehnt. Steht die Bot-Rolle über „Beobachtung“?' }); }
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Nicht gefunden.' });
  }
  // E-Mail-Zugang für andere einrichten: Code an deren Adresse, du gibst ihn ein, dann ein Einmalpasswort. Nur Founder und Discord Manager.
  const zm = path.match(/^\/api\/zugang\/(start|code|setzen)$/);
  if (zm) {
    if (!canServer(me)) return send(res, 403, { error: 'E-Mail-Zugänge richtet nur der Founder oder Discord Manager ein.' });
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [status, out, token] = await provisionApi('POST', zm[1], await jsonBody(req, 4000), me, guild, cookies(req)[C.code]);
    if (token) res.setHeader('Set-Cookie', cookie(C.code, token, 600));
    else if (status === 200 && zm[1] === 'setzen') res.setHeader('Set-Cookie', cookie(C.code, '', 0));
    return send(res, status, out);
  }
  // Rechtliches: nur LEGAL_IDS. Upload roh wie im Drive (eigene Header erzwingen den Preflight)
  if (path.startsWith('/api/legal')) {
    if (!canLegal(me)) return send(res, 403, { error: 'Rechtliches sieht nur, wer dafür eingetragen ist.' });
    if (path === '/api/legal/upload' && req.method === 'POST') { const [code, out] = await legalUpload(req, me); return send(res, code, out); }
    if (path === '/api/legal/email' && req.method === 'POST') { const [code, out] = setContactEmail((await jsonBody(req)).email); return send(res, code, out); }
    if (path === '/api/legal/nda' && req.method === 'GET') { // Geheimhaltungsvereinbarung zum Ausdrucken, mit ?user= vorausgefüllt
      const m = guild.members.cache.get(url.searchParams.get('user') ?? '');
      const file = `Geheimhaltungsvereinbarung${m ? `-${m.user.username}` : ''}.pdf`;
      res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="${file}"` });
      return res.end(Buffer.from(await ndaPdf(m ? { name: m.displayName, tag: m.user.username, userId: m.id } : {})));
    }
    const lm = path.match(/^\/api\/legal(?:\/([0-9a-f]{18})\/(download|delete))?$/);
    if (!lm) return send(res, 404, { error: 'Nicht gefunden' });
    if (lm[2] === 'download' && req.method === 'GET') return state.legal.docs[lm[1]] ? sendLegal(res, HEADERS, lm[1]) : send(res, 404, { error: 'Dokument nicht gefunden.' });
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [code, out] = await legalApi(req.method, lm[1], lm[2], guild, [...guild.members.cache.filter((m) => isTeam(m)).values()]);
    return send(res, code, out);
  }
  // Webmail: jede Person nur ihre zugewiesenen Postfächer, Konten verwalten nur Admins (Rechte prüft mail.js)
  if (path === '/api/mail/html' || path === '/api/mail/file') return req.method === 'GET' ? mailRaw(res, HEADERS, me, path.slice(10), url.searchParams) : send(res, 405, { error: 'Nicht erlaubt' });
  if (path === '/api/mail' || path.startsWith('/api/mail/')) {
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [code, out] = await mailApi(req.method, path.slice(9), req.method === 'POST' ? await jsonBody(req, 1_100_000) : Object.fromEntries(url.searchParams), me,
      path.startsWith('/api/mail/admin') || path === '/api/mail/contacts' ? [...(await allMembers(guild)).list ?? guild.members.cache.values()].filter((m) => !m.user.bot && canPanel(m)) : []);
    return send(res, code, out);
  }
  const fm = path.match(/^\/api\/drive(?:\/(folder|newfile)|\/([0-9a-f]{18})\/(share|delete|download|rename|move|text|save))?$/);
  if (fm && !driveOk) return send(res, 403, { error: 'Den Drive hat nur das Team.' });
  if (fm && fm[3] === 'download' && req.method === 'GET') return canFile(me, fm[2]) ? sendFile(res, HEADERS, fm[2]) : send(res, 404, { error: 'Datei nicht gefunden.' });

  // CSRF-Schutz zusätzlich zu SameSite: fremde Seiten können kein JSON ohne Preflight senden.
  if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });

  // Passwörter: nur Management (Rechte und Schlüssel prüft vault.js), Passwort nur einzeln über /reveal
  const vm = path.match(/^\/api\/vault(?:\/([0-9a-f]{18})(?:\/(reveal|delete))?)?$/);
  if (vm) { const [code, out] = vaultApi(req.method, vm[1], vm[2], req.method === 'POST' ? await jsonBody(req) : null, me); return send(res, code, out); }

  // Verwaltung (Shop): Rechte prüft adminApi bei jeder Anfrage
  const vwm = path.match(/^\/api\/verwaltung(?:\/(.+))?$/);
  if (vwm) { const [code, out] = adminApi(req.method, vwm[1] ?? '', req.method === 'POST' ? await jsonBody(req, 20_000) : null, me); return send(res, code, out); }

  // Glocke oben rechts (Panel, Subdomains, Webmail): derselbe Feed wie in der Desktop-App, mit fertigem Link
  if (req.method === 'GET' && path === '/api/feed') {
    const since = Math.max(Number(url.searchParams.get('since')) || 0, Date.now() - 7 * DAY);
    const base = { team: PUBLIC_URL, dev: SUB.dev ?? `${PUBLIC_URL}/panel/entwicklung`, mail: SUB.mail ?? PUBLIC_URL };
    return send(res, 200, { now: Date.now(), items: desktopFeed(me, since).map((i) => ({ ...i, url: i.path ? `${base[i.area]}${i.path}` : base[i.area] })) });
  }
  if (path.startsWith('/api/ai/')) { // Ayvo AI fürs Team
    if (path === '/api/ai/status' && req.method === 'GET') return send(res, 200, aiReady());
    if (req.method !== 'POST' || !['/api/ai/chat', '/api/ai/image'].includes(path)) return send(res, 404, { error: 'Nicht gefunden' });
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    if (limited(`ai:${me.id}`, path.endsWith('image') ? 10 : 30, 60_000)) return send(res, 429, { error: 'Zu viele Anfragen, bitte kurz warten.' });
    try { return send(res, 200, await (path.endsWith('image') ? ayvoImage : ayvoChat)(await jsonBody(req, 120_000))); } catch (err) {
      return send(res, err.status && err.status < 600 ? err.status : 502, { error: err.status ? err.message : 'Ayvo AI ist gerade nicht erreichbar.' });
    }
  }
  if (req.method === 'GET' && path === '/api/me') {
    const scope = ticketScope(me);
    const role = scope ? `${me.roles.highest.name} · nur ${scope.map((k) => TICKET_TYPES[k].label).join(', ')}` : me.roles.highest.name;
    return send(res, 200, { name: me.displayName, avatar: me.displayAvatarURL({ size: 64 }), role, canSupport: canSupport(me), canApps: canApps(me), canApplyTickets: canApplyTickets(me), canAccess: canServer(me), canTeam: canServer(me) || grantable(me).length > 0, canTeamData: canTeamData(me), canUpdates: canUpdates(me), canDev: canDev(me), canGiveaway: canGiveaway(me), canMod: canMod(me), canMessages: canBotWrite(me), msgLimited: !canMessages(me), canApp: canDev(me) || canServer(me), canDrive: driveOk, canStorage: canDriveAdmin(me),
      // Eigene Subdomains: Entwicklung und Drive im Panel leiten dorthin weiter
      devUrl: SUB.dev ?? null, driveUrl: SUB.drive ?? null, canMail: canMail(me), mailUrl: SUB.mail ?? `${PUBLIC_URL}/mail`, canLegal: canLegal(me), canVault: canVault(me), canObserve: canObserve(me), canServer: canServer(me), mustChange: mustChangeFor(me.id), canBeta: canDecideBeta(me) || hasBetaApps(me),
      // Eigene Emojis für die Auswahl in Antworten und Updates (als :name: eingefügt, der Bot setzt das Emoji ein)
      emojis: Object.entries(state.emojis).map(([name, id]) => ({ name, id })) });
  }
  if (req.method === 'GET' && path === '/api/applications') {
    if (!canApps(me)) return send(res, 403, { error: 'Bewerbungen sehen nur Founder, Discord Manager, Management, Team-Leitungen und freigegebene Personen.' });
    return send(res, 200, Object.values(applicationDocs()).sort((a, b) => b.at - a.at)
      .map(({ num, name, position, age, status, at }) => ({ num, name, position, age, status, at })));
  }
  // Ab hier prüft jede Route selbst, wer was darf (Discord-Rollen oder Rechte aus dem Bereich Rechte)
  if (req.method === 'GET' && path === '/api/overview') {
    if (!canSupport(me) && !canApplyTickets(me)) return send(res, 403, { error: 'Tickets sieht nur das Team.' });
    return send(res, 200, overview(guild, me));
  }

  // App-Status und Geräte: Entwicklung und Leitung. Befehle an Geräte nur Lead Developer, „Rollen verwalten“, Founder und Discord Manager.
  if (path === '/api/appstatus' || path === '/api/devices') {
    if (!canDev(me) && !canServer(me)) return send(res, 403, { error: 'App-Daten sieht nur die Entwicklung und die Leitung.' });
    if (path === '/api/appstatus' && req.method === 'GET') return send(res, 200, appStatus());
    if (req.method === 'GET') return send(res, 200, { ...deviceList(url.searchParams.get('q') ?? ''), canCommand: isDevLead(me) || canServer(me) });
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const [code, out] = deviceAction(await jsonBody(req), me, isDevLead(me) || canServer(me));
    return send(res, code, out);
  }

  // Rechte: wer im Panel zusätzlich was darf (nur Founder und Discord Manager)
  if (path === '/api/access') {
    if (!canServer(me)) return send(res, 403, { error: 'Rechte vergeben nur Founder und Discord Manager.' });
    if (req.method === 'POST') {
      const { userId, areas, channels = [] } = await jsonBody(req);
      if (!/^\d{17,20}$/.test(String(userId)) || !Array.isArray(areas) || !Array.isArray(channels)) return send(res, 400, { error: 'Ungültige Angaben.' });
      if (areas.includes('botmsg') && !channels.length) return send(res, 400, { error: 'Für „Als Bot schreiben“ bitte mindestens einen Kanal wählen.' });
      if (!(await guild.members.fetch(String(userId)).catch(() => null))) return send(res, 404, { error: 'Diese Person ist nicht auf dem Server.' });
      setAccess(String(userId), areas.map(String), channels.map(String));
    } else if (req.method !== 'GET') return send(res, 405, { error: 'Nicht erlaubt' });
    const { list } = await allMembers(guild);
    const people = (list ?? [...guild.members.cache.values()]).filter((m) => !m.user.bot);
    const byId = new Map(people.map((m) => [m.id, m]));
    return send(res, 200, {
      areas: AREAS,
      channels: botWritable(guild).map((c) => ({ id: c.id, name: c.name, category: c.parent?.name ?? '' })),
      list: Object.entries(state.panelAccess).map(([id, areas]) => {
        const m = byId.get(id) ?? guild.members.cache.get(id);
        const ch = botChannelsOf(id).map((c) => guild.channels.cache.get(c)?.name).filter(Boolean);
        return { id, name: m?.displayName ?? `ID ${id}`, tag: m?.user.username ?? '', avatar: m?.displayAvatarURL({ size: 64 }) ?? null, areas, channels: botChannelsOf(id), channelNames: ch };
      }),
      people: people.map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }) })),
    });
  }

  // Teamdaten (Vorname, Alter ...): nur mit "Rollen verwalten", wie /teamdaten liste
  if (path.startsWith('/api/team/data')) {
    if (!canTeamData(me)) return send(res, 403, { error: 'Teamdaten sehen nur Founder, Discord Manager und Management.' });
    // Ändern dürfen nur Discord-Administratoren, Founder und Discord Manager (ansehen alle mit „Rollen verwalten“)
    const canEditData = canServer(me) || me.permissions.has(PermissionFlagsBits.Administrator);
    if (req.method === 'GET' && path === '/api/team/data') return send(res, 200, { ...(await teamDataRows(guild)), canEdit: canEditData });
    if (req.method === 'POST' && path === '/api/team/data/edit') {
      if (!canEditData) return send(res, 403, { error: 'Teamdaten ändern nur Administratoren, Founder und Discord Manager.' });
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
      const b = await jsonBody(req);
      const member = /^\d{17,20}$/.test(String(b.userId)) && (await guild.members.fetch(String(b.userId)).catch(() => null));
      if (!member) return send(res, 404, { error: 'Diese Person ist nicht auf dem Server.' });
      const err = adminSetTeamData(member, b);
      if (err) return send(res, 400, { error: err });
      await syncNick(member).catch(console.error); // eigener Nick oder Vorname
      // Owner und Rollen über dem Bot kann Discord nicht umbenennen
      const warning = member.manageable ? null : `Gespeichert, aber den Nickname von ${member.displayName} darf der Bot nicht ändern (Server-Owner oder Rolle über dem Bot).`;
      return send(res, 200, { ...(await teamDataRows(guild)), warning });
    }
    if (req.method === 'GET' && path === '/api/team/data.csv') {
      res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="Ayvo-Teamdaten-${new Date().toISOString().slice(0, 10)}.csv"` });
      return res.end(await teamDataCsv(guild));
    }
    if (req.method === 'POST' && path === '/api/team/data/request') {
      const r = await requestTeamData(guild);
      return typeof r === 'string' ? send(res, 409, { error: r }) : send(res, 200, { open: r.open, total: r.total });
    }
    return send(res, 405, { error: 'Nicht erlaubt' });
  }

  if (fm) {
    const [code, out] = await driveApi(req.method, fm[2], fm[1] ?? fm[3], req.method === 'POST' ? await jsonBody(req, fm[3] === 'save' ? 4_000_000 : 10_000) : {}, me, base); // Editor: bis 1 MB Text, als JSON maskiert größer
    return send(res, code, out);
  }
  // Speicher-Verwaltung (Bereich Verwaltung): wer wie viel Platz bekommt
  if (path === '/api/storage') {
    const people = [...guild.members.cache.filter((m) => isTeam(m)).values()];
    const [code, out] = await storageApi(req.method, req.method === 'POST' ? await jsonBody(req) : {}, guild, me, people);
    return send(res, code, out);
  }

  // Produkt-Warteliste (Landingpage): Zahlen und Export für die Verwaltung, gleiche Rechte wie Tresor und Shop
  if (path === '/api/demo/access') { // Freigaben für die Demo (Team-Panel, Bereich Beta)
    const [code, out] = accessApi(req.method, req.method === 'POST' ? await jsonBody(req, 2_000) : {}, guild, me);
    return send(res, code, out);
  }
  if (path === '/api/demo/app') { // Demo-Datei der App: Stand und Upload (Verwaltung)
    if (!canVault(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    if (req.method === 'POST') { const [code, out] = saveApp(await rawBody(req, 8_000_000)); return send(res, code, out); }
    return send(res, 200, { ...appInfo(), url: SUB.demo ?? null });
  }
  if (path === '/api/demo') { // Demo-Modus ein- und ausschalten, gleiche Rechte wie Tresor und Shop
    if (!canVault(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    if (req.method === 'POST') setDemo((await jsonBody(req, 200)).on === true);
    return send(res, 200, { on: demoOn() });
  }
  if (path === '/api/hub' || path.startsWith('/api/hub/')) { // KI-Hub verwalten, gleiche Rechte wie Tresor und Shop
    if (!canVault(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    if (path === '/api/hub/speech' || path.startsWith('/api/hub/speech/')) {
      const [code, out] = await speechAdmin(req.method, path.slice(16), req.method === 'POST' ? await jsonBody(req, 40_000) : {});
      if (!Buffer.isBuffer(out)) return send(res, code, out);
      res.writeHead(code, { ...HEADERS, 'Content-Type': 'audio/mpeg', 'Content-Length': out.length, 'Cache-Control': 'no-store' });
      return res.end(out);
    }
    const [code, out] = await hubAdmin(req.method, path.slice(9), req.method === 'POST' ? await jsonBody(req, 20_000) : {});
    return send(res, code, code === 200 ? { ...out, apiUrl: SUB.api ?? null } : out);
  }
  if (path === '/api/waitlist' && req.method === 'GET') return canVault(me) ? send(res, 200, waitlist.adminStats()) : send(res, 403, { error: 'Keine Berechtigung' });
  if (path === '/api/waitlist/preview') { // Vorschau der Mail: erst ablegen (POST), dann im Rahmen anzeigen (GET), mit eigener, lockerer CSP nur für diese Antwort
    if (!canVault(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    if (req.method === 'POST') { const b = await jsonBody(req, 20_000); previews.set(me.id, waitlist.previewHtml(b.subject, b.text)); return send(res, 200, { ok: true }); }
    res.writeHead(200, { ...HEADERS, 'Content-Security-Policy': "default-src 'none'; img-src * data:; style-src 'unsafe-inline'; frame-ancestors 'self'", 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN' });
    return res.end(previews.get(me.id) ?? '<p>Keine Vorschau.</p>');
  }
  if (path === '/api/waitlist/send' && req.method === 'POST') {
    if (!canVault(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    const [code, out] = waitlist.sendNewsletter(await jsonBody(req, 20_000), me.displayName ?? me.user?.username ?? '');
    return send(res, code, out);
  }
  if (path === '/api/waitlist/resend' && req.method === 'POST') { // Bestätigungsmail an alle, die noch nicht bestätigt haben
    if (!canVault(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    const [code, out] = await waitlist.resendConfirm();
    return send(res, code, out);
  }
  if (path === '/api/waitlist.csv' && req.method === 'GET') {
    if (!canVault(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="warteliste.csv"' });
    return res.end('\ufeff' + waitlist.csv());
  }

  if (path === '/api/beta/nda' && req.method === 'GET') { // unterschriebene Vereinbarung einer Person als PDF (Lead Developer, Management)
    if (!canBetaAdmin(me)) return send(res, 403, { error: 'Keine Berechtigung' });
    const pdf = await betaNdaPdf(String(url.searchParams.get('user') ?? ''));
    if (!pdf) return send(res, 404, { error: 'Keine bestätigte Vereinbarung.' });
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="Ayvo-Beta-Geheimhaltung.pdf"', 'Cache-Control': 'private, no-store' });
    return res.end(Buffer.from(pdf));
  }
  // Beta: Bewerbungen, Plätze, Warteliste und Meldungen (alle Leitungen und Zuständige, Rechte prüft beta.js)
  if (path === '/api/beta/team') {
    const [code, out] = await betaTeamApi(req.method, req.method === 'POST' ? await jsonBody(req) : {}, guild, me, url.searchParams.get('chat'));
    // Meldungen nur zum Lesen, bearbeitet werden sie unter Entwicklung > Beta-Feedback
    if (code === 200 && out.full) Object.assign(out, { statuses: REPORT_STATUS, reports: betaReportsForDev().map(({ num, kind, title, status, byName, version, at, updatedAt }) => ({ num, kind, title, status, byName, version, at, updatedAt })) });
    return send(res, code, out);
  }

  // Entwickler-Dashboard: Aufgaben und wer woran arbeitet (Rechte prüft devboard.js)
  if (path === '/api/dev') {
    const [code, out] = await devApi(req.method, req.method === 'POST' ? await jsonBody(req) : {}, guild, me);
    return send(res, code, out);
  }

  // Nachrichten: als Bot schreiben, Bot-Nachrichten bearbeiten, feste Texte und KI-Handbuch (Rechte prüft messages.js)
  const mm = path.match(/^\/api\/messages(?:\/(send|load|edit|texts))?$/);
  if (mm) {
    const [code, out] = await messagesApi(req.method, mm[1], req.method === 'POST' ? await jsonBody(req, 60_000) : {}, guild, me);
    return send(res, code, out);
  }

  // AutoMod: Regeln, eigene Wörter, Verwarnungen (Rechte prüft automod.js)
  const am = path.match(/^\/api\/automod(?:\/(rule|words|unwarn|raid|raidend|spam))?$/);
  if (am) {
    const [code, out] = await automodApi(req.method, am[1], req.method === 'POST' ? await jsonBody(req, 40_000) : {}, guild, me);
    return send(res, code, out);
  }

  // Giveaways: starten, auslosen, stoppen, reroll (Rechte prüft giveaway.js)
  const gm = path.match(/^\/api\/giveaways(?:\/([a-z0-9]{1,12})\/(end|stop|reroll))?$/);
  if (gm) {
    const [code, out] = await giveawayApi(req.method, gm[1], gm[2], req.method === 'POST' ? await jsonBody(req) : {}, guild, me);
    return send(res, code, out);
  }

  // Updates (Changelog in #updates): nur Founder, Discord Manager und Management
  // Update-Vorlagen: liegen im Repo unter vorlagen/updates.json (kommen per git auf den Server). Benutzte blendet das Panel aus.
  if (path === '/api/updates/templates' || path === '/api/updates/ai') {
    if (!canUpdates(me)) return send(res, 403, { error: 'Updates schreiben nur Founder, Discord Manager, Management und freigegebene Personen.' });
    if (path === '/api/updates/ai') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Nicht erlaubt' });
      const { text } = await jsonBody(req, 20_000);
      if (!String(text ?? '').trim()) return send(res, 400, { error: 'Bitte Notizen oder Markdown einfügen.' });
      try { return send(res, 200, await draftUpdate(text)); } catch (err) { return send(res, 502, { error: `KI nicht erreichbar: ${err.message}` }); }
    }
    const all = await readFile(fileURLToPath(new URL('../vorlagen/updates.json', import.meta.url)), 'utf8').then(JSON.parse).catch(() => []);
    return send(res, 200, { list: all.filter((t) => t.id && !(state.usedTemplates ?? []).includes(t.id)) });
  }

  if (path === '/api/updates') {
    if (!canUpdates(me)) return send(res, 403, { error: 'Updates schreiben nur Founder, Discord Manager, Management und freigegebene Personen.' });
    const targets = UPDATE_TARGETS.filter(([k]) => guild.channels.cache.has(state.channels[k])).map(([key, name]) => ({ key, name }));
    if (req.method === 'GET') return send(res, 200, { list: state.changelogs, channel: !!state.channels.changelog, targets, pointEmojis: POINT_EMOJIS });
    if (req.method !== 'POST') return send(res, 405, { error: 'Nicht erlaubt' });
    const b = await jsonBody(req);
    const fields = { version: String(b.version ?? '').trim().replace(/\s+/g, ' ') };
    if (!fields.version || fields.version.length > 30) return send(res, 400, { error: 'Bitte eine Version angeben (höchstens 30 Zeichen).' });
    for (const [id, label] of CL) {
      fields[id] = String(b[id] ?? '');
      if (fields[id].length > 900) return send(res, 400, { error: `${label}: höchstens 900 Zeichen.` });
    }
    if (!changelogCard(fields, '')) return send(res, 400, { error: 'Bitte mindestens einen Punkt eintragen.' });
    const to = targets.map((t) => t.key).filter((k) => (Array.isArray(b.targets) ? b.targets : ['changelog']).includes(k));
    if (!to.length) return send(res, 400, { error: 'Bitte mindestens einen Kanal auswählen.' });
    const msg = await postChangelog(guild, fields, me.displayName, b.ping === true, to).catch((e) => {
      // 50035: Discord lehnt die Nachricht ab, meist weil alles zusammen über 4000 Zeichen hat
      throw e.code === 50035 ? Object.assign(new Error('Das Update ist zu lang für eine Discord-Nachricht. Bitte kürzen.'), { status: 400 }) : e;
    });
    if (b.template) { state.usedTemplates = [...new Set([...(state.usedTemplates ?? []), String(b.template).slice(0, 60)])].slice(-200); save(); }
    return send(res, 200, { url: msg.url, list: state.changelogs });
  }

  if (path === '/api/team/away' || path === '/api/team/away/end') {
    if (!canAway(me)) return send(res, 403, { error: 'Andere abmelden dürfen nur Founder, Discord Manager und Administratoren.' });
    if (req.method !== 'POST') return send(res, 405, { error: 'Nicht erlaubt' });
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'JSON erwartet' });
    const b = await jsonBody(req);
    if (!/^\d{17,20}$/.test(String(b.userId))) return send(res, 400, { error: 'Ungültige Angaben.' });
    if (path === '/api/team/away/end') {
      const err = await endAway(guild, String(b.userId), me);
      return err ? send(res, 409, { error: err }) : send(res, 200, { away: awayList() });
    }
    const member = await guild.members.fetch(String(b.userId)).catch(() => null);
    if (!member) return send(res, 404, { error: 'Diese Person ist nicht auf dem Server.' });
    const a = await setAway(member, { from: b.from || null, until: b.until, reason: b.reason }, me);
    return typeof a === 'string' ? send(res, 400, { error: a }) : send(res, 200, { away: awayList() });
  }

  if (path === '/api/team' || path === '/api/team/role' || path === '/api/server/update') {
    if (!canServer(me) && !grantable(me).length) return send(res, 403, { error: 'Keine Berechtigung für die Team-Verwaltung.' });
    if (req.method === 'GET' && path === '/api/team') return send(res, 200, await teamView(guild, me));
    if (req.method === 'POST' && path === '/api/team/role') {
      const { userId, role, add, announce } = await jsonBody(req);
      if (!/^\d{17,20}$/.test(String(userId)) || !ASSIGNABLE.includes(role)) return send(res, 400, { error: 'Ungültige Angaben.' });
      const member = await guild.members.fetch(String(userId)).catch(() => null);
      if (!member) return send(res, 404, { error: 'Diese Person ist nicht auf dem Server.' });
      const result = await setTeamRole(me, member, role, !!add);
      if (typeof result === 'string') return send(res, 409, { error: result });
      members.at = 0;
      const msg = add ? (announce ? await announceTeam(guild, member, role, { ...result, byName: me.displayName }) : null)
        : result.leftTeam ? await announceLeave(guild, member, [result.role.name], me.displayName) : null;
      return send(res, 200, { ok: true, announced: !!msg, leftTeam: !!result.leftTeam });
    }
    if (req.method === 'POST' && path === '/api/server/update') {
      if (!canServer(me)) return send(res, 403, { error: 'Nur Founder und Discord Manager.' });
      if (setupRunning) return send(res, 409, { error: 'Das Server-Update läuft bereits.' });
      setupRunning = true;
      try { return send(res, 200, { notes: await runSetup(guild, { wipe: false }) }); } finally { setupRunning = false; }
    }
    return send(res, 405, { error: 'Nicht erlaubt' });
  }

  const m = path.match(/^\/api\/tickets\/(\d{17,20})(?:\/(reply|claim|unclaim|close|close-request|assign))?$/);
  if (!m || !state.tickets[m[1]] || !ticketOk(me, state.tickets[m[1]])) return send(res, 404, { error: 'Ticket nicht gefunden' });
  const [, id, action] = m;
  if (req.method === 'GET' && !action) return send(res, 200, await ticketDetail(client, id, me));
  if (req.method !== 'POST' || !action) return send(res, 405, { error: 'Nicht erlaubt' });

  let err;
  if (action === 'reply') {
    const text = String((await jsonBody(req)).text ?? '').trim();
    if (!text || text.length > 1800) return send(res, 400, { error: 'Nachricht leer oder länger als 1800 Zeichen.' });
    err = await reply(client, id, me, text);
  } else if (action === 'assign') {
    err = await assign(client, id, me, String((await jsonBody(req)).userId ?? ''));
  } else {
    err = await { claim, unclaim, close, 'close-request': closeRequest }[action](client, id, me);
  }
  return err ? send(res, 409, { error: err }) : send(res, 200, { ok: true });
}

export function startWeb(client) {
  if (!process.env.DISCORD_CLIENT_SECRET) return console.log('Team-Panel aus: DISCORD_CLIENT_SECRET fehlt in .env.');
  const guild = client.guilds.cache.get(GUILD_ID);
  watchMail();
  setTeamCheck(canPanel);
  setInterval(() => tidyLogins(guild, canPanel).catch((e) => console.error('[konten]', e.message)), DAY).unref();
  const server = createServer((req, res) => handle(req, res, client, guild).catch((err) => {
    if (!err.status) console.error(err);
    if (!res.headersSent) send(res, err.status ?? 500, { error: err.status ? err.message : 'Interner Fehler' });
  }));
  attachMeet(server, guild, (req) => { const s = readSession(cookies(req)[C.apply]); return typeof s?.id === 'string' && s.id.startsWith('apply:') ? s.id.slice(6) : null; });
  server.listen(PORT, () => console.log(`Team-Panel: ${BASES.join(', ')} (Port ${PORT})`));
}
