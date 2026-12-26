// Ayvo Watch (watch.<domain>): Schwachstellen melden und bearbeiten. Oberfläche: Repository ayvohome/ayvo-watch, hier liegen Daten und Rechte.
// Melden darf jedes Server-Mitglied, jede Person sieht aber nur ihre eigenen Meldungen. Alles sehen und bearbeiten nur Cyber Security und die Gründer
// (canSecurity), dazu die offenen Funde des automatischen Sicherheits-Checks. Neues steht in #security-news.
import { escapeMarkdown } from 'discord.js';
import { MANAGER_ID, OWNER_ID } from './config.js';
import { limited } from './mail.js';
import { canSecurity, findingCode, newCode } from './secscan.js';
import { card, em, save, state, teamPing } from './ui.js';

state.watch ??= { next: 1, items: {} };
export const SEVERITY = { kritisch: { name: 'Kritisch', days: 2 }, hoch: { name: 'Hoch', days: 7 }, mittel: { name: 'Mittel', days: 30 }, niedrig: { name: 'Niedrig', days: 90 } };
export const STATUS = { neu: 'Neu', geprueft: 'Bestätigt', arbeit: 'In Arbeit', behoben: 'Behoben', abgelehnt: 'Kein Problem' };
export const KINDS = ['Zugriff ohne Erlaubnis', 'Daten sichtbar', 'Schadcode im Browser', 'Anmeldung oder Sitzung', 'Einstellung oder Server', 'Veraltete Software', 'Phishing oder Betrug', 'Sonstiges'];
export const SYSTEMS = ['Ayvo-App', 'Startseite', 'Team-Panel', 'Drive', 'Entwicklung', 'Beta-Portal', 'Webmail', 'Shop', 'Payment', 'Verwaltung', 'Partnerprogramm', 'Meet', 'Ayvo AI', 'KI-Hub', 'Server-Verwaltung', 'Discord', 'Sonstiges'];
/** Jede Meldung hat eine feste Kennung aus 8 Buchstaben, keine kommt doppelt vor. Ein übernommener Fund behält seine. */
const freeCode = () => newCode(new Set([...Object.values(state.watch.items).map((i) => i.code), ...Object.values(state.secscan.codes ?? {})]));
const codeOf = (i) => (i.code ??= i.scan ? findingCode(state.secscan, i.scan) : freeCode());
const CLOSED = new Set(['behoben', 'abgelehnt']), DAY = 86_400_000, HOUR = 3_600_000;

const bad = (error, field) => [400, { error, ...(field && { field }) }];
/** Text von außen: Länge begrenzen, Steuerzeichen weg. Angezeigt wird er in der Oberfläche nur als Text, nie als HTML. */
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '');
const row = (d) => { const label = clean(d?.label, 60).replaceAll('\n', ' '), value = clean(d?.value, 1000); return label && value ? { label, value } : null; };
const link = (v) => { try { const u = new URL(clean(v, 500)); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } };
const dueAt = (i) => i.at + SEVERITY[i.sev].days * DAY;
const mayRemove = (m) => [OWNER_ID, MANAGER_ID].includes(m.id) || ['founder', 'coFounder', 'securityLead'].some((k) => m.roles.cache.has(state.roles[k]));

function view(i, m, sec) {
  const own = i.by === m.id, closed = CLOSED.has(i.status);
  return { nr: i.nr, code: codeOf(i), title: i.title, system: i.system, kind: i.kind, sev: i.sev, status: i.status, at: i.at, updated: i.updated, closedAt: i.closedAt ?? null, due: closed ? null : dueAt(i),
    text: i.text, steps: i.steps, impact: i.impact, links: i.links, by: i.byName, own, owner: i.ownerName ?? null, ownerMe: !!i.owner && i.owner === m.id,
    data: i.data.map((d) => ({ id: d.id, label: d.label, value: d.value, by: d.byName, at: d.at, own: d.by === m.id })),
    talk: i.talk.filter((t) => sec || !t.intern).map((t) => ({ by: t.byName, at: t.at, text: t.text, ...(t.kind && { kind: t.kind }), ...(t.intern && { intern: true }), team: !!t.team, own: t.by === m.id })) };
}
const note = (i, m, text, sec) => i.talk.push({ by: m.id, byName: m.displayName, at: Date.now(), text, kind: 'verlauf', team: sec });

