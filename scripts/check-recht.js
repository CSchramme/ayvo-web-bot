// Prüft Wahlen, eingereichte Formulare, Strafen und Dateien der Entwicklung mit erfundenen Personen. Läuft in check.js mit und auch einzeln: node scripts/check-recht.js
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Collection, PermissionFlagsBits as P } from 'discord.js';
import { PDFDocument } from 'pdf-lib';
import { imArbeiter } from '../src/arbeiter/arbeiter.js';
import { MANAGER_ID, ROLES } from '../src/config.js';
import { dateienApi, dateienTakt, dateiStueck, geteilteDatei, onDevNachricht } from '../src/devdateien.js';
import { faelleApi, originalVon, reicheEin } from '../src/faelle.js';
import { formular } from '../src/formulare.js';
import { pruefeText, schwaerze } from '../src/geheimnisse.js';
import { strafe } from '../src/massnahmen.js';
import { strafenApi } from '../src/strafen.js';
import { vorschriften } from '../src/teamgesetz.js';
import { state } from '../src/ui.js';
import { wahlenApi, wahlenCommand, wahlTakt } from '../src/wahlen.js';
import { ordneRollen } from '../src/setup.js';
import { mitVersion } from '../src/web.js';
import { startZuhause, zuhauseAktion, zuhauseVoice } from '../src/zuhause.js';

const alt = structuredClone(state), TAG = 86_400_000, KI = process.env.GROQ_API_KEY; delete process.env.GROQ_API_KEY;
Object.assign(state.roles, { team: 'r-team', support: 'r-sup', management: 'r-man', developer: 'r-dev', devLead: 'r-lead', moderator: 'r-mod' });
Object.assign(state.channels, { modLog: 'k-log', lawCases: 'k-fall', managementChat: 'k-man', elections: 'k-wahl', teamNews: 'k-news', devFiles: 'k-dat', devChat: 'k-chat', catDev: 'k-dev', teamUpdates: 'k-up', catTeam: 'k-team' });
const stumm = new Set(), post = [], dm = [], getan = [], text = (p) => JSON.stringify(p.components?.map((c) => c.toJSON?.() ?? c) ?? p.content);
const kanaele = new Collection(['k-log', 'k-fall', 'k-man', 'k-wahl', 'k-news', 'k-dat', 'k-chat', 'k-up'].map((id) => [id, { id, send: async (p) => { const m = { id: `${id}-${post.length}`, edit: async (x) => post.push([id, text(x)]), delete: async () => {} }; post.push([id, text(p), p.files?.length ?? 0]); return m; }, messages: { fetch: async () => null, delete: async () => {} } }]));
const leute = new Collection(), guild = { ownerId: '900000000000000009', channels: { cache: kanaele }, roles: { cache: new Collection() }, members: { cache: leute, me: { roles: { highest: { position: 99 } }, permissions: { has: () => true } }, fetch: async (id) => (id === undefined ? leute : leute.get(id) ?? Promise.reject(new Error('weg'))), ban: async (id, o) => getan.push(['bann', id, o.deleteMessageSeconds]) }, bans: { fetch: async (id) => ({ user: { id } }), remove: async (id) => getan.push(['frei', id]) } };
guild.client = { users: { fetch: async (id) => leute.get(id)?.user ?? { id, username: 'fremd', send: async (p) => dm.push([id, text(p)]) } } };
const mk = (id, name, rollen = [], rechte = [], position = 1) => { const m = { id, displayName: name, joinedTimestamp: 1, guild, user: { id, username: name.toLowerCase(), bot: false, send: async (p) => dm.push([id, text(p)]) }, displayAvatarURL: () => 'x', permissions: { has: (r) => rechte.includes(r) }, isCommunicationDisabled: () => stumm.has(id), moderatable: true, kickable: true, bannable: true, timeout: async (ms) => { ms ? stumm.add(id) : stumm.delete(id); getan.push(['timeout', id, ms]); }, kick: async () => getan.push(['kick', id]),
  roles: { cache: new Collection(rollen.map((r) => [r, { id: r, name: r, position }])), highest: { name: 'x', position } } }; m.send = m.user.send; leute.set(id, m); return m; };
