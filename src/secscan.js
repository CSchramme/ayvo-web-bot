// Sicherheits-Check: Der Bot prüft das eigene System alle 6 Stunden und postet neue Funde in #security-news (sehen nur Cyber Security und die Gründer).
// Geprüft werden: npm-Pakete gegen die öffentliche Datenbank OSV.dev (geschickt werden nur Paketname und Version), die Node-Version, die eigenen
// Websites (Zertifikat, HTTPS, Schutz-Header, versehentlich öffentliche Dateien), die Schlüssel in der .env (nur ob sie da und lang genug sind)
// und die Rechte auf dem Discord-Server. Nur eigene Adressen aus der .env, nur lesend, nichts wird ausprobiert oder verändert.
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:tls';
import { MessageFlags, PermissionFlagsBits as P, escapeMarkdown } from 'discord.js';
import { MANAGER_ID, OWNER_ID, SECURITY_SEE } from './config.js';
import { card, em, save, state, teamPing } from './ui.js';

// Schlüssel -> { sev, title, fix, url, at, posted }: was gerade offen ist. at: Zeitpunkt des letzten Laufs, skipped: was nicht prüfbar war
state.secscan ??= { at: 0, open: {}, skipped: [] };
const EVERY = 6 * 3_600_000;
/** Zufällige Kennung aus 8 Großbuchstaben. Ohne Vokale, damit keine Wörter entstehen und nichts mit 0 oder 1 verwechselt wird. */
export function newCode(taken = new Set()) {
  const abc = 'BCDFGHJKLMNPQRSTVWXZ';
  for (;;) { const c = Array.from({ length: 8 }, () => abc[randomInt(abc.length)]).join(''); if (!taken.has(c)) return c; }
}
/** Kennung eines automatischen Funds. Sie bleibt gemerkt: Taucht derselbe Fund später wieder auf, heißt er wieder so. */
export function findingCode(scan, key, taken) {
  scan.codes ??= {};
  if (!Object.hasOwn(scan.codes, key)) scan.codes[key] = newCode(new Set([...Object.values(scan.codes), ...(taken ?? [])]));
  return scan.codes[key];
}
const SEV = { kritisch: 0, hoch: 1, mittel: 2, niedrig: 3 };
const UA = 'Sicherheitscheck/1.0';
const http = (url, opt = {}) => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12_000), ...opt, headers: { 'User-Agent': UA, ...opt.headers } });
/** fn auf alle anwenden, höchstens n gleichzeitig. */
async function pool(list, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } }));
  return out;
}

export const canSecurity = (m) => [OWNER_ID, MANAGER_ID].includes(m.id) || SECURITY_SEE.some((k) => m.roles.cache.has(state.roles[k]));