function create(b, m, sec) {
  const title = clean(b.title, 120).replaceAll('\n', ' '), text = clean(b.text, 6000);
  if (title.length < 5) return bad('Bitte gib einen kurzen Titel ein.', 'title');
  if (!SYSTEMS.includes(b.system)) return bad('Bitte wähle aus, wo die Schwachstelle steckt.', 'system');
  if (!KINDS.includes(b.kind)) return bad('Bitte wähle eine Art aus.', 'kind');
  if (!Object.hasOwn(SEVERITY, b.sev)) return bad('Bitte schätze ein, wie schlimm es ist.', 'sev');
  if (text.length < 20) return bad('Bitte beschreibe die Schwachstelle etwas genauer (mindestens 20 Zeichen).', 'text');
  const rawLinks = Array.isArray(b.links) ? b.links.filter((l) => clean(l, 500)).slice(0, 5) : [], links = rawLinks.map(link);
  if (links.includes(null)) return bad('Ein Link ist ungültig. Er muss mit https:// anfangen.', 'links');
  if (limited(`watch:${m.id}`, sec ? 60 : 10, DAY)) return [429, { error: 'Du hast heute schon viele Meldungen geschickt. Ergänze bitte eine bestehende oder versuche es morgen wieder.' }];
  const now = Date.now(), nr = state.watch.next++;
  const i = { nr, code: freeCode(), title, system: b.system, kind: b.kind, sev: b.sev, status: 'neu', text, steps: clean(b.steps, 4000), impact: clean(b.impact, 2000), links, by: m.id, byName: m.displayName, at: now, updated: now, rows: 0, data: [], talk: [] };
  for (const d of (Array.isArray(b.data) ? b.data : []).slice(0, 20).map(row).filter(Boolean)) i.data.push({ id: ++i.rows, ...d, by: m.id, byName: m.displayName, at: now });
  state.watch.items[nr] = i;
  return i;
}
function change(i, b, m) {
  const next = { status: b.status ?? i.status, sev: b.sev ?? i.sev }, told = [];
  if (!Object.hasOwn(STATUS, next.status) || !Object.hasOwn(SEVERITY, next.sev)) return bad('Diesen Wert gibt es nicht.');
  if (next.status !== i.status) { told.push(`Status: ${STATUS[i.status]} zu ${STATUS[next.status]}`); i.closedAt = CLOSED.has(next.status) ? Date.now() : null; }
  if (next.sev !== i.sev) told.push(`Stufe: ${SEVERITY[i.sev].name} zu ${SEVERITY[next.sev].name}`);
  Object.assign(i, next);
  if (b.take === true && i.owner !== m.id) { i.owner = m.id; i.ownerName = m.displayName; told.push(`${m.displayName} kümmert sich darum`); if (i.status === 'neu') i.status = 'geprueft'; }
  if (b.take === false && i.owner) { i.owner = null; i.ownerName = null; told.push('Niemand mehr zuständig'); }
  if (told.length) note(i, m, told.join(', '), true);
  return null;
}