const id = (n) => `9000000000000000${10 + n}`, chefin = mk(MANAGER_ID, 'Mara', ['r-team', 'r-man'], [], 50), mod = mk(id(1), 'Jonas', ['r-team', 'r-sup'], [P.ModerateMembers], 10), dev = mk(id(2), 'Kim', ['r-team', 'r-dev'], [], 5), lead = mk(id(3), 'Robin', ['r-team', 'r-lead'], [], 20), gast = mk(id(4), 'Lea');
const waehler = [5, 6, 7, 8].map((n) => mk(id(n), `Gast${n}`));
const ok = async (p) => { const [c, o] = await p; assert.equal(c, 200, o?.error); return o; }, nein = async (p, muster) => { const [c, o] = await p; assert.notEqual(c, 200); assert.match(o.error, muster); };

// ---------- Wahlen: geheim, jede Person einmal, Stichwahl, Los, Mindestzahl ----------
{
  state.wahlen = { nr: 0, liste: {} };
  const aussen = mk(id(10), 'Aussen'), waehlen = [gast, ...waehler]; for (const m of waehlen) m.roles.cache.set('r-sup', { id: 'r-sup', name: 'r-sup', position: 1 }); // hier gehören sie zum Team, Aussen nicht
  kanaele.get('k-wahl').parentId = 'k-team';
  const W = (m, path = '', body) => wahlenApi(m, body ? 'POST' : 'GET', `/api/wahlen${path}`, body), neu = { amt: 'Sprecher', text: 'Vertritt die Community.', plaetze: 1, kandTage: 1, wahlTage: 1 };
  for (const [pfad, b] of [['', undefined], ['', neu], ['/1', undefined], ['/1/stimme', { enthaltung: true }], ['/1/kandidatur', { text: 'x'.repeat(40) }]]) { const [c, o] = await W(aussen, pfad, b); assert.ok(c === 403 && Object.keys(o).length === 1, 'Wahlen sind nur fürs Team'); }
  await nein(W(gast, '', neu), /nur die Leitung/); await nein(W(chefin, '', { ...neu, plaetze: 9 }), /1 bis 5/);
  const vor = { text: 'Ich kenne den Server gut und helfe gern weiter.' }, wahl = async (kandidaten, stimmen, extra = {}) => { const { nr } = await ok(W(chefin, '', { ...neu, ...extra })); for (const k of kandidaten) await ok(W(k, `/${nr}/kandidatur`, vor)); await wahlTakt(guild, Date.now() + 1.1 * TAG); const w = await ok(W(gast, `/${nr}`)), k = Object.fromEntries(w.kand.map((x) => [x.name, x.id])); for (const [m, f] of stimmen) await ok(W(m, `/${nr}/stimme`, f(k))); return { nr, k }; };
  const fuer = (n) => (k) => ({ wahl: [k[n]] }), ende = () => wahlTakt(guild, Date.now() + 2.1 * TAG);
  const a = await wahl([gast, dev], [[waehler[0], fuer('Lea')], [waehler[1], fuer('Lea')], [waehler[2], fuer('Kim')], [mod, () => ({ enthaltung: true })]]);
  await nein(W(waehler[0], `/${a.nr}/stimme`, { wahl: [a.k.Kim] }), /schon abgestimmt/); await nein(W(waehler[3], `/${a.nr}/stimme`, { wahl: [a.k.Kim, a.k.Lea] }), /höchstens 1/); await nein(W(waehler[3], `/${a.nr}/stimme`, { wahl: ['x'] }), /höchstens/);
  const spaet = mk(id(9), 'Neu', ['r-sup']); spaet.joinedTimestamp = Date.now() + TAG; await nein(W(spaet, `/${a.nr}/stimme`, { wahl: [a.k.Kim] }), /noch nicht auf dem Server/); leute.delete(spaet.id);
  for (const m of [chefin, gast]) assert.ok(!/"stimmen"|"abgegeben"|"urne"/.test(JSON.stringify(await ok(W(m, `/${a.nr}`)))), 'vor dem Ende sieht niemand einen Zwischenstand, auch nicht die Leitung');
  const roh = state.wahlen.liste[a.nr]; assert.deepEqual(roh.gewaehlt, [...roh.gewaehlt].sort(), 'die Reihenfolge der Stimmen bleibt unbekannt');
  assert.ok(!waehler.some((m) => JSON.stringify(roh.urne).includes(m.id)), 'in der Urne steht keine Person');
  await ende(); const e = (await ok(W(gast, `/${a.nr}`))).ergebnis;
  assert.deepEqual([e.reihen.map((r) => [r.name, r.stimmen, r.prozent, !!r.gewaehlt]), e.abgegeben, e.enthaltung, e.berechtigt], [[['Lea', 2, 66.7, true], ['Kim', 1, 33.3, false]], 4, 1, leute.size - 1], 'wahlberechtigt ist nur das Team');
  assert.ok(!roh.urne && !roh.gewaehlt.length, 'Urne und Wählerliste sind nach der Auszählung weg'); assert.ok(post.some(([k, , n]) => k === 'k-wahl' && n), 'Ergebnis kommt mit Bild auf Discord'); assert.ok(dm.some(([x, t]) => x === gast.id && /gewählt/.test(t)));
  await nein(W(gast, `/${a.nr}/uebertragen`, { kand: a.k.Lea }), /nichts zu übertragen/); await ok(W(chefin, `/${a.nr}/uebertragen`, { kand: a.k.Lea }));
  const b = await wahl([gast, dev], [[waehler[0], fuer('Lea')], [waehler[1], fuer('Kim')], [mod, () => ({ enthaltung: true })]]); await ende();
  const s = (await ok(W(gast, `/${b.nr}`))).stichwahl; assert.ok(s, 'Gleichstand führt zur Stichwahl');
  const sk = Object.fromEntries((await ok(W(gast, `/${s}`))).kand.map((x) => [x.name, x.id])); for (const [m, n] of [[waehler[0], 'Lea'], [waehler[1], 'Kim'], [waehler[2], 'Lea'], [waehler[3], 'Kim']]) await ok(W(m, `/${s}/stimme`, { wahl: [sk[n]] }));
  await wahlTakt(guild, Date.now() + 9 * TAG); const los = (await ok(W(gast, `/${s}`))).ergebnis; assert.ok(los.los && los.reihen.filter((r) => r.gewaehlt).length === 1, 'beim zweiten Gleichstand entscheidet das Los');
  const c = await wahl([gast], [[waehler[0], (k) => ({ antwort: { [k.Lea]: 'ja' } })], [waehler[1], (k) => ({ antwort: { [k.Lea]: 'nein' } })], [waehler[2], (k) => ({ antwort: { [k.Lea]: 'nein' } })]]); await ende();
  const jn = (await ok(W(gast, `/${c.nr}`))).ergebnis; assert.ok(jn.jaNein && !jn.reihen[0].gewaehlt && jn.reihen[0].nein === 2, 'eine Kandidatur: Ja oder Nein');
  const d = await wahl([gast, dev], [[waehler[0], fuer('Lea')], [waehler[1], fuer('Lea')]]); await ende(); const zu = await ok(W(gast, `/${d.nr}`)); assert.ok(zu.status === 'ungueltig' && !zu.ergebnis, 'unter drei Stimmen bleibt das Ergebnis geheim');
  assert.ok(!post.some(([k]) => k === 'k-news'), 'Wahlen stehen nur in #team-wahlen');
  kanaele.get('k-wahl').parentId = 'k-info'; const vorher = post.filter(([k]) => k === 'k-wahl').length, t = await ok(W(chefin, '', { ...neu, waehler: 'alle', kandidieren: 'alle' })); // Kanal noch öffentlich: nichts dorthin
  assert.ok(post.filter(([k]) => k === 'k-wahl').length === vorher && post.some(([k]) => k === 'k-news')); await nein(W(aussen, `/${t.nr}`), /nur fürs Team/);
  await nein(W(gast, `/${t.nr}/abbrechen`, { grund: 'Einfach so eben mal' }), /nicht abbrechen/); await ok(W(chefin, `/${t.nr}/abbrechen`, { grund: 'Die Stelle ist doch besetzt.' }));
  let sagt; const befehl = async (m) => { sagt = ''; await wahlenCommand({ member: m, user: m.user, reply: async (p) => { sagt = text(p); } }); return sagt; };
  assert.match(await befehl(aussen), /nur fürs Team/); assert.match(await befehl(chefin), /Wahlen/);
  for (const m of waehlen) m.roles.cache.delete('r-sup'); leute.delete(aussen.id);
}

