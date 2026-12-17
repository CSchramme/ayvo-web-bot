// Selbsttest ohne Discord-Verbindung: prüft config.js und baut alle Panels einmal komplett.
// Aufruf: npm run check
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { CALLS, CATEGORIES, DUTIES, ROLES, STAFF, TICKET_TYPES } from '../src/config.js';
import { COMMANDS, HELP } from '../src/commands.js';
import { faqPanel, honeypotPanel, linksPanel, rolesPanel, rulesPanel, supportPanel, teamInfoPanel, welcomePanel } from '../src/content.js';
import { asset, card, em, state } from '../src/ui.js';
import { commandsHtml, newSession, readSession } from '../src/web.js';
import { ticketScope } from '../src/tickets.js';
import { grantable } from '../src/team.js';
import { validateApplication } from '../src/apply.js';
import { validateTeamData } from '../src/teamdata.js';
import { PermissionFlagsBits as P } from 'discord.js';
import { catalog, ibanOk, placeOrder, publicCatalog } from '../src/shop.js';
import * as wl from '../src/warteliste.js';
import { closeMix, flushMix, mixIn, toWav } from '../src/protokoll.js';
import { codeFor } from '../src/demoapp.js';
import { publicStats } from '../src/discordstats.js';
import { asStream, chatTier, fromAnthropic, fromGemini, modelList, toAnthropic, toGemini } from '../src/aihub.js';
import { Mixer, down as meetDown, up as meetUp } from '../src/meet.js';
import { NDA_SECTIONS, ndaPdf as betaNdaPdf, signNda, signedNda } from '../src/nda.js';
import { clean as cleanReply, submit as submitSupport, supportMailEnabled } from '../src/websupport.js';

// Schlüssel eindeutig, Rechte verweisen nur auf existierende Rollen
const roleKeys = new Set(ROLES.map((r) => r.key));
assert.equal(roleKeys.size, ROLES.length, 'doppelter Rollen-Key');
const chans = CATEGORIES.flatMap((c) => [c, ...c.channels]);
assert.equal(new Set(chans.map((c) => c.key)).size, chans.length, 'doppelter Kanal-Key');
for (const c of chans) for (const k of Object.keys(c.perms ?? {})) assert.ok(k === 'everyone' || roleKeys.has(k) || /^[0-9]{17,20}$/.test(k), `${c.key}: unbekannte Rolle ${k}`); // oder Discord-ID einer Person
for (const k of STAFF) assert.ok(roleKeys.has(k), `STAFF: ${k}`);
assert.deepEqual(ROLES.filter((r) => r.perms.includes(8n)).map((r) => r.key), ['founder', 'coFounder'], 'Administrator nur Founder und Co-Founder');
for (const k of ['welcome', 'rules', 'news', 'changelog', 'roles', 'general', 'support', 'ticketLog', 'updates', 'waitingRoom', 'catSupport']) {
  assert.ok(chans.some((c) => c.key === k), `Kanal ${k} wird vom Code benötigt`);
}

// Seite /befehle: jeder Befehl erklärt, jede Team-Rolle mit Zuständigkeit, /call-Texte passen in Discords Auswahl
assert.deepEqual(HELP.flatMap((g) => Object.keys(g[3])).sort(), COMMANDS.map((c) => c.name).sort(), 'HELP in commands.js: Befehl ohne Erklärung');
assert.deepEqual(DUTIES.flatMap((d) => d[1].map(([k]) => k)).sort(), [...STAFF, 'founder', 'coFounder'].sort(), 'DUTIES in config.js: Team-Rolle fehlt');
for (const [k, text] of CALLS) assert.ok(roleKeys.has(k) && text.length <= 100, `CALLS: ${k}`);
assert.match(commandsHtml(), /Wer ist wofür zuständig/);

// Alle referenzierten Emojis und Header existieren als Datei
const emojis = readdirSync(asset('emojis')).map((f) => f.replace(/\.png$/, ''));
const used = [...Object.values(TICKET_TYPES).map((t) => t.emoji), ...ROLES.filter((r) => r.ping).map((r) => r.ping.emoji),
  'mikrofon', 'fehler', 'ayvo', 'neu', 'verbessert', 'behoben', 'entfernt', 'version', 'erfolg', 'info', 'schloss', 'support', 'ticket', 'warnung', 'regeln'];
for (const r of ROLES) if (r.icon) used.push(r.icon); // Rollen-Icons kommen aus den Emoji-Bildern
for (const e of used) assert.ok(emojis.includes(e === 'ayvo' ? e : `ayvo_${e}`), `Emoji fehlt: ${e}`);
for (const v of ['warteraum', 'erinnerung']) assert.ok(existsSync(asset(`voice/${v}.ogg`)), `Ansage fehlt: ${v}`);
for (const h of ['willkommen', 'regeln', 'rollen', 'support', 'ankuendigung', 'changelog']) assert.ok(existsSync(asset(`headers/${h}.png`)), `Header fehlt: ${h}`);