// ---------- Pakete ----------
const LOCKS = [['Bot und Websites', '../package-lock.json'], ['Desktop-App', '../desktop/package-lock.json'], ['Ayvo Payment', '../payment/package-lock.json']];
/** Pakete aus einer package-lock.json: [{ name, version }]. Reine Entwickler-Pakete laufen nirgends mit, nur Electron steckt in der Desktop-App. */
export function lockPackages(lock) {
  const seen = new Map();
  for (const [path, p] of Object.entries(lock.packages ?? {})) {
    const name = p.name ?? path.split('node_modules/').at(-1);
    if (!path || !p.version || p.link || (p.dev && name !== 'electron')) continue;
    seen.set(`${name}@${p.version}`, { name, version: p.version });
  }
  return [...seen.values()];
}
const LEVEL = { CRITICAL: 'kritisch', HIGH: 'hoch', MODERATE: 'mittel', MEDIUM: 'mittel', LOW: 'niedrig' };
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.replace(/^v/, '').split(/[.-]/).map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
/** Ein Eintrag aus OSV.dev -> Fund. Die kleinste Version mit Fix, die über der eigenen liegt. */
export function osvFinding(project, pkg, v) {
  const fixed = (v.affected ?? []).filter((a) => a.package?.name === pkg.name).flatMap((a) => a.ranges ?? []).flatMap((r) => r.events ?? []).map((e) => e.fixed)
    .filter((f) => f && newer(f, pkg.version)).sort((a, b) => (newer(a, b) ? 1 : -1))[0];
  const cve = v.aliases?.find((x) => x.startsWith('CVE-'));
  return [`pkg:${project}:${pkg.name}:${v.id}`, {
    sev: v.id.startsWith('MAL-') ? 'kritisch' : LEVEL[v.database_specific?.severity] ?? 'mittel',
    group: `${pkg.name} ${pkg.version} (${project})`, // mehrere Lücken im selben Paket stehen in einer Zeile
    title: `${pkg.name} ${pkg.version} (${project}): ${String(v.summary ?? v.id).slice(0, 160)}${cve ? ` (${cve})` : ''}`,
    fix: fixed ? `Auf ${fixed} oder neuer aktualisieren.` : 'Noch kein Fix bekannt, Paket ersetzen oder beobachten.', url: `https://osv.dev/vulnerability/${v.id}`,
  }];
}
async function packages(project, file) {
  const list = lockPackages(JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')));
  const post = async (path, body) => { const r = await http(`https://api.osv.dev/v1/${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error(`OSV.dev antwortet mit ${r.status}`); return r.json(); };
  const hits = [];
  for (let i = 0; i < list.length; i += 500) {
    const part = list.slice(i, i + 500);
    const { results } = await post('querybatch', { queries: part.map((p) => ({ package: { name: p.name, ecosystem: 'npm' }, version: p.version })) });
    results.forEach((r, k) => (r.vulns ?? []).forEach((v) => hits.push([part[k], v.id])));
  }
  return pool(hits, 6, async ([p, id]) => osvFinding(project, p, await post(`vulns/${encodeURIComponent(id)}`)));
}
async function nodeVersion() {
  const r = await http('https://nodejs.org/dist/index.json');
  if (!r.ok) throw new Error(`nodejs.org antwortet mit ${r.status}`);
  const major = process.version.split('.')[0];
  const next = (await r.json()).find((x) => x.version.startsWith(`${major}.`) && x.security && newer(x.version, process.version));
  return next ? [['node', { sev: 'hoch', title: `Node.js ${process.version} ist veraltet, es gibt ein Sicherheits-Update`, fix: `Bot neu bauen, damit er mindestens ${next.version} bekommt: docker compose build --pull bot`, url: 'https://nodejs.org/en/blog/vulnerability' }]] : [];
}

// ---------- Websites ----------
const URL_KEYS = ['PUBLIC_URL', 'DEV_URL', 'DRIVE_URL', 'BETA_URL', 'MAIL_URL', 'SHOP_URL', 'VERWALTUNG_URL', 'PARTNER_URL', 'DEMO_URL', 'MEET_URL', 'API_URL', 'AI_URL', 'WATCH_URL', 'WEBSITES_URL', 'GESETZ_URL'];
/** Eigene Hostnamen aus der .env. SECURITY_URLS ergänzt weitere, z.B. Ayvo Payment. */
export function ownHosts(env = process.env) {
  const urls = [...URL_KEYS.map((k) => env[k]), ...String(env.WEB_URLS ?? '').split(','), ...String(env.SECURITY_URLS ?? '').split(',')].map((u) => u?.trim()).filter(Boolean);
  const hosts = new Set();
  for (const u of urls) { const x = URL.canParse(u) && new URL(u); if (x && x.protocol === 'https:') { hosts.add(x.hostname); if (x.hostname.startsWith('team.')) hosts.add(x.hostname.slice(5)); } }
  return [...hosts];
}
const certDays = (host) => new Promise((ok, no) => {
  const s = connect({ host, port: 443, servername: host, timeout: 12_000 }, () => { const c = s.getPeerCertificate(); s.end(); ok((new Date(c.valid_to) - Date.now()) / 86_400_000); });
  s.on('error', no); s.on('timeout', () => { s.destroy(); no(new Error('Zeitüberschreitung')); });
});
// Dateien, die nie öffentlich sein dürfen, mit einem Muster aus ihrem Inhalt: So zählt eine normale Startseite unter der Adresse nicht als Fund.
const SECRETS = [['/.env', /^[A-Z][A-Z0-9_]+=/m], ['/.git/config', /^\[core\]/m], ['/data/state.json', /"(?:tickets|sessions|channels)"\s*:/], ['/docker-compose.yml', /^services:/m], ['/package-lock.json', /"lockfileVersion"/]];
/** Antwort-Header einer Seite -> Funde. */
export function headerFindings(host, h) {
  const out = [], csp = h.get('content-security-policy') ?? '';
  const add = (id, sev, title, fix) => out.push([`web:${host}:${id}`, { sev, title: `${host}: ${title}`, fix, url: `https://${host}/` }]);
  if (!h.get('strict-transport-security')) add('hsts', 'niedrig', 'Browser werden nicht fest auf HTTPS gestellt (HSTS fehlt)', 'Im Caddyfile den Header Strict-Transport-Security setzen.');
  if (!csp) add('csp', 'mittel', 'keine Content-Security-Policy, eingeschleuste Skripte würden laufen', 'Header Content-Security-Policy setzen.');
  else if (/script-src[^;]*'unsafe-eval'/.test(csp)) add('eval', 'niedrig', 'die Content-Security-Policy erlaubt unsafe-eval', 'unsafe-eval aus script-src entfernen, wenn möglich.');
  if (!/frame-ancestors/.test(csp) && !h.get('x-frame-options')) add('frame', 'mittel', 'fremde Seiten können sie einbetten (Clickjacking)', "frame-ancestors 'none' oder 'self' in die Content-Security-Policy.");
  if (h.get('x-content-type-options') !== 'nosniff') add('nosniff', 'niedrig', 'X-Content-Type-Options fehlt', 'Header X-Content-Type-Options: nosniff setzen.');
  if (/\d/.test(h.get('server') ?? '') || h.get('x-powered-by')) add('banner', 'niedrig', 'verrät die eingesetzte Software im Header', 'Server-Version und X-Powered-By ausblenden.');
  return out;
}
async function website(host) {
  const out = [];
  const add = (id, sev, title, fix) => out.push([`web:${host}:${id}`, { sev, title: `${host}: ${title}`, fix, url: `https://${host}/` }]);
  let days;
  try { days = await certDays(host); } catch (e) {
    if (!/CERT|SELF_SIGNED|UNABLE_TO|ALTNAME/.test(e.code ?? '')) throw e; // nicht erreichbar ist kein Sicherheitsfund
    add('cert', 'hoch', 'das Zertifikat ist ungültig oder abgelaufen', 'Caddy-Protokoll prüfen, DNS muss auf den Server zeigen.');
    return out;
  }
  if (days < 14) add('cert', 'hoch', `das Zertifikat läuft in ${Math.max(0, Math.floor(days))} Tagen ab und wurde nicht erneuert`, 'Caddy-Protokoll prüfen: docker compose logs caddy');
  let res = await http(`https://${host}/`);
  for (let i = 0; i < 3 && res.status >= 300 && res.status < 400; i++) { // Weiterleitung nur auf derselben Adresse folgen (z.B. zum Login)
    const to = new URL(res.headers.get('location') ?? '/', res.url || `https://${host}/`);
    if (to.hostname !== host || to.protocol !== 'https:') break;
    res = await http(to);
  }
  if (res.status < 500 && (res.headers.get('content-type') ?? '').includes('html')) out.push(...headerFindings(host, res.headers));
  await res.body?.cancel().catch(() => {});
  const plain = await http(`http://${host}/`).catch(() => null); // Port 80 zu ist auch in Ordnung
  if (plain && !(plain.status >= 300 && plain.status < 400 && plain.headers.get('location')?.startsWith('https://'))) add('http', 'mittel', 'antwortet unverschlüsselt über http', 'http im Caddyfile auf https weiterleiten.');
  await plain?.body?.cancel().catch(() => {});
  for (const [path, re] of SECRETS) {
    const r = await http(`https://${host}${path}`);
    if (r.status === 200 && re.test((await r.text()).slice(0, 200_000))) add(`file:${path}`, 'kritisch', `${path} ist öffentlich abrufbar`, 'Sofort sperren und alle Schlüssel darin erneuern.');
    else await r.body?.cancel().catch(() => {});
  }
  return out;
}

// ---------- Einstellungen und Discord ----------
/** Schlüssel aus der .env: nur ob sie lang genug sind. Der Wert steht nie im Fund. */
export function envFindings(env = process.env) {
  const out = [];
  for (const k of ['SESSION_SECRET', 'VAULT_SECRET', 'MAIL_SECRET', 'SHOP_SECRET', 'MEET_TURN_SECRET', 'APP_API_KEY']) {
    const v = env[k]?.trim();
    if (v && (v.length < 24 || new Set(v).size < 8)) out.push([`env:${k}`, { sev: 'hoch', title: `${k} in der .env ist zu schwach`, fix: k === 'SESSION_SECRET' || k === 'APP_API_KEY' || k === 'MEET_TURN_SECRET' ? 'Neuen Wert setzen: openssl rand -hex 32' : 'Nicht einfach tauschen: Damit sind gespeicherte Daten verschlüsselt. Vorher den Wechsel planen.' }]);
  }
  if (env.PUBLIC_URL?.startsWith('http://') && !/^http:\/\/(localhost|127\.)/.test(env.PUBLIC_URL)) out.push(['env:http', { sev: 'hoch', title: 'PUBLIC_URL ist unverschlüsselt (http)', fix: 'In der .env auf https umstellen.' }]);
  return out;
}
/** Tägliche Sicherung (umzug/taeglich.sh schreibt den Stand). Gibt es die Datei nicht, ist sie auf diesem Server nicht eingerichtet. */
export function backupFindings(file = new URL('../data/sicherung.json', import.meta.url), now = Date.now()) {
  if (!existsSync(file)) return [];
  const at = Number(JSON.parse(readFileSync(file, 'utf8')).at) || 0;
  return now - at < 36 * 3_600_000 ? [] : [['backup:alt', { sev: 'hoch', title: 'Die tägliche Sicherung des Servers ist ausgefallen', fix: 'Auf dem Server nachsehen: `systemctl status ayvo-sicherung` und /var/backups/ayvo/letzter-lauf.log' }]];
}
const DANGER = [['Administrator', P.Administrator], ['Server verwalten', P.ManageGuild], ['Rollen verwalten', P.ManageRoles], ['Kanäle verwalten', P.ManageChannels], ['Webhooks verwalten', P.ManageWebhooks], ['Mitglieder bannen', P.BanMembers], ['Mitglieder kicken', P.KickMembers], ['@everyone erwähnen', P.MentionEveryone]];
const INTERNAL = ['teamChat', 'ticketLog', 'leadChat', 'managementChat', 'applications', 'complaints', 'betaRequests', 'securityNews', 'securityChat', 'securityApps'];
export function discordFindings(guild) {
  const out = [], all = guild.roles.everyone, known = new Set(Object.values(state.roles));
  const bad = DANGER.filter(([, bit]) => all.permissions.has(bit, false)).map(([n]) => n);
  if (bad.length) out.push(['dc:everyone', { sev: 'kritisch', title: `Jedes Mitglied hat gefährliche Rechte: ${bad.join(', ')}`, fix: 'In den Server-Einstellungen bei @everyone abschalten.' }]);
  if (!guild.mfaLevel) out.push(['dc:2fa', { sev: 'mittel', title: 'Moderieren geht ohne Zwei-Faktor-Anmeldung', fix: 'Server-Einstellungen, Sicherheit: 2FA für Moderation verlangen (kann nur der Server-Inhaber).' }]);
  for (const r of guild.roles.cache.values()) {
    if (r.id === all.id || !r.permissions.has(P.Administrator) || known.has(r.id)) continue;
    if (r.managed && guild.members.me?.roles.cache.has(r.id)) continue; // die eigene Rolle des Bots
    out.push([`dc:admin:${r.id}`, { sev: r.managed ? 'mittel' : 'hoch', title: `Die Rolle „${r.name}“ hat Administrator${r.managed ? ' (anderer Bot)' : ', steht aber nicht in der Konfiguration'}`, fix: r.managed ? 'Dem Bot nur die Rechte geben, die er braucht.' : 'Prüfen, wer sie angelegt hat, und das Recht entfernen.' }]);
  }
  for (const k of INTERNAL) {
    const c = guild.channels.cache.get(state.channels[k]);
    if (c?.permissionsFor(all)?.has(P.ViewChannel)) out.push([`dc:open:${k}`, { sev: 'hoch', title: `Der interne Kanal #${c.name} ist für alle sichtbar`, fix: 'Kanalrechte zurücksetzen: /server update' }]);
  }
  return out;
}

// ---------- Lauf ----------
/** Funde eines Laufs einarbeiten. groups: [{ prefix, name, items: [[Schlüssel, Fund]] oder null }]. Konnte eine Gruppe nicht geprüft werden (null),
 *  bleiben ihre bisherigen Funde offen, statt fälschlich als behoben zu gelten. Gibt die behobenen Funde zurück. */
export function mergeFindings(scan, groups, now = Date.now()) {
  const gone = [];
  for (const g of groups.filter((x) => x.items)) {
    const found = new Map(g.items);
    for (const k of Object.keys(scan.open)) if (k.startsWith(g.prefix) && !found.has(k)) { if (scan.open[k].posted) gone.push(scan.open[k]); delete scan.open[k]; }
    for (const [k, f] of found) scan.open[k] = { ...f, code: findingCode(scan, k, Object.values(state.watch?.items ?? {}).map((i) => i.code)), at: scan.open[k]?.at ?? now, posted: scan.open[k]?.posted ?? false };
  }
  Object.assign(scan, { at: now, skipped: groups.filter((g) => !g.items).map((g) => g.name) });
  return gone;
}
const sorted = (list) => [...list].sort((a, b) => SEV[a.sev] - SEV[b.sev] || a.at - b.at);
const CAP = { kritisch: 'Kritisch', hoch: 'Hoch', mittel: 'Mittel', niedrig: 'Niedrig' };
const entry = (f) => `**${CAP[f.sev]}** · ${escapeMarkdown(f.title)}\n${f.code && !(f.n > 1) ? `\`${f.code}\` · ` : ''}${f.fix}${f.url ? ` [Mehr dazu](${f.url})` : ''}`;
/** Mehrere Lücken im selben Paket zusammenfassen. Die schwerste steht vorn, ihr Fix gilt meist für alle. */
export function grouped(list) {
  const out = new Map();
  for (const f of sorted(list)) {
    const k = f.group ?? f.title, g = out.get(k);
    if (g) g.n++; else out.set(k, { ...f, n: 1 });
  }
  return [...out.values()].map((g) => (g.n > 1 ? { ...g, title: `${g.title}, dazu ${g.n - 1} weitere ${g.n === 2 ? 'Lücke' : 'Lücken'} in diesem Paket` } : g));
}
/** Einträge auf Abschnitte verteilen, damit eine Karte unter dem Limit von Discord (4000 Zeichen) bleibt. */
function pack(list, room = 3400) {
  const out = []; let size = 0;
  for (const f of list) { const t = entry(f); if (size + t.length > room) break; out.push(t); size += t.length + 2; }
  return { text: out.join('\n\n'), rest: list.length - out.length };
}

async function post(guild, gone) {
  const channel = guild.channels.cache.get(state.channels.securityNews);
  const fresh = sorted(Object.values(state.secscan.open).filter((f) => !f.posted));
  if (!channel || (!fresh.length && !gone.length)) return 0; // ohne Kanal bleibt posted aus, nach /server update kommt alles nach
  const { text, rest } = pack(grouped(fresh));
  await channel.send(card({
    sections: [`## ${em('schloss')} Sicherheits-Check\n${fresh.length ? `${fresh.length} ${fresh.length === 1 ? 'neuer Fund' : 'neue Funde'}` : 'Keine neuen Funde'}, ${Object.keys(state.secscan.open).length} insgesamt offen.`,
      ...(text ? [text + (rest ? `\n\nund ${rest} weitere, alle mit \`/sicherheit offen\`` : '')] : []),
      ...(gone.length ? [`${em('erfolg')} **Behoben**\n${gone.slice(0, 5).map((f) => `- ${escapeMarkdown(f.title).slice(0, 80)}`).join('\n')}${gone.length > 5 ? `\n- und ${gone.length - 5} weitere` : ''}`] : [])],
    footer: 'Automatische Prüfung alle 6 Stunden. Bitte nicht außerhalb von Cyber Security teilen, solange etwas offen ist.',
  }));
  const ping = fresh.some((f) => SEV[f.sev] <= 1) ? teamPing(['securityLead', 'security']) : { ids: [] };
  if (ping.ids.length) await channel.send({ content: `${ping.text} · bitte ansehen`, allowedMentions: { roles: ping.ids } }).catch(console.error);
  for (const f of fresh) f.posted = true;
  save();
  return fresh.length;
}