// ---------- Fälle: ausgefüllte PDF wird gelesen, das Original bleibt, entscheiden darf nur, wer nicht beteiligt ist ----------
{
  state.faelle = { nr: 0, liste: {} };
  const leer = Buffer.from((await formular(1, false)).pdf), pdf = await PDFDocument.load(leer); for (const f of pdf.getForm().getFields()) if (f.setText) f.setText(/ID/.test(f.getName()) ? gast.id : 'Angabe'); const voll = Buffer.from(await pdf.save());
  const F = (m, path = '', body) => faelleApi(m, body ? 'POST' : 'GET', `/api/faelle${path}`, body);
  await nein(reicheEin(gast, Buffer.from('kein Formular'), {}), /PDF hoch/); await nein(reicheEin(gast, leer, {}), /noch leer/);
  const f = await ok(reicheEin(gast, voll, { dateiname: '../../Einspruch "1".pdf' })); assert.ok(f.titel.length && f.felder.some(([, w]) => w === 'Angabe') && !/[/\\"]/.test(f.datei.name));
  assert.ok((await originalVon(state.faelle.liste[f.nr].datei)).datei.equals(voll), 'das Original bleibt Byte für Byte erhalten'); await nein(reicheEin(gast, voll, {}), /schon eingereicht/);
  await nein(F(waehler[0], `/${f.nr}`), /gibt es nicht/); assert.equal((await F(waehler[0], `/${f.nr}/original`))[0], 404); assert.ok(!(await ok(F(gast, `/${f.nr}`))).darf.entscheiden);
  await nein(F(gast, `/${f.nr}/stattgegeben`, { text: 'Ich gebe mir selbst recht.' }), /./); await nein(F(mod, `/${f.nr}/abgelehnt`, { text: '' }), /./); await ok(F(mod, `/${f.nr}/rueckfrage`, { text: 'Wann war das genau?' })); await ok(F(gast, `/${f.nr}/antwort`, { text: 'Gestern Abend gegen acht.' }));
  const fertig = await ok(F(mod, `/${f.nr}/abgelehnt`, { text: 'Die Nachricht verstößt klar gegen § 10.' })); assert.ok(fertig.status === 'abgelehnt' && !fertig.darf.entscheiden); assert.ok(dm.some(([x, t]) => x === gast.id && t.includes('klar gegen § 10')));
  const bild = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(40)]); assert.equal((await reicheEin(gast, bild, { dateiname: 'foto.png' }))[0], 422); const b = await ok(reicheEin(gast, bild, { dateiname: 'foto.png', formular: '2' })); assert.ok(b.vertraulich); await nein(F(mod, `/${b.nr}`), /gibt es nicht/); assert.ok((await ok(F(chefin, `/${b.nr}`))).darf.entscheiden, 'Beschwerden sieht nur die Leitung');
}