// Panels mit Fake-IDs bauen; toJSON() validiert gegen die Discord-Limits
emojis.forEach((n, i) => { state.emojis[n] = String(1e17 + i); });
chans.forEach((c, i) => { state.channels[c.key] = String(2e17 + i); });
assert.match(em('neu'), /^<:ayvo_neu:\d+>$/);
for (const p of [welcomePanel(), rulesPanel(), linksPanel(), faqPanel(), honeypotPanel(), rolesPanel(), supportPanel(), teamInfoPanel(), card({ sections: ['x'] })]) {
  const json = p.components.map((c) => c.toJSON());
  assert.ok(JSON.stringify(json).length > 50);
}
// Team-Panel-Sitzung: gültig, manipuliert, abgelaufen, fremde Daten mit altem Siegel
const sess = newSession('123', 1000);
assert.equal(readSession(sess, 2000)?.id, '123');
assert.equal(readSession(`${sess.slice(0, -3)}abc`, 2000), null);
assert.equal(readSession(sess, 1000 + 8 * 86_400_000), null);
const forged = Buffer.from(JSON.stringify({ id: '999', exp: 9e15 })).toString('base64url');
assert.equal(readSession(`${forged}.${sess.split('.')[1]}`, 2000), null);
assert.equal(readSession(undefined), null);

// Team-Panel: reine Developer sehen nur ihre Ticket-Kategorien, alle anderen Team-Rollen alles
ROLES.forEach((r, i) => { state.roles[r.key] = String(3n * 10n ** 17n + BigInt(i)); }); // BigInt: 3e17 + i wäre ungenau
const fake = (keys, admin = false) => ({ roles: { cache: new Map(keys.map((k) => [state.roles[k], {}])) }, permissions: { has: () => admin } });
assert.deepEqual(ticketScope(fake(['developer'])), ['bug', 'tech']);
assert.equal(ticketScope(fake(['developer', 'support'])), null);
assert.equal(ticketScope(fake(['moderator'])), null);
assert.equal(ticketScope(fake(['developer'], true)), null);
assert.deepEqual(ticketScope(fake(['devLead'])), ['bug', 'tech']);

// Rollenvergabe: Rollen verwalten = alles unter der eigenen Rolle, Leitung = nur das eigene Team, sonst nichts
const pos = Object.fromEntries(ROLES.map((r, i) => [r.key, ROLES.length - i]));
const guildRoles = new Map(ROLES.map((r) => [state.roles[r.key], { position: pos[r.key], editable: true }]));
const actor = (keys, perms = []) => ({
  id: 'a', permissions: { has: (p) => perms.includes(p) }, guild: { ownerId: 'o', roles: { cache: guildRoles } },
  roles: { cache: new Map(keys.map((k) => [state.roles[k], {}])), highest: { position: Math.max(...keys.map((k) => pos[k])) } },
});
const mgmt = grantable(actor(['management'], [P.ManageRoles]));
assert.ok(mgmt.includes('devLead') && mgmt.includes('customer') && !mgmt.includes('management') && !mgmt.includes('manager') && !mgmt.includes('founder'));
assert.ok(grantable(actor(['manager'], [P.ManageRoles])).includes('management'));
assert.ok(!grantable(actor([], [P.Administrator])).includes('team'), 'Ayvo Team wird nie von Hand vergeben');
assert.deepEqual(grantable(actor(['supportLead', 'support'])), ['support', 'supportTrial']);
assert.deepEqual(grantable(actor(['modLead', 'moderator'])), ['moderator']);
assert.deepEqual(grantable(actor(['moderator', 'support'])), []);
assert.ok(grantable(actor(['founder'], [P.Administrator])).includes('founder'));

// Bewerbungsformular: Pflichtfelder, Grenzen, Einwilligung
const appl = { name: 'Max', age: 19, position: 'Support', hours: '10 Stunden', about: 'x'.repeat(30), motivation: 'y'.repeat(30), consent: true };
assert.equal(typeof validateApplication(appl), 'object');
assert.equal(validateApplication(appl).experience, '');
assert.equal(typeof validateApplication({ ...appl, age: 12 }), 'string');
assert.equal(typeof validateApplication({ ...appl, age: '19abc' }), 'string');
assert.equal(typeof validateApplication({ ...appl, position: 'Chef' }), 'string');
assert.equal(typeof validateApplication({ ...appl, about: 'kurz' }), 'string');
assert.equal(typeof validateApplication({ ...appl, consent: 'true' }), 'string');
assert.equal(typeof validateApplication(null), 'string');

// Teamdaten: Vorname und Alter Pflicht, Nachname und Sprachen optional, Einwilligung nötig
const td = { firstName: 'Lea', age: 19, availability: 'abends', consent: true };
assert.deepEqual(validateTeamData(td), { firstName: 'Lea', lastName: '', age: 19, availability: 'abends', languages: '' });
assert.equal(typeof validateTeamData({ ...td, firstName: 'L' }), 'string');
assert.equal(typeof validateTeamData({ ...td, age: 12.5 }), 'string');
assert.equal(typeof validateTeamData({ ...td, consent: false }), 'string');
assert.equal(typeof validateTeamData({ ...td, lastName: 'x'.repeat(61) }), 'string');

// Schreibrechte wie Discord rechnen (Rollenrechte, dann @everyone-Overwrite, dann Rollen-Overwrites): Support, Trainees und
// Moderation schreiben nur in der Community, in #beta-feedback und in #team-chat, nie in #team-info, Logs oder Info-Kanälen.
const merged = (...sets) => {
  const m = {};
  for (const s of sets) for (const [k, v] of Object.entries(s ?? {})) {
    const allow = v.allow ?? [], deny = v.deny ?? [];
    m[k] = { allow: [...(m[k]?.allow ?? []).filter((x) => !deny.includes(x)), ...allow], deny: [...(m[k]?.deny ?? []).filter((x) => !allow.includes(x)), ...deny] };
  }
  return m;
};
const can = (keys, ow, perm) => {
  let has = keys.some((k) => ROLES.find((r) => r.key === k).perms.includes(perm));
  if (ow.everyone?.deny?.includes(perm)) has = false;
  if (ow.everyone?.allow?.includes(perm)) has = true;
  const own = keys.map((k) => ow[k]).filter(Boolean);
  if (own.some((o) => o.deny?.includes(perm))) has = false;
  if (own.some((o) => o.allow?.includes(perm))) has = true;
  return has;
};
const writable = (role) => CATEGORIES.flatMap((cat) => cat.channels.filter((c) => !c.voice && !c.stage)
  .filter((c) => { const ow = merged(cat.perms, c.perms); const keys = [role, 'member', 'team']; return can(keys, ow, P.ViewChannel) && can(keys, ow, P.SendMessages); })
  .map((c) => c.key));
