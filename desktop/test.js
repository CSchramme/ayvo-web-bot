// Test für desktop/sync.ps1 gegen einen Schein-Server (nur unter Windows): Login, Startmenü, Selbst-Update, Rechte-Änderung, Entfernen.
// Aufruf: node desktop/test.js   (legt kurz Startmenü-Einträge unter AYVO an und entfernt sie wieder; ohne Laufwerk)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const src = readFileSync(new URL('sync.ps1', import.meta.url), 'utf8');
let script = src;
let apps = ['team', 'dev'];
const seen = [];
const srv = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let body = '';
  for await (const c of req) body += c;
  seen.push(`${req.method} ${url.pathname} ${req.headers.authorization ?? ''} ${body}`);
  if (url.pathname === '/desktop/sync.ps1') { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(script); }
  if (url.pathname === '/auth/login') { res.writeHead(302, { Location: `http://127.0.0.1:${url.searchParams.get('port')}/?code=einmal1` }); return res.end(); }
  if (url.pathname.startsWith('/desktop/icons/')) { res.writeHead(200); return res.end(readFileSync(new URL(`icons/${url.pathname.slice(15)}`, import.meta.url))); }
  if (url.pathname === '/api/desktop') {
    const ok = JSON.parse(body).code === 'einmal1' || req.headers.authorization === 'Bearer schluessel1';
    res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json; charset=utf-8' });
    const all = { team: { id: 'team', name: 'AYVO Team', url: 'https://team.example' }, dev: { id: 'dev', name: 'AYVO Developers', url: 'https://dev.example' } };
    return res.end(JSON.stringify(ok ? { name: 'Jürgen', token: 'schluessel1', icons: `http://127.0.0.1:${srv.address().port}/desktop/icons/`, drive: null, apps: apps.map((a) => all[a]) } : { error: 'nein' }));
  }
  res.writeHead(404).end();
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const dir = mkdtempSync(join(tmpdir(), 'ayvo-'));
const ps1 = join(dir, 'sync.ps1');
copyFileSync(new URL('sync.ps1', import.meta.url), ps1);
const menu = join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'AYVO');
const run = (...args) => new Promise((resolve) => {
  // asynchron, damit der Schein-Server im selben Prozess antworten kann
  import('node:child_process').then(({ execFile }) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
    `[Console]::OutputEncoding = [Text.Encoding]::UTF8; & '${ps1}' -Base ${base} ${args.join(' ')}; exit $LASTEXITCODE`],
    { env: { ...process.env, AYVO_TEST: '1' }, encoding: 'utf8' }, (err, out) => resolve({ code: err?.code ?? 0, out })));
});
assert.ok(!existsSync(menu), 'AYVO ist auf diesem PC schon eingerichtet; Test würde es überschreiben');

try {
  // 1. Einrichtung: Login über 127.0.0.1, zwei Apps
  let r = await run('-Setup');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Angemeldet als Jürgen/);
  assert.deepEqual(readdirSync(menu).sort(), ['AYVO Developers.lnk', 'AYVO Team.lnk']);
  assert.ok(existsSync(join(process.env.LOCALAPPDATA, 'AYVO', 'icons', 'dev.ico')));
  assert.ok(seen.some((s) => s.includes('"code":  "einmal1"') || s.includes('"code":"einmal1"')), seen.join('\n'));

  // 2. Windows-Start: Skript auf dem Server geändert, Developers-Recht weg -> Skript erneuert sich, Eintrag verschwindet
  script = `${src}\n# neue Fassung\n`;
  apps = ['team'];
  r = await run();
  assert.equal(r.code, 0, r.out);
  assert.match(readFileSync(ps1, 'utf8'), /# neue Fassung/);
  assert.deepEqual(readdirSync(menu), ['AYVO Team.lnk']);
  assert.ok(seen.some((s) => s.startsWith('POST /api/desktop Bearer schluessel1')), 'Schlüssel nicht erneuert');
  const lnk = execFileSync('powershell.exe', ['-NoProfile', '-Command', `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${join(menu, 'AYVO Team.lnk')}'); "$($s.TargetPath)|$($s.Arguments)"`], { encoding: 'utf8' });
  assert.match(lnk, /msedge\.exe\|--app=https:\/\/team\.example/i);
} finally {
  // 3. Deinstallation
  const r = await run('-Remove');
  assert.equal(r.code, 0, r.out);
  assert.ok(!existsSync(menu), 'Startmenü-Ordner nicht entfernt');
  assert.ok(!existsSync(join(process.env.LOCALAPPDATA, 'AYVO', 'config.json')), 'Konfiguration nicht entfernt');
  srv.close();
}
console.log('OK: Desktop-Skript richtet ein, aktualisiert sich und entfernt alles wieder.');