// ---------- Strafen: Rechte wie auf Discord, immer mit Paragraph und Grund, Aufheben ----------
{
  state.massnahmen = {}; state.warnings = {}; const alle = vorschriften('', false)[0].value, team = vorschriften('', true, 200).find((x) => !vorschriften('', false, 200).some((y) => y.value === x.value)).value, x = { person: gast.id, art: 'timeout', par: alle, grund: 'Hat gespammt', minuten: 60 };
  assert.match(await strafe(gast, x), /fehlt auf Discord das Recht/); assert.match(await strafe(mod, { ...x, par: '' }), /Paragraphen/); assert.match(await strafe(mod, { ...x, par: team }), /Regeln für alle/, 'Team-Paragraphen gelten nicht für Mitglieder'); assert.match(await strafe(mod, { ...x, grund: ' ' }), /Grund/); assert.match(await strafe(mod, { ...x, minuten: 7 }), /Dauer/);
  assert.match(await strafe(mod, { ...x, person: chefin.id }), /Hierarchie/); assert.match(await strafe(mod, { ...x, person: mod.id }), /geht das nicht/); assert.match(await strafe(mod, { ...x, art: 'bann' }), /Recht für „Bann“/); assert.equal(getan.length, 0);
  const S = (m, path, body) => strafenApi(m, body ? 'POST' : 'GET', `/api/strafen${path}`, [...leute.values()], m !== gast, body);
  await ok(S(mod, '/aussprechen', x)); assert.deepEqual(getan.pop(), ['timeout', gast.id, 3_600_000]); assert.ok(dm.at(-1)[0] === gast.id && dm.at(-1)[1].includes('gespammt'));
  const eigen = (await ok(S(gast, ''))).massnahmen; assert.ok(eigen.length === 1 && eigen[0].aktiv && !JSON.stringify(eigen).includes('Jonas'), 'die Person sieht ihre Strafe, aber nicht, wer sie gab');
  assert.equal((await S(gast, '/aussprechen'))[0], 403); await nein(S(mod, '/aufheben', { person: gast.id, art: 'timeout', grund: '' }), /Grund/); await ok(S(mod, '/aufheben', { person: gast.id, art: 'timeout', grund: 'War ein Versehen' })); assert.ok(!(await ok(S(gast, ''))).massnahmen[0].aktiv);
  const bann = mk(id(1), 'Jonas', ['r-team', 'r-sup'], [P.ModerateMembers, P.BanMembers], 10); getan.length = 0; await ok(S(bann, '/aussprechen', { ...x, art: 'bann', loeschen: '99' })); assert.deepEqual(getan.pop(), ['bann', gast.id, 7 * 86_400]);
}