let running = null;
/** Alles prüfen und Neues posten. Läuft schon eine Prüfung, wartet man auf dieselbe. */
export function securityScan(guild) {
  running ??= scan(guild).finally(() => { running = null; });
  return running;
}
async function scan(guild) {
  const group = async (prefix, name, fn) => ({ prefix, name, items: await Promise.resolve().then(fn).catch((e) => { console.error(`Sicherheits-Check, ${name}:`, e.message); return null; }) });
  const locks = LOCKS.filter(([, f]) => existsSync(new URL(f, import.meta.url)));
  const groups = [
    await group('env:', 'Einstellungen', () => envFindings()),
    await group('backup:', 'Sicherung', () => backupFindings()),
    await group('dc:', 'Discord-Rechte', () => discordFindings(guild)),
    await group('node', 'Node-Version', nodeVersion),
    ...await pool(locks, 2, ([name, f]) => group(`pkg:${name}:`, `Pakete ${name}`, () => packages(name, f))),
    ...await pool(ownHosts(), 4, (h) => group(`web:${h}:`, h, () => website(h))),
  ];
  // Adressen, die nicht mehr in der .env stehen: Funde ohne Meldung vergessen
  const hosts = new Set(ownHosts());
  for (const k of Object.keys(state.secscan.open)) if (k.startsWith('web:') && !hosts.has(k.split(':')[1])) delete state.secscan.open[k];
  const gone = mergeFindings(state.secscan, groups);
  save();
  return { fresh: await post(guild, gone), gone: gone.length, open: Object.keys(state.secscan.open).length, skipped: state.secscan.skipped };
}