/** Karte in #security-news. Einzelheiten stehen nur in Watch, damit nichts Vertrauliches im Chat landet. */
async function announce(guild, i) {
  const channel = guild.channels.cache.get(state.channels.securityNews);
  if (!channel) return;
  const url = process.env.WATCH_URL?.replace(/\/$/, '');
  await channel.send(card({ sections: [`## ${em('schloss')} Neue Meldung W-${i.nr}\n\`${codeOf(i)}\` · **${SEVERITY[i.sev].name}** · ${escapeMarkdown(i.title)}\n${i.system}, ${i.kind}. Gemeldet von ${escapeMarkdown(i.byName)}.${url ? `\n[In Watch öffnen](${url}/#W-${i.nr})` : ''}`],
    footer: `Ziel: behoben in ${SEVERITY[i.sev].days} Tagen. Einzelheiten bitte nur in Watch besprechen.` }));
  const ping = ['kritisch', 'hoch'].includes(i.sev) ? teamPing(['securityLead', 'security']) : { ids: [] };
  if (ping.ids.length) await channel.send({ content: `${ping.text} · bitte ansehen`, allowedMentions: { roles: ping.ids } });
}

/** /api/watch/<action>. m = angemeldetes Server-Mitglied, die Rechte werden bei jeder Anfrage neu geprüft. */
export async function watchApi(method, action, b, m, guild) {
  const sec = canSecurity(m), W = state.watch;
  const mine = () => Object.values(W.items).filter((i) => sec || i.by === m.id).sort((a, z) => z.nr - a.nr);
  if (method === 'GET' && action === 'list') {
    // Einträge von früher bekommen ihre Kennung beim ersten Ansehen, danach bleibt sie
    const before = Object.keys(state.secscan.codes ?? {}).length, old = Object.values(W.items).filter((i) => !i.code);
    old.forEach(codeOf); Object.keys(state.secscan.open).forEach((k) => findingCode(state.secscan, k, Object.values(W.items).map((i) => i.code)));
    if (old.length || Object.keys(state.secscan.codes ?? {}).length !== before) save();
    return [200, { me: { name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), security: sec, remove: mayRemove(m) }, now: Date.now(), severity: SEVERITY, status: STATUS, kinds: KINDS, systems: SYSTEMS, items: mine().map((i) => view(i, m, sec)),
      ...(sec && { scan: { at: state.secscan.at, items: Object.entries(state.secscan.open).map(([key, f]) => ({ key, code: findingCode(state.secscan, key, Object.values(W.items).map((i) => i.code)), sev: f.sev, title: f.title, fix: f.fix, url: f.url ?? null, at: f.at, nr: Object.values(W.items).find((i) => i.scan === key && !CLOSED.has(i.status))?.nr ?? null })) } }) }];
  }
  if (method !== 'POST' || !b || typeof b !== 'object' || Array.isArray(b)) return [405, { error: 'Nicht erlaubt' }];
  if (action === 'report') {
    const i = create(b, m, sec);
    if (Array.isArray(i)) return i;
    save();
    await announce(guild, i).catch((e) => console.error('Watch, Meldung im Discord:', e.message));
    return [200, view(i, m, sec)];
  }
  if (action === 'adopt') { // automatischen Fund als Meldung übernehmen
    const f = sec && typeof b.key === 'string' && Object.hasOwn(state.secscan.open, b.key) && state.secscan.open[b.key];
    if (!f) return [sec ? 404 : 403, { error: sec ? 'Diesen Fund gibt es nicht mehr.' : 'Das darf nur Cyber Security.' }];
    const old = Object.values(W.items).find((i) => i.scan === b.key && !CLOSED.has(i.status));
    if (old) return [200, view(old, m, sec)];
    const now = Date.now(), nr = W.next++;
    const i = W.items[nr] = { nr, code: findingCode(state.secscan, b.key), scan: b.key, title: clean(f.title, 120), system: 'Sonstiges', kind: /^(pkg:|node)/.test(b.key) ? 'Veraltete Software' : 'Einstellung oder Server', sev: Object.hasOwn(SEVERITY, f.sev) ? f.sev : 'mittel', status: 'geprueft', text: `${f.title}\n\nVorschlag: ${f.fix}`, steps: '', impact: '', links: f.url ? [f.url] : [], by: m.id, byName: 'Automatischer Check', at: now, updated: now, owner: m.id, ownerName: m.displayName, rows: 0, data: [], talk: [] };
    note(i, m, `${m.displayName} hat den Fund übernommen`, true); save();
    return [200, view(i, m, sec)];
  }
  const p = /^(\d{1,7})\/(talk|data|undata|change|remove)$/.exec(action), i = p && W.items[p[1]];
  if (!i || (!sec && i.by !== m.id)) return [404, { error: 'Diese Meldung gibt es nicht.' }]; // fremde Meldungen: gleiche Antwort wie nicht vorhanden
  if (p[2] === 'change') { if (!sec) return [403, { error: 'Das darf nur Cyber Security.' }]; const e = change(i, b, m); if (e) return e; }
  if (p[2] === 'remove') { if (!mayRemove(m)) return [403, { error: 'Löschen dürfen nur die Gründer und der Security Lead.' }]; delete W.items[i.nr]; save(); return [200, { ok: true }]; }
  if (p[2] === 'talk' || p[2] === 'data') {
    if (limited(`watch-add:${m.id}`, 120, HOUR)) return [429, { error: 'Das waren sehr viele Einträge. Bitte warte kurz.' }];
    if (p[2] === 'talk') {
      const text = clean(b.text, 3000);
      if (!text) return bad('Bitte schreib etwas.', 'text');
      if (i.talk.length >= 500) return bad('Diese Meldung hat schon sehr viele Einträge.');
      i.talk.push({ by: m.id, byName: m.displayName, at: Date.now(), text, team: sec && i.by !== m.id, ...(sec && b.intern === true && { intern: true }) });
    } else {
      const d = row(b);
      if (!d) return bad('Bitte Bezeichnung und Wert eintragen.', 'label');
      if (i.data.length >= 50) return bad('Mehr als 50 Angaben je Meldung sind nicht möglich.');
      i.data.push({ id: ++i.rows, ...d, by: m.id, byName: m.displayName, at: Date.now() });
    }
  }
  if (p[2] === 'undata') { const d = i.data.find((x) => x.id === b.id); if (!d) return [404, { error: 'Diese Angabe gibt es nicht mehr.' }]; if (!sec && d.by !== m.id) return [403, { error: 'Das hat jemand anderes eingetragen.' }]; i.data.splice(i.data.indexOf(d), 1); }
  i.updated = Date.now(); save();
  return [200, view(i, m, sec)];
}
