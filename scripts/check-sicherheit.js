// Sicherheit der Websites: kein fremder Code in Seiten (XSS), keine Anfragen im Namen anderer (CSRF), keine Formeln in Exporten.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { attachMeet } from '../src/meet.js';
import { toHtml } from '../src/seitentexte.js';
import { render } from '../src/mailhtml.js';
import { transcriptHtml } from '../src/transcript.js';
import { csvZelle } from '../src/warteliste.js';
import { fremdeSeite, handle } from '../src/web.js';

const WEB = new URL('../', import.meta.url), lies = (p) => readFileSync(new URL(p, WEB), 'utf8');
const dateien = ['web', 'web/site', 'serverpanel/public', 'desktop/shell'].flatMap((d) => readdirSync(new URL(`${d}/`, WEB)).map((f) => `${d}/${f}`));

// Seiten: Skripte nur als Datei, sonst würde die Content-Security-Policy sie ohnehin sperren
for (const f of dateien.filter((x) => x.endsWith('.html'))) {
  const html = lies(f).replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!/<script(?![^>]*\s(?:src=|type="application\/ld\+json"))[^>]*>/i.test(html), `${f}: kein Skript direkt in der Seite`);
  assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=/i.test(html), `${f}: keine on…-Attribute`);
  assert.ok(!/javascript:/i.test(html), `${f}: keine javascript:-Links`);
}
// Skripte: nichts, was Text als Code ausführt. HTML aus Text bauen nur die Dateien dieser Liste, neue Seiten nutzen h() mit textContent
const MIT_HTML = new Set(['ai', 'anmelden', 'app', 'apply', 'beta', 'cookie', 'dateien', 'gesetz', 'landing', 'leiste', 'mail', 'meet', 'notify', 'shop', 'stimme', 'teamdata', 'verwaltung', 'websites'].map((n) => `web/${n}.js`).concat('serverpanel/public/app.js', 'desktop/shell/app.js'));
for (const f of dateien.filter((x) => x.endsWith('.js') && x !== 'web/shop3d.js')) { // shop3d.js ist die fertige 3D-Bibliothek
  const js = lies(f);
  assert.ok(!/\beval\(|new Function\(|document\.write|\.outerHTML\s*=|\bset(?:Timeout|Interval)\(\s*['"`]/.test(js), `${f}: führt Text als Code aus`);
  if (/\.innerHTML\s*=|insertAdjacentHTML/.test(js)) assert.ok(MIT_HTML.has(f), `${f}: baut HTML aus Text. Bitte Elemente mit textContent bauen oder alles mit esc() maskieren und hier eintragen.`);
}
for (const f of ['web/shop.js', 'web/verwaltung.js', 'web/websites.js']) assert.match(lies(f), /const esc = .*&lt;.*&quot;.*&#39;/, `${f}: esc() maskiert alle fünf Zeichen`);

// Was der Server selbst zu HTML macht
const BOESE = '"\'><img src=x onerror=alert(1)><script>alert(1)</script>';
const sauber = (html, wo) => assert.ok(!/<img src=x|<script>alert/.test(html), `${wo}: Eingabe bleibt Text`);
sauber(toHtml(`${BOESE} **${BOESE}** [x](https://a.de)`), 'Website-Texte');
for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', '//fremd.de', 'vbscript:x']) assert.doesNotMatch(toHtml(`[x](${u})`), /<a /, `Website-Texte: kein Link auf ${u}`);
sauber(render({ title: BOESE, text: `${BOESE}\n\n# ${BOESE}\n\n- ${BOESE}\n\n[${BOESE.replace(/[\][]/g, '')}](https://a.de)`, site: 'https://a.de', preheader: BOESE, reason: BOESE }), 'Mails');
assert.doesNotMatch(render({ title: 'x', text: '[x](javascript:alert(1))', site: 'https://a.de', preheader: '' }), /href="javascript/i);
sauber(transcriptHtml({ num: 1, type: BOESE, subject: BOESE, details: BOESE, userName: BOESE, userTag: BOESE, claimedByName: BOESE }, [{ saved: BOESE, createdTimestamp: 0, attachments: new Map([['1', { url: 'javascript:alert(1)', name: BOESE }]]), member: { displayName: BOESE }, author: { bot: false } }]), 'Transkript');

// Anfragen von anderen Seiten, auch von Nachbar-Subdomains
const H = 'team.ayvo-home.eu';
for (const [kopf, fremd, was] of [
  [{}, false, 'Programme ohne Browser-Kopfzeilen'], [{ 'sec-fetch-site': 'same-origin' }, false, 'eigene Seite'], [{ 'sec-fetch-site': 'none' }, false, 'direkt aufgerufen'],
  [{ 'sec-fetch-site': 'same-site', origin: 'https://demo.ayvo-home.eu' }, true, 'andere Subdomain'], [{ 'sec-fetch-site': 'cross-site' }, true, 'fremde Seite'],
  [{ origin: `https://${H}` }, false, 'älterer Browser, eigene Seite'], [{ origin: 'https://fremd.example' }, true, 'älterer Browser, fremde Seite'], [{ origin: 'null' }, true, 'abgeschotteter Rahmen'], [{ origin: `https://${H}.fremd.example` }, true, 'ähnliche Adresse'],
]) assert.equal(fremdeSeite(kopf, H), fremd, was);
const frag = async (headers, url = '/auth/logout', method = 'POST') => { let code = 0; await handle({ method, url, headers: { host: 'localhost:3000', ...headers }, socket: {} }, { setHeader() {}, writeHead(c) { code = c; }, end() {} }, {}, {}); return code; };
assert.equal(await frag({ 'sec-fetch-site': 'same-site' }), 403, 'fremde Seite kann nichts auslösen');
assert.equal(await frag({ 'sec-fetch-site': 'same-origin' }), 200, 'eigene Seite geht weiter');
assert.equal(await frag({ 'sec-fetch-site': 'same-origin' }, '//auth/logout'), 200, 'doppelter Schrägstrich ist keine fremde Domain');
assert.equal(await frag({}, 'http://[', 'GET'), 400, 'kaputte Adresse: saubere Antwort statt Fehler');

// Kaputte Verbindungsanfragen dürfen den Bot nie beenden: Jede wird nur geschlossen
const srv = createServer((q, r) => r.end()); attachMeet(srv, {}, () => null); await new Promise((ok) => { srv.listen(0, '127.0.0.1', ok); });
for (const weg of ['//', 'http://[', '/ws/meet/aaaaaaaaaaaa', '/%']) {
  await new Promise((ok, fehler) => {
    const c = connect(srv.address().port, '127.0.0.1', () => c.write(`GET ${weg} HTTP/1.1\r\nHost: x\r\nOrigin: http://fremd.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`));
    c.on('data', () => fehler(new Error(`Meet nimmt ${weg} an`))); c.on('error', ok); c.on('close', ok);
  });
}
srv.close(); srv.closeAllConnections();

// Exporte: Excel führt nichts aus
assert.equal(csvZelle('=1+1@a.de'), "'=1+1@a.de"); assert.equal(csvZelle('@x'), "'@x"); assert.equal(csvZelle('a;"b'), '"a;""b"'); assert.equal(csvZelle('max@a.de'), 'max@a.de');