for (const role of ['support', 'supportTrial', 'devTrial', 'moderator']) {
  assert.deepEqual(writable(role), ['honeypot', 'general', 'counting', 'setups', 'ideas', 'offtopic', 'betaFeedback', 'teamChat'], `${role} schreibt zu viel`);
}

// Drive als WebDAV, so wie der Windows-Explorer fragt: leer anlegen, Inhalt schreiben, Ordner, Umbenennen, Verschieben, Kopieren, Löschen
{
  const { createServer } = await import('node:http');
  const { davHandle } = await import('../src/dav.js');
  const { desktopCode, takeCode } = await import('../src/desktop.js');
  const owner = `dav${Date.now()}`; // eigene Ablage je Lauf, falls data/ noch Reste hat
  const c = desktopCode('42');
  assert.equal(takeCode(c), '42');
  assert.equal(takeCode(c), null, 'Einmal-Code doppelt nutzbar');
  assert.equal(takeCode(desktopCode('42', 0)), null, 'abgelaufener Code');
  const srv = createServer((req, res) => davHandle(req, res, { id: owner }, new URL(req.url, 'http://x').pathname, {}, 'http://x'));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const B = `http://127.0.0.1:${srv.address().port}/dav`;
  const dav = (method, path, init = {}) => fetch(B + path, { method, ...init, headers: { ...init.headers } });
  assert.equal((await dav('PUT', '/Notiz.txt', { body: '' })).status, 201);
  assert.equal((await dav('PUT', '/Notiz.txt', { body: 'Hallo Welt' })).status, 204);
  assert.equal(await (await dav('GET', '/notiz.TXT')).text(), 'Hallo Welt', 'Groß-/Kleinschreibung egal');
  assert.equal((await dav('MKCOL', '/Projekte%20A')).status, 201);
  assert.equal((await dav('MKCOL', '/Projekte%20A')).status, 405);
  assert.equal((await dav('PUT', '/Fehlt/x.txt', { body: 'x' })).status, 409);
  assert.equal((await dav('MOVE', '/Notiz.txt', { headers: { Destination: `${B}/Projekte%20A/N%C3%BCtz.txt` } })).status, 201);
  assert.equal((await dav('COPY', '/Projekte%20A/N%C3%BCtz.txt', { headers: { Destination: `${B}/Kopie.txt` } })).status, 201);
  let list = await (await dav('PROPFIND', '/', { headers: { Depth: '1' } })).text();
  assert.match(list, /<D:href>\/dav\/Projekte%20A\/<\/D:href>/);
  assert.match(list, /<D:displayname>Kopie.txt<\/D:displayname>/);
  assert.doesNotMatch(list, /Notiz/);
  assert.match(list, /quota-available-bytes/);
  list = await (await dav('PROPFIND', '/Projekte%20A/', { headers: { Depth: '1' } })).text();
  assert.match(list, /N%C3%BCtz\.txt<\/D:href>.*<D:getcontentlength>10</s);
  assert.equal((await dav('PROPPATCH', '/Kopie.txt', { body: '<D:propertyupdate xmlns:D="DAV:" xmlns:Z="urn:schemas-microsoft-com:"><D:set><D:prop><Z:Win32LastModifiedTime>x</Z:Win32LastModifiedTime></D:prop></D:set></D:propertyupdate>' })).status, 207);
  assert.equal((await dav('LOCK', '/Kopie.txt', { body: '' })).headers.get('lock-token')?.startsWith('<opaquelocktoken:'), true);
  assert.equal((await dav('MOVE', '/Projekte%20A', { headers: { Destination: `${B}/Projekte%20A/Innen` } })).status, 409, 'Ordner in sich selbst');
  assert.equal((await dav('DELETE', '/Projekte%20A')).status, 204);
  assert.equal((await dav('GET', '/Projekte%20A/N%C3%BCtz.txt')).status, 404);
  assert.deepEqual(Object.values(state.drive.files).filter((f) => f.owner === owner).map((f) => f.name), ['Kopie.txt']);
  srv.close();

  // Ganzer Weg über den Webserver: App-Schlüssel als Basic-Passwort (fing einmal einen Absturz in web.js nicht ab)
  const { handle } = await import('../src/web.js');
  const member = { id: '777', displayName: 'Test', displayAvatarURL: () => '', roles: { cache: new Map() }, permissions: { has: () => true }, guild: { channels: { cache: new Map() } } };
  const guild = { members: { fetch: async (id) => (id === '777' ? member : null), cache: new Map() } };
  const web = createServer((req, res) => handle(req, res, {}, guild).catch((e) => { res.writeHead(500); res.end(e.stack); }));
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const W = `http://127.0.0.1:${web.address().port}`;
  const basic = (pw) => ({ Authorization: `Basic ${Buffer.from(`ayvo:${pw}`).toString('base64')}`, Depth: '0' });
  const okDav = await fetch(`${W}/dav`, { method: 'PROPFIND', headers: basic(newSession('desk:777', Date.now(), 30)) });
  assert.equal(okDav.status, 207, await okDav.text());
  assert.equal((await fetch(`${W}/dav`, { method: 'PROPFIND', headers: basic(newSession('777')) })).status, 401, 'Panel-Sitzung darf nicht als App-Schlüssel gelten');
  assert.equal((await fetch(`${W}/dav`, { method: 'OPTIONS' })).headers.get('dav'), '1, 2');
  const refresh = await fetch(`${W}/api/desktop`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${newSession('desk:777', Date.now(), 30)}` }, body: '{}' });
  assert.equal(refresh.status, 200);
  const desk = await refresh.json();
  assert.equal(desk.drive.unc, '\\\\localhost@3000\\dav');
  assert.ok(desk.session.value && desk.token.length > 50);
  assert.equal((await fetch(`${W}/api/desktop`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"code":"falsch"}' })).status, 401);
  web.close();

  // Benachrichtigungen der Desktop-App: nur Neues seit since, eigene Aufgaben nicht, „Ich arbeite gerade an“ nicht
  const { desktopFeed } = await import('../src/web.js');
  const t0 = Date.now();
  state.tickets.feedT = { num: 901, type: Object.keys((await import('../src/config.js')).TICKET_TYPES)[0], subject: 'Licht geht nicht', user: '5', createdAt: t0 + 5 };
  state.tasks[9001] = { title: 'Neue Aufgabe', assignees: [], by: '1', createdAt: t0 + 5 };
  state.tasks[9002] = { title: 'Selbst', assignees: ['2'], by: '2', createdAt: t0 + 5 };
  state.tasks[9003] = { title: 'Meine eigene', assignees: [], by: '777', createdAt: t0 + 5 };
  state.tasks[9004] = { title: 'Alt, jetzt mir', assignees: ['777'], assignedAt: { 777: t0 + 6 }, by: '1', createdAt: t0 - 9e6 };
  const keys = desktopFeed(member, t0).map((i) => i.key);
  assert.ok(keys.includes('tfeedT'), `Ticket fehlt: ${keys}`);
  assert.ok(keys.includes('d9001') && keys.includes(`d9004:${t0 + 6}`), `Aufgaben: ${keys}`);
  assert.ok(!keys.some((k) => /^d900[23]/.test(k)), `zu viel gemeldet: ${keys}`);
  assert.equal(desktopFeed(member, t0 + 10).length, 0, 'Altes erneut gemeldet');
  for (const k of [9001, 9002, 9003, 9004]) delete state.tasks[k];
  delete state.tickets.feedT;
}

// Beta: Plätze, Warteliste, Nachrücken, Grund in der DM, Zahlen im Panel, Rechte
{
  const { betaStatusText, betaTeamApi, decideBeta, waitPos } = await import('../src/beta.js');
  state.roles.beta = '300000000000000001';
  const testers = new Set();
  const dms = [];
  const mk = (id) => ({ id, displayName: `P${id.slice(-1)}`, displayAvatarURL: () => null, roles: { cache: new Map(), add: async () => { testers.add(id); } }, send: async (t) => { dms.push([id, t]); } });
  const ids = ['100000000000000001', '100000000000000002', '100000000000000003'];
  const people = Object.fromEntries(ids.map((id) => [id, mk(id)]));
  const bg = { id: '1', members: { fetch: async (id) => people[id] ?? null, list: async () => null, cache: new Map(Object.entries(people)) },
    roles: { cache: new Map([[state.roles.beta, { members: { get size() { return testers.size; } } }]]) }, channels: { cache: new Map() } };
  const lead = { id: '9', user: { id: '9', username: 'lead' }, permissions: { has: () => true }, roles: { cache: new Map() } };
  const [a, b, c] = ids;
  for (const id of ids) state.betaApps[id] = { at: Date.now(), status: 'offen', name: 'x', setup: 's', why: 'w', time: 't' };
  state.betaSlots = 1;
  assert.equal((await decideBeta(bg, a, 'accept', '', lead.user)).status, 'angenommen');
  assert.ok(testers.has(a), 'Rolle Beta-Tester fehlt');
  assert.equal((await decideBeta(bg, b, 'accept', '', lead.user)).status, 'warteliste', 'voll: Annehmen muss auf die Warteliste setzen');
  assert.equal(waitPos(b), 1);
  assert.match(betaStatusText(b), /Warteliste.*Platz 1/);
  assert.match(dms.find(([id]) => id === b)[1], /Platz 1/);
  assert.match(await decideBeta(bg, b, 'accept', '', lead.user), /belegt/, 'Warteliste darf nicht über die Plätze hinaus');
  const [code, out] = await betaTeamApi('POST', { userId: c, action: 'decline', reason: 'Gerade nur Android' }, bg, lead);
  assert.equal(code, 200, out.error);
  assert.deepEqual(out.counts, { offen: 0, warteliste: 1, ausgelost: 0, angenommen: 1, abgelehnt: 1 });
  assert.equal(out.free, 0);
  assert.match(dms.find(([id]) => id === c)[1], /Gerade nur Android/);
  assert.match(betaStatusText(c), /abgelehnt/);
  assert.equal(await decideBeta(bg, c, 'accept', '', lead.user), 'Darüber ist schon entschieden.');
  assert.equal((await betaTeamApi('POST', { slots: 2 }, bg, lead))[1].free, 1);
  assert.equal((await betaTeamApi('POST', { slots: -1 }, bg, lead))[0], 400);
  assert.equal((await decideBeta(bg, b, 'accept', '', lead.user)).status, 'angenommen', 'Nachrücken von der Warteliste');
  assert.equal((await betaTeamApi('GET', {}, bg, { ...lead, permissions: { has: () => false } }))[0], 403, 'ohne Rechte kein Beta-Bereich');
  for (const id of ids) delete state.betaApps[id];
  state.betaSlots = 0;
}

// Webmail: Passwörter verschlüsselt, nie in der Antwort, nur eigene Postfächer, Verwaltung nur für Admins, Grenzen
{
  const { addresses, limited, mailApi, seal, unseal } = await import('../src/mail.js');
  const key = Buffer.alloc(32, 7);
  const sealed = seal('Geheim-123', key);
  assert.ok(!sealed.includes('Geheim'), 'Passwort im Klartext');
  assert.equal(unseal(sealed, key), 'Geheim-123');
  assert.throws(() => unseal(sealed, Buffer.alloc(32, 8)), 'falscher Schlüssel muss scheitern');
  assert.deepEqual(addresses('a@ayvo-home.eu, Max <max@example.com>'), ['a@ayvo-home.eu', 'max@example.com']);
  assert.equal(addresses('a@b.de, kaputt'), null);
  assert.equal(addresses('a@b.de\r\nBcc: x@y.de'), null, 'Header-Injektion');
  assert.ok(!limited('t', 2, 1000, 0) && !limited('t', 2, 1000, 1) && limited('t', 2, 1000, 2) && !limited('t', 2, 1000, 5000), 'Rate-Limit');
  const mk = (id, adm = false) => ({ id, displayName: `P${id.slice(-1)}`, user: { username: `p${id.slice(-1)}` }, displayAvatarURL: () => null, permissions: { has: () => adm }, roles: { cache: new Map() } });
  const [owner, other, adm] = [mk('200000000000000001'), mk('200000000000000002'), mk('200000000000000003', true)];
  state.mail.accounts.test = { address: 'test@ayvo-home.eu', name: 'Test', user: 'test@ayvo-home.eu', pass: sealed, owners: [owner.id], at: 0 };
  const [, mine] = await mailApi('GET', '', {}, owner);
  assert.deepEqual(mine.accounts, [{ id: 'test', address: 'test@ayvo-home.eu', name: 'Test' }]);
  assert.equal(mine.admin, false);
  assert.equal((await mailApi('GET', '', {}, other))[1].accounts.length, 0, 'fremdes Postfach sichtbar');
  assert.equal((await mailApi('GET', '/admin', {}, owner))[0], 403, 'Verwaltung ohne Admin');
  const [code, view] = await mailApi('GET', '/admin', {}, adm, [owner]);
  assert.equal(code, 200);
  assert.ok(!JSON.stringify(view).includes(sealed) && !('pass' in view.accounts[0]), 'Passwort in der Antwort');
  assert.equal((await mailApi('GET', '/list', { acc: 'test' }, adm))[0], process.env.MAIL_IMAP_HOST ? 404 : 503, 'Admin liest fremde Post');
  // Kontakte: jede Person mit ihren Adressen, auch für Leute ohne Admin-Recht
  const [, ct] = await mailApi('GET', '/contacts', {}, other, [owner, other]);
  assert.deepEqual(ct.people.map((p) => [p.id, p.addresses[0].address]), [[owner.id, 'test@ayvo-home.eu']]);
  // Neue Mails: erster Abruf merkt nur den Stand, danach meldet er Neues nur den zugewiesenen Personen
  const { mailFeed, pollMail } = await import('../src/mail.js');
  let next = 5;
  const msgs = [];
  const fakeOpen = async (_acc, fn) => fn({ mailbox: { get uidNext() { return next; } }, getMailboxLock: async () => ({ release() {} }),
    async *fetch() { yield* msgs; } });
  await pollMail(state.mail.accounts, fakeOpen, 1000);
  assert.equal(mailFeed(owner, 0).length, 0, 'alte Mails beim Start gemeldet');
  msgs.push({ uid: 4, flags: new Set(), envelope: {} }, { uid: 5, flags: new Set(), envelope: { from: [{ name: 'Max' }], subject: 'Hallo' } }, { uid: 6, flags: new Set(['\\Seen']), envelope: {} });
  next = 7;
  await pollMail(state.mail.accounts, fakeOpen, 2000);
  const feed = mailFeed(owner, 0);
  assert.deepEqual(feed.map((i) => [i.key, i.body, i.q]), [['mtest:5', 'Max: Hallo', 'acc=test&uid=5']], 'neue Mail fehlt oder gelesene gemeldet');
  assert.equal(mailFeed(other, 0).length, 0, 'fremde Mail im Feed');
  assert.equal(mailFeed(owner, 2000).length, 0, 'since wird nicht beachtet');
  delete state.mail.accounts.test;
  assert.equal(mailFeed(owner, 0).length, 0, 'Feed nach Entfernen des Kontos');
}

// Passwörter: verschlüsselt, Liste ohne Passwort, Abruf protokolliert, nur Management, ohne Schlüssel aus
{
  const { vaultApi, vaultKey } = await import('../src/vault.js');
  const { unseal } = await import('../src/mail.js');
  const { OWNER_ID } = await import('../src/config.js');
  const key = vaultKey('test-geheimnis');
  const roleBefore = state.roles.management;
  state.roles.management ??= '300000000000000009';
  const mk = (id, roles = []) => ({ id, displayName: `P${id.slice(-1)}`, roles: { cache: new Map(roles.map((r) => [r, true])) } });
  const [boss, mgmt, other] = [mk(OWNER_ID), mk('300000000000000001', [state.roles.management]), mk('300000000000000002')];
  assert.equal(vaultApi('GET', undefined, undefined, null, other, key)[0], 403, 'Tresor ohne Management');
  assert.equal(vaultApi('GET', undefined, undefined, null, boss, null)[0], 503, 'Tresor ohne VAULT_SECRET');
  assert.equal(vaultApi('POST', undefined, undefined, { name: 'X' }, boss, key)[0], 400, 'Eintrag ohne Passwort');
  const [c1, made] = vaultApi('POST', undefined, undefined, { name: 'Instagram', user: 'ayvo', pass: 'Sehr-Geheim-42', url: 'instagram.com' }, mgmt, key);
  assert.equal(c1, 200);
  const raw = state.vault.entries[made.id];
  assert.ok(!JSON.stringify(state.vault).includes('Sehr-Geheim'), 'Passwort im Klartext in state.json');
  assert.equal(unseal(raw.pass, key), 'Sehr-Geheim-42');
  assert.throws(() => unseal(raw.pass, vaultKey('falsch')), 'falscher Schlüssel muss scheitern');
  assert.equal(vaultApi('POST', made.id, 'reveal', {}, boss, vaultKey('falsch'))[0], 500, 'falscher Schlüssel liefert kein Passwort');
  const [, list] = vaultApi('GET', undefined, undefined, null, boss, key);
  assert.ok(!JSON.stringify(list).includes('Sehr-Geheim') && !JSON.stringify(list).includes(raw.pass), 'Passwort in der Liste');
  assert.equal(vaultApi('POST', made.id, 'reveal', { act: 'copy' }, other, key)[0], 403, 'Abruf ohne Management');
  assert.deepEqual(vaultApi('POST', made.id, 'reveal', { act: 'copy' }, boss, key), [200, { pass: 'Sehr-Geheim-42' }]);
  assert.deepEqual(raw.log.map((l) => [l.by, l.act]), [['P1', 'angelegt'], [boss.displayName, 'kopiert']], 'Abruf nicht protokolliert');
  vaultApi('POST', made.id, undefined, { name: 'Instagram', pass: '' }, mgmt, key);
  assert.equal(unseal(raw.pass, key), 'Sehr-Geheim-42', 'leeres Passwort beim Bearbeiten muss das alte behalten');
  assert.equal(vaultApi('POST', made.id, 'delete', {}, other, key)[0], 403, 'Löschen ohne Management');
  assert.equal(vaultApi('POST', made.id, 'delete', {}, mgmt, key)[0], 200);
  assert.ok(!state.vault.entries[made.id]);
  if (roleBefore === undefined) delete state.roles.management;
}

// Shop: Bankdaten nie im öffentlichen Katalog, Prüfsumme der IBAN, ungültige Bestellungen werden abgelehnt (ohne etwas zu speichern)
assert.ok(ibanOk('DE89370400440532013000') && !ibanOk('DE89370400440532013001'), 'IBAN-Prüfsumme');
assert.ok(!JSON.stringify(publicCatalog()).includes('iban'), 'Bankdaten gehören nicht in den öffentlichen Katalog');
assert.ok(process.env.MOLLIE_API_KEY || !publicCatalog().payments.find((p) => p.id === 'mollie').available, 'Mollie ohne Schlüssel nicht verfügbar');
assert.ok(!JSON.stringify(publicCatalog()).includes('token') && !JSON.stringify(publicCatalog()).includes('MOLLIE'), 'keine Schlüssel im Katalog');
{
  const shopBefore = JSON.stringify([state.shop.seq, Object.keys(state.shop.orders)]);
  const ok = { items: [{ id: 'ayvo-display', qty: 1, cfg: { finish: 'weiss', mount: 'wand', extras: [] } }], shipping: 'standard', payment: 'anfrage', agree: false,
    customer: { name: 'Test', email: 'test@example.com', street: 'Weg 1', zip: '10115', city: 'Berlin' } };
  const err = (b) => placeOrder(b, `check-${Math.random()}`);
  assert.equal(err(ok)[0], 400, 'ohne Zustimmung keine Bestellung');
  assert.equal(err({ ...ok, agree: true, items: [{ ...ok.items[0], cfg: { finish: 'weiss', mount: 'fuss', extras: ['kabel'] } }] })[1].error, 'Ungültiges Extra.', 'Kabelabdeckung nur mit Wandmontage');
  assert.equal(err({ ...ok, agree: true, items: [{ ...ok.items[0], qty: 0 }] })[0], 400, 'Menge 0');
  assert.equal(err({ ...ok, agree: true, payment: 'stripe' })[0], 400, 'nicht eingerichtete Zahlungsart');
  assert.equal(err({ ...ok, agree: true, customer: { ...ok.customer, email: 'kaputt' } })[0], 400, 'E-Mail prüfen');
  assert.equal(placeOrder(ok, 'check-limit') && [1, 2, 3, 4, 5, 6].map(() => placeOrder(ok, 'check-limit')[0]).pop(), 429, 'Rate-Limit je Adresse');
  assert.equal(JSON.stringify([state.shop.seq, Object.keys(state.shop.orders)]), shopBefore, 'abgelehnte Bestellungen speichern nichts');
  assert.ok(catalog().products.every((p) => p.price > 0));
}

// Warteliste: Köderfeld, E-Mail-Prüfung, Einwilligung, Rate-Limit, ungültige Links speichern nichts
{
  const before = JSON.stringify(wl.publicCount());
  assert.equal(wl.join({ email: 'bot@example.com', consent: true, website: 'x' }, 'wl-a')[0], 200, 'Köderfeld wird still geschluckt');
  assert.equal(wl.join({ email: 'kaputt', consent: true }, 'wl-b')[0], 400, 'E-Mail prüfen');
  assert.equal(wl.join({ email: 'a@example.com', consent: false }, 'wl-c')[0], 400, 'ohne Einwilligung kein Eintrag');
  assert.equal([1, 2, 3, 4, 5, 6, 7].map(() => wl.join({ email: 'kaputt' }, 'wl-limit')[0]).pop(), 429, 'Rate-Limit je Adresse');
  assert.ok(!wl.confirm('nope') && !wl.leave('0'.repeat(36)), 'ungültige Links tun nichts');
  assert.equal(JSON.stringify(wl.publicCount()), before, 'abgelehnte Einträge ändern den Zähler nicht');
  assert.equal(wl.join({ email: 'a@example.com', consent: true, name: '<b>x</b>' }, 'wl-n')[0], 400, 'Vorname nur mit Buchstaben');
  assert.ok(wl.csv().startsWith('E-Mail;Vorname;'));
  { const h = wl.previewHtml('Betreff', 'Hallo {vorname},\n\n**fett** und [Link](https://ayvo-home.eu)\n\n[Knopf](https://ayvo-home.eu/x)\n\n<script>x</script>');
    assert.ok(h.includes('Hallo Max,') && h.includes('href="https://ayvo-home.eu/x"') && !h.includes('<script>'), 'HTML-Mail: Vorname, Knopf, kein eingeschleustes HTML'); }
  assert.equal(wl.sendNewsletter({ subject: 'Hallo Welt', text: 'x'.repeat(30) })[0], 400, 'ohne Mail-Versand kein Newsletter');
}

// Sprach-Protokoll: Discord-Audio (48 kHz Stereo) wird zu 16 kHz Mono WAV, Stille wird erkannt
{
  const sec = 1, pcm = Buffer.alloc(48000 * 4 * sec);
  for (let n = 0; n < 48000 * sec; n++) { const v = Math.round(8000 * Math.sin((2 * Math.PI * 440 * n) / 48000)); pcm.writeInt16LE(v, n * 4); pcm.writeInt16LE(v, n * 4 + 2); }
  const w = toWav(pcm);
  assert.equal(w.wav.subarray(0, 4).toString(), 'RIFF');
  assert.ok(Math.abs(w.seconds - 1) < 0.01 && w.rms > 4000, 'Sprache wird erkannt, Länge stimmt');
  assert.ok(toWav(Buffer.alloc(48000 * 4)).rms < 1, 'Stille hat keine Lautstärke');
  assert.ok(COMMANDS.some((c) => c.name === 'protokoll'), 'Befehl /protokoll ist registriert');
  // Aufnahme: zwei Stimmen überlagern sich, die Zeitleiste hat Lücken, bei kleiner Teilgröße entstehen mehrere MP3-Teile
  const tone = (f) => Int16Array.from({ length: 16000 * 2 }, (_, n) => Math.round(6000 * Math.sin((2 * Math.PI * f * n) / 16000)));
  const mix = { blocks: new Map(), next: 0, limit: 3000, parts: [], cur: [], curBytes: 0 };
  const lame = (await import('@breezystack/lamejs')).default; mix.enc = new lame.Mp3Encoder(1, 16000, 32);
  mixIn(mix, tone(300), 1000); mixIn(mix, tone(500), 2000); mixIn(mix, tone(400), 130_000); // dritte Äußerung in der dritten Minute
  flushMix(mix, 1);
  const parts = closeMix(mix);
  assert.ok(parts.length >= 2 && parts.every((b) => b.length > 0), 'Aufnahme wird zu MP3, bei Größenlimit in Teile geteilt');
  assert.ok(parts.reduce((n, b) => n + b.length, 0) > 3 * 60 * 3500, 'drei Minuten Zeitleiste ergeben etwa drei Minuten MP3');
}

// Demo-Zugang: ohne Freigabe (keine Beta-Rolle, nicht freigeschaltet) gibt es keinen Code
{
  const nobody = { id: '1'.repeat(17), roles: { cache: { has: () => false } } };
  const [code, out] = codeFor(nobody.id, 'Test', { create: true }, nobody);
  assert.ok(code === 403 && out.locked || code === 503, 'nicht freigeschaltete Personen bekommen keinen Code');
}

// Online-Support: ohne Postfach kein Ticket, Antwortmails werden vom Zitat befreit
{
  assert.ok(!supportMailEnabled(), 'in der Prüfung ist kein Support-Postfach eingerichtet');
  assert.equal((await submitSupport({ name: 'A', email: 'a@example.com', category: 'tech', subject: 'Hallo', message: 'x'.repeat(20), consent: true }, 'sup-ip', null, null))[0], 503, 'ohne Postfach meldet das Formular, dass es nicht erreichbar ist');
  assert.equal(cleanReply('Danke, das klappt.\n\nAm 3.1.2027 schrieb Ayvo Support:\n> alter Text\nmehr alter Text'), 'Danke, das klappt.', 'Zitat wird abgeschnitten');
  assert.equal(cleanReply('Ja\n> zitiert\nNein'), 'Ja\nNein', 'Zitatzeilen fallen weg');
}

// Beta-NDA: vollständiger Name, Volljährigkeit und Zustimmung sind Pflicht, doppeltes Zustimmen ändert nichts, PDF nur nach Zustimmung
{
  const id = '9'.repeat(18);
  assert.ok(NDA_SECTIONS.length >= 8 && !signedNda(id));
  assert.equal(signNda(id, 'T', { fullName: 'Max', over18: true, agree: true })[0], 400, 'Vor- und Nachname nötig');
  assert.equal(signNda(id, 'T', { fullName: 'Max Muster', over18: false, agree: true })[0], 400, 'Volljährigkeit nötig');
  assert.equal(signNda(id, 'T', { fullName: 'Max Muster', over18: true, agree: false })[0], 400, 'Zustimmung nötig');
  assert.equal(await betaNdaPdf(id), null, 'ohne Zustimmung kein PDF');
  assert.equal(signNda(id, 'T', { fullName: 'Max Muster', over18: true, agree: true })[0], 200);
  const at = signedNda(id).at;
  assert.ok(signNda(id, 'T', { fullName: 'Anders Name', over18: true, agree: true })[1].again && signedNda(id).at === at && signedNda(id).name === 'Max Muster', 'zweites Zustimmen ändert nichts');
  assert.ok((await betaNdaPdf(id)).length > 1500, 'PDF wird erzeugt');
  delete state.nda[id];
}

// Meet: Mischer addiert Quellen, Umrechnung zwischen 16 kHz Mono (Browser) und 48 kHz Stereo (Discord) behält die Länge
{
  const mx = new Mixer();
  mx.push('a', Int16Array.from({ length: 320 }, () => 1000)); mx.push('b', Int16Array.from({ length: 320 }, () => 2000));
  assert.equal(mx.pull(320)[0], 3000, 'zwei Quellen werden addiert');
  assert.equal(mx.pull(320), null, 'ohne Daten gibt es keinen Block');
  mx.push('c', Int16Array.from({ length: 320 }, () => 30000)); mx.push('d', Int16Array.from({ length: 320 }, () => 30000));
  assert.equal(mx.pull(320)[0], 32767, 'Übersteuern wird begrenzt');
  assert.equal(meetUp(new Int16Array(320)).length, 320 * 12);
  assert.equal(meetDown(Buffer.alloc(320 * 12)).length, 320);
  assert.ok(COMMANDS.some((c) => c.name === 'meeting'));
}

// KI-Hub: Umsetzung zwischen OpenAI-, Claude- und Gemini-Format
{
  const body = { model: 'x', max_tokens: 50, temperature: 0.2, messages: [{ role: 'system', content: 'Sei kurz.' }, { role: 'user', content: 'Hallo' }, { role: 'assistant', content: 'Hi' }, { role: 'user', content: [{ type: 'text', text: 'Und?' }] }] };
  const an = toAnthropic(body, 'claude-x');
  assert.equal(an.system, 'Sei kurz.'); assert.equal(an.messages.length, 3); assert.equal(an.messages[2].content, 'Und?'); assert.equal(an.max_tokens, 50);
  const ge = toGemini(body);
  assert.equal(ge.systemInstruction.parts[0].text, 'Sei kurz.'); assert.deepEqual(ge.contents.map((c) => c.role), ['user', 'model', 'user']); assert.equal(ge.generationConfig.maxOutputTokens, 50);
  const r1 = fromAnthropic('alias', { content: [{ type: 'text', text: 'Hallo ' }, { type: 'text', text: 'Welt' }], stop_reason: 'max_tokens', usage: { input_tokens: 3, output_tokens: 4 } });
  assert.equal(r1.choices[0].message.content, 'Hallo Welt'); assert.equal(r1.choices[0].finish_reason, 'length'); assert.equal(r1.usage.total_tokens, 7); assert.equal(r1.model, 'alias');
  const r2 = fromGemini('g', { candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 1 } });
  assert.equal(r2.choices[0].message.content, 'ok'); assert.equal(r2.usage.total_tokens, 3);
  assert.ok(asStream(r2).includes('"delta":{"role":"assistant","content":"ok"}') && asStream(r2).endsWith('data: [DONE]\n\n'));
  const tier = (content) => chatTier([{ role: 'user', content }]);
  assert.equal(tier('Sag hallo.'), 0);
  assert.equal(tier('Vergleiche diese Varianten.'), 1);
  assert.equal(tier('Entwirf eine Architektur.'), 2);
  assert.deepEqual(modelList().data.map(({ id, modality }) => [id, modality]), [
    ['ayvo-impuls', 'text'], ['ayvo-fokus', 'text'], ['ayvo-atlas', 'text'], ['ayvo-prisma', 'image'],
  ]);
}

// Öffentliche Discord-Zahlen enthalten nur Zahlen, keine internen Angaben
{
  const pub = publicStats({ server: 'x', members: 5, online: 2, voice: { users: 1, channels: 1 }, tickets: { open: 9 }, betaTesters: 3, updatedAt: 't' });
  assert.deepEqual(Object.keys(pub).sort(), ['members', 'online', 'updatedAt', 'voice'], 'öffentlich nur Mitglieder, Online, Sprachkanal');
}

console.log('OK: Konfiguration, Panels und Sitzungen sind gültig.');