// ---------- Suche nach Zugängen. Die Beispiele entstehen erst hier, damit im Code nichts wie ein echter Schlüssel aussieht ----------
const token = ['ghp', 'aB3dE5gH7jK9mN1pQ3rS5tU7vW9xY1zA3bC5'].join('_');
{
  const f = pruefeText(`a\nTOKEN=${token}\npassword: "changeme"\nkey: process.env.API_KEY\nNutzer hat das Passwort vergessen`); assert.deepEqual(f.filter((x) => x.sicher).map((x) => [x.art, x.zeile]), [['GitHub-Token', 2]]); assert.equal(f.length, 1, 'ein Wert wird nur einmal gemeldet, Platzhalter gar nicht'); assert.ok(!JSON.stringify(f).includes(token) || !schwaerze(token).includes(token));
  const dir = mkdtempSync(join(tmpdir(), 'ayvo-')); try {
    writeFileSync(join(dir, 'a.txt'), `eins\nTOKEN=${token}\n`); writeFileSync(join(dir, 'b.txt'), 'nichts\n'); execFileSync('tar', ['-cf', 'a.tar', 'a.txt', 'b.txt'], { cwd: dir }); writeFileSync(join(dir, 'a.tgz'), gzipSync(readFileSync(join(dir, 'a.tar'))));
    for (const [n, dateien] of [['a.txt', 1], ['a.tar', 2], ['a.tgz', 2]]) { const r = await imArbeiter('dateiscan.js', { url: pathToFileURL(join(dir, n)).href, name: n, groesse: statSync(join(dir, n)).size }, { sekunden: 30, mb: 256 }); assert.ok(r.dateien === dateien && r.funde.some((x) => x.sicher && x.datei.endsWith('a.txt') && x.zeile === 2), n); assert.ok(!JSON.stringify(r).includes(token), `${n}: der Wert steht nie im Ergebnis`); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ---------- Dateien der Entwicklung: Stücke, Sperre bei Fund, Freigabe, Link, Wache im Chat ----------
{
  state.devdateien = {}; // devdateien.js greift immer über state darauf zu
  const D = (m, path = '', body) => dateienApi(m, guild, body ? 'POST' : 'GET', `/api/dateien${path}`, body), lade = (m, daten, kopf) => dateiStueck(Object.assign(Readable.from([daten]), { headers: { 'content-length': String(daten.length), ...kopf } }), m, guild);
  const bis = async (was) => { for (let i = 0; i < 200; i++) { const f = state.devdateien[was]; if (!['wartet', 'prueft'].includes(f.status)) return f; await new Promise((r) => setTimeout(r, 50)); } throw new Error('Prüfung hängt'); };
  const kopf = (n, total) => ({ 'x-file-name': encodeURIComponent(n), 'x-total': String(total) });
  await nein(D(gast), /Entwicklung/); await nein(lade(gast, Buffer.from('x'), kopf('a.txt', 1)), /Entwicklung/); await nein(lade(dev, Buffer.from('x'), kopf('a.txt', 3 * 1024 ** 3)), /2 GB/);
  const boese = Buffer.from(`TOKEN=${token}\n`), eins = await ok(lade(dev, boese.subarray(0, 10), kopf('../<b>.env', boese.length))); assert.equal(eins.got, 10);
  await nein(lade(lead, boese.subarray(10), { 'x-upload': eins.upload, 'x-offset': '10' }), /abgelaufen/); assert.deepEqual((({ got }) => got)((await lade(dev, boese.subarray(10), { 'x-upload': eins.upload, 'x-offset': '3' }))[1]), 10, 'der Browser erfährt, wo es weitergeht');
  const a = await ok(lade(dev, boese.subarray(10), { 'x-upload': eins.upload, 'x-offset': '10' })); assert.ok(!/[/<>]/.test(a.name)); assert.equal((await bis(a.id)).status, 'fund');
  await nein(D(dev, `/${a.id}/link`, { tage: 7 }), /nicht freigegeben/); await nein(D(dev, `/${a.id}/chat`, {}), /nicht freigegeben/); await nein(D(dev, `/${a.id}/freigeben`, { grund: 'Passt schon so' }), /nicht die eigene/); assert.ok(!JSON.stringify(state.devdateien).includes(token), 'der Fund steht nur geschwärzt im Speicher');
  const dev2 = mk(id(10), 'Sam', ['r-team', 'r-dev']), fremd = await ok(D(dev2, `/${a.id}`)); assert.ok(!fremd.laden && !fremd.fundstellen.length && fremd.funde > 0); await nein(D(dev2, `/${a.id}/laden`), /nicht freigegeben/);
  await ok(D(lead, `/${a.id}/freigeben`, { grund: 'Token ist längst gesperrt' })); const url = (await ok(D(dev, `/${a.id}/link`, { tage: 1 }))).link.url, t = url.split('/f/')[1]; assert.equal(geteilteDatei(t), a.id); assert.equal(geteilteDatei(t, Date.now() + 2 * TAG), null); await ok(D(dev, `/${a.id}/linkweg`, {})); assert.equal(geteilteDatei(t), null);
  const b = await ok(lade(dev, Buffer.from('alles gut'), kopf('b.txt', 9))); assert.equal((await bis(b.id)).status, 'sauber'); await ok(D(dev2, `/${b.id}/chat`, { text: 'Schau mal' })); assert.ok(post.some(([k, x]) => k === 'k-chat' && x.includes('Schau mal'))); await nein(D(dev2, `/${b.id}/loeschen`, {}), /hochgeladen hat/);
  await new Promise((r) => setTimeout(r, 100)); await dateienTakt(guild, Date.now() + 31 * TAG); assert.ok(!Object.keys(state.devdateien).length, 'nach Ablauf ist alles gelöscht');
  let weg = 0; const msg = (content, parentId = 'k-dev') => ({ author: { id: dev.id, bot: false, send: async () => {} }, content, channelId: 'k-chat', channel: { parentId, send: async () => {} }, attachments: new Collection(), delete: async () => { weg++; } });
  await onDevNachricht(msg(`nimm ${token}`)); assert.equal(weg, 1, 'ein echter Schlüssel verschwindet aus dem Chat'); await onDevNachricht(msg('password: hallo123, sonst geht nichts')); await onDevNachricht(msg(`nimm ${token}`, 'k-anders')); assert.equal(weg, 1);
}

// ---------- Skripte mit Version (Cloudflare merkt sich sonst alte) ----------
{ const h = await mitVersion('<script src="/gesetz.js" defer></script><link href="/gesetz.css"><script src="/gibtsnicht.js"></script><script src="https://x.de/a.js"></script>'); assert.match(h, /"\/gesetz\.js\?v=[0-9a-f]{10}" defer/); assert.match(h, /"\/gesetz\.css\?v=[0-9a-f]{10}"/); assert.ok(h.includes('"/gibtsnicht.js"') && h.includes('"https://x.de/a.js"')); }
// ---------- Eigene Sprachkanäle ----------
{
  state.zuhause = {}; state.channels.homeCreate = 'k-start'; let n = 0; const G = { id: 'g', roles: { everyone: { id: 'g' } }, channels: { cache: new Collection([['k-start', { id: 'k-start', parentId: 'k-com', parent: { permissionOverwrites: { cache: new Collection() } }, members: new Collection() }]]), create: async (o) => { const id = `h${++n}`, k = { id, ...o, members: new Collection(), post: [], rechte: {}, send: async (p) => k.post.push(text(p)), delete: async () => { G.channels.cache.delete(id); }, permissionOverwrites: { edit: async (x, r) => { k.rechte[x] = { ...k.rechte[x], ...r }; } }, setUserLimit: async (x) => { k.limit = x; } }; G.channels.cache.set(id, k); return k; } }, members: { fetch: async (id) => wer[id] } };
  const wer = {}, neu = (id, name, mod = false) => { const m = wer[id] = { id, displayName: name, guild: G, user: { id, username: name, bot: false }, permissions: { has: () => mod }, send: async () => {}, voice: { channelId: null, guild: G, setChannel: async (z) => geh(m, z?.id ?? z ?? null) } }; m.voice.member = m; return m; };
  const geh = async (m, ziel) => { const von = m.voice.channelId; G.channels.cache.get(von)?.members.delete(m.id); m.voice.channelId = ziel; G.channels.cache.get(ziel)?.members.set(m.id, m); await zuhauseVoice({ channelId: von }, m.voice); };
  const tim = neu('1', 'Tim'), lea = neu('2', 'Lea'), mo = neu('3', 'Mo', true); await geh(tim, 'k-start');
  const k = G.channels.cache.get('h1'); assert.ok(k.name.endsWith('Zu Hause von Tim') && k.parent === 'k-com' && tim.voice.channelId === 'h1' && k.post.length === 1); await geh(lea, 'h1');
  const tu = async (wen, was, x = {}) => { let out = ''; const say = async (p) => { out = typeof p === 'string' ? p : p.content ?? text(p); }; await zuhauseAktion({ user: wen.user, guild: G, channel: k, channelId: k.id, reply: say, update: say, ...x }, was); return out; };
  assert.match(await tu(lea, 'schloss'), /nur <@1>/); await tu(tim, 'schloss'); assert.equal(k.rechte.g.Connect, false); await tu(tim, 'plaetze', { values: ['4'] }); assert.equal(k.limit, 4); await tu(tim, 'einladen', { members: new Collection([['2', lea]]) }); assert.ok(k.rechte[2].Connect);
  await tu(tim, 'raus', { members: new Collection([['2', lea]]) }); assert.ok(lea.voice.channelId === null && k.rechte[2].Connect === false); assert.match(await tu(tim, 'raus', { members: new Collection([['3', mo]]) }), /Moderation/);
  await geh(lea, 'h1'); await geh(tim, 'k-start'); assert.ok(tim.voice.channelId === 'h1' && n === 1, 'wer schon ein Zuhause hat, kommt dorthin zurück'); await geh(tim, null); assert.ok(G.channels.cache.has('h1'), 'solange jemand da ist, bleibt es'); await geh(lea, null); assert.ok(!G.channels.cache.has('h1') && !Object.keys(state.zuhause).length, 'leer verschwindet es');
  G.channels.cache.get('k-start').members.set('3', mo); mo.voice.channelId = 'k-start'; state.zuhause.weg = { owner: '9' }; await startZuhause(G); assert.ok(mo.voice.channelId === 'h2' && !state.zuhause.weg, 'nach einem Neustart');
  for (let x = 0; x < 9; x++) { await geh(lea, 'k-start'); if (lea.voice.channelId) await geh(lea, null); } assert.equal(n, 7, 'höchstens fünf neue Kanäle in zehn Minuten');
}
// ---------- Rollen sortieren ----------
{
  const alt = state.roles; state.roles = Object.fromEntries(ROLES.map((r, i) => [r.key, String(1000 + i)]));
  const lauf = async (reihe, botId = '1') => { // reihe: Rollen-IDs von oben nach unten
    const rollen = new Collection(reihe.map((id, i) => [id, { id, name: id, position: reihe.length - i }])); rollen.set('g', { id: 'g', name: '@everyone', position: 0 }); let gesendet = null;
    const out = await ordneRollen({ id: 'g', roles: { fetch: async () => rollen, setPositions: async (x) => { gesendet = x; for (const y of x) y.role.position = y.position; } }, members: { fetchMe: async () => ({ roles: { highest: rollen.get(botId) } }) } });
    return { ...out, gesendet, reihe: [...rollen.values()].filter((r) => r.id !== 'g').sort((a, b) => b.position - a.position).map((r) => r.id) };
  };
  const soll = ROLES.map((r) => state.roles[r.key]), id = (k) => state.roles[k], alteReihe = [...soll.filter((x) => ![id('modLead'), id('moderator')].includes(x))]; alteReihe.splice(alteReihe.indexOf(id('securityLead')) + 2, 0, id('modLead'), id('moderator'));
  const mitFremden = ['1', '2', ...alteReihe.slice(0, 10), '3', ...alteReihe.slice(10), '4'], r = await lauf(mitFremden);
  assert.deepEqual(r.reihe.filter((x) => x.length === 4), soll, 'unsere Rollen stehen in der Reihenfolge aus config.js'); for (const f of ['1', '2', '3', '4']) assert.equal(r.reihe.indexOf(f), mitFremden.indexOf(f), 'fremde Rollen behalten ihren Platz');
  assert.ok(r.gesendet.every((x) => x.role.id.length === 4 && x.position < mitFremden.length) && !r.drueber.length); assert.equal((await lauf(r.reihe)).gesendet, null, 'stimmt es schon, wird nichts gesendet');
  const d = await lauf([id('founder'), '1', ...soll.slice(1).reverse()]); assert.deepEqual([d.drueber, d.reihe], [['Founder'], [id('founder'), '1', ...soll.slice(1)]], 'liegt eine Rolle darüber, werden die anderen trotzdem sortiert'); state.roles = alt;
}
{ const p = (k) => ROLES.findIndex((r) => r.key === k); assert.ok(p('modLead') < p('moderator') && p('moderator') < p('devLead'), 'Moderation steht über der Entwicklung'); }
for (const k of Object.keys(state)) if (!(k in alt)) delete state[k]; Object.assign(state, alt); if (KI !== undefined) process.env.GROQ_API_KEY = KI;
console.log('OK: Wahlen, Fälle, Strafen, Dateien und eigene Sprachkanäle.');