/** Nach dem Start (mit Abstand, damit alles läuft) und dann alle 6 Stunden. Ein Neustart kurz nach einer Prüfung löst keine neue aus. */
export function startSecurityScan(guild) {
  const due = () => { if (Date.now() - state.secscan.at >= EVERY) securityScan(guild).catch((e) => console.error('Sicherheits-Check:', e.message)); };
  setTimeout(due, 3 * 60_000).unref();
  setInterval(due, 15 * 60_000).unref();
}

/** /sicherheit pruefen | offen */
export async function securityCommand(i) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  if (!canSecurity(i.member)) return i.editReply(`${em('schloss')} Das ist nur für Cyber Security und die Gründer.`);
  const missed = () => (state.secscan.skipped.length ? `\nNicht prüfbar: ${state.secscan.skipped.join(', ')}.` : '');
  if (i.options.getSubcommand() === 'pruefen') {
    const r = await securityScan(i.guild);
    return i.editReply(`${em('erfolg')} Geprüft: ${r.fresh} neu, ${r.gone} behoben, ${r.open} offen.${r.fresh ? ` Die neuen stehen in <#${state.channels.securityNews}>.` : ''}${missed()}`.slice(0, 2000));
  }
  const list = sorted(Object.values(state.secscan.open));
  if (!state.secscan.at) return i.editReply(`${em('info')} Es lief noch keine Prüfung. Starte eine mit \`/sicherheit pruefen\`.`);
  const { text, rest } = pack(grouped(list));
  const { flags, ...v } = card({ sections: [`## ${em('schloss')} Offene Funde: ${list.length}\nZuletzt geprüft <t:${Math.floor(state.secscan.at / 1000)}:R>.${missed()}`, ...(text ? [text + (rest ? `\n\nund ${rest} weitere mit niedrigerer Stufe` : '')] : [])] });
  return i.editReply({ ...v, flags: MessageFlags.IsComponentsV2 });
}
