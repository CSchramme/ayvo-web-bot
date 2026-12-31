// Prüft die Feiertagsgrüße (src/feiertage.js) mit einem erfundenen Server. Läuft in check.js mit und auch einzeln: node scripts/check-feiertage.js
import assert from 'node:assert/strict';
import { ChannelType } from 'discord.js';
import { FEIERTAGE, berlinMs, faellig, gruss, naechster, ostern, termine } from '../src/feiertage.js';
import { breite, lesbar } from '../src/bild.js';
import { state } from '../src/ui.js';

const MIN = 60_000, STD = 60 * MIN;
// Ostern laut Kalender, Uhrzeiten in Winter- und Sommerzeit
for (const [j, m, t] of [[2024, 3, 31], [2025, 4, 20], [2026, 4, 5], [2027, 3, 28], [2028, 4, 16], [2038, 4, 25], [2285, 3, 22]]) assert.deepEqual(ostern(j), [m, t], `Ostern ${j}`);
assert.equal(new Date(berlinMs(2027, 1, 1, 0)).toISOString(), '2026-12-31T23:00:00.000Z', 'Neujahr genau um 00:00 Uhr in Berlin, eine Minute nach 23:59');
assert.equal(new Date(berlinMs(2027, 3, 28, 9)).toISOString(), '2027-03-28T07:00:00.000Z', 'Ostern 2027 fällt auf die Zeitumstellung');
assert.equal(new Date(berlinMs(2027, 10, 31, 17)).toISOString(), '2027-10-31T16:00:00.000Z', 'Halloween 2027 auch');
const silvester = Date.parse('2026-12-31T20:00:00Z');
assert.deepEqual([naechster(silvester).key, naechster(silvester).jahr], ['neujahr', 2027]);
assert.equal(new Set(termine(silvester).map((t) => `${t.key}-${t.jahr}`)).size, termine(silvester).length);

const vorher = { feiertage: state.feiertage, channels: state.channels }, log = console.log, err = console.error;
state.channels = { ...state.channels, news: 'n', teamNews: 't' }; delete state.feiertage; console.log = console.error = () => {};
const post = { n: [], t: [] }; let kaputt = false, weiter = 0;
const kanal = (id, type) => ({ id, name: id, type, send: async (p) => { if (kaputt && id === 't') throw new Error('Missing Access'); post[id].push(p); return { id: `${id}${post[id].length}`, crosspost: async () => { weiter++; } }; } });
const guild = { channels: { cache: new Map([['n', kanal('n', ChannelType.GuildAnnouncement)], ['t', kanal('t', ChannelType.GuildText)]]) } };
const text = (p) => JSON.stringify(p.components[0].toJSON()), zahl = () => [post.n.length, post.t.length], null0 = berlinMs(2027, 1, 1, 0);

await faellig(guild, null0 - 1); assert.deepEqual(zahl(), [0, 0], 'um 23:59 Uhr noch nichts');
kaputt = true; await Promise.all([faellig(guild, null0), faellig(guild, null0)]); assert.deepEqual(zahl(), [1, 0], 'gleichzeitige Läufe schicken nur einmal');
kaputt = false; await faellig(guild, null0 + MIN); assert.deepEqual(zahl(), [1, 1], 'nur der fehlende Kanal wird nachgeholt');
await faellig(guild, null0 + 2 * MIN); await faellig(guild, null0 + 5 * STD); assert.deepEqual(zahl(), [1, 1], 'danach kommt nichts doppelt'); assert.equal(weiter, 1);
assert.match(text(post.n[0]), /Frohes neues Jahr 2027!/); assert.match(text(post.t[0]), /Frohes neues Jahr 2027, Team!/); assert.notEqual(text(post.n[0]), text(post.t[0]));
delete state.feiertage; await faellig(guild, null0 + 6 * STD); assert.deepEqual(zahl(), [1, 1], 'nach sechs Stunden wird nichts mehr nachgeholt');
console.log = log; console.error = err;

const offen = Object.entries(FEIERTAGE).flatMap(([key, f]) => ['alle', 'team'].map((art) => [key, f, art]));
await Promise.all(Array.from({ length: 4 }, async () => { for (let o; (o = offen.shift());) {
  const [key, f, art] = o;
  const [zeilen, unter] = f[art].bild(2027), p = await gruss(key, art, 2027), t = text(p);
  assert.ok(zeilen.length <= 3 && [...zeilen, unter].every((z) => lesbar(z) === z), `${key}/${art}: die Schrift kennt alle Zeichen`);
  assert.ok(breite(unter, 30) <= 560, `${key}/${art}: kleine Zeile bleibt links`);
  assert.equal(p.files.length, 1); assert.equal(p.files[0].attachment.subarray(0, 6).toString(), 'GIF89a', `${key}/${art}: bewegt`); assert.ok(p.files[0].attachment.length > 50_000 && p.files[0].attachment.length < 1_000_000); assert.ok(t.includes(`attachment://${p.files[0].name}`));
  assert.deepEqual(p.allowedMentions, { parse: [] }, 'ein Gruß pingt niemanden'); assert.doesNotMatch(t, /<@|@everyone|@here/);
} }));
Object.assign(state, vorher); if (!vorher.feiertage) delete state.feiertage;
console.log('OK: Feiertagsgrüße.');
