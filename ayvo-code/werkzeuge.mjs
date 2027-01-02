// Was Ayvo Code im Projekt tun kann. Lesen geht ohne Nachfrage, Ändern, Befehle und Internetsuche nur nach einem Ja.
// Alles bleibt im Projektordner. Dateien mit Zugangsdaten werden auch zum Lesen erst freigegeben, ihr Inhalt ginge sonst an den KI-Anbieter.
import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const SKIP = new Set(['node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.next', '.nuxt', '.venv', 'venv', '__pycache__', 'target', 'vendor', '.cache', 'coverage']);
const GEHEIM = /^(\.env(\..+)?|\.npmrc|\.netrc|\.pgpass|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519)|credentials(\.json)?|secrets?\.(json|ya?ml|toml))$|\.(pem|key|p12|pfx|jks|keystore)$/i;
const OFFEN = /^\.env\.(example|sample|template|dist)$/i;
const MAX_DATEI = 2_000_000, MAX_TEXT = 14_000;

export const geheim = (pfad) => pfad.split(/[\\/]/).some((t) => GEHEIM.test(t) && !OFFEN.test(t));
/** Steuerzeichen und unsichtbare Zeichen sichtbar machen: Eine Datei oder das Modell darf die Anzeige vor einer Freigabe nicht verfälschen. */
export const sauber = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const klar = (m) => Object.assign(new Error(m), { klar: true });
const kurz = (s, n = MAX_TEXT) => (s.length > n ? `${s.slice(0, n)}\n… gekürzt, ${s.length - n} Zeichen fehlen` : s);

/** Pfad im Projekt auflösen. Verknüpfungen werden verfolgt, damit keine aus dem Projekt herausführt. */
export function pfad(wurzel, p) {
  if (typeof p !== 'string' || !p.trim() || p.includes('\0')) throw klar('Der Pfad fehlt.');
  const root = realpathSync(wurzel), ziel = resolve(root, p);
  let da = ziel; const rest = [];
  const gibt = (x) => { try { lstatSync(x); return true; } catch { return false; } };
  while (!gibt(da) && dirname(da) !== da) { rest.unshift(basename(da)); da = dirname(da); }
  let echt; try { echt = join(realpathSync(da), ...rest); } catch { throw klar(`${p} ist eine Verknüpfung ins Leere.`); }
  const rel = relative(root, echt);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw klar(`${p} liegt außerhalb des Projekts. Das ist nicht erlaubt.`);
  if (/:/.test(rel)) throw klar(`${p} ist kein normaler Dateiname.`); // versteckte Datenströme unter Windows
  return { voll: echt, rel: rel.split(sep).join('/') || '.' };
}
function lies(voll, rel) {
  const s = statSync(voll, { throwIfNoEntry: false });
  if (!s) throw klar(`${rel} gibt es nicht.`);
  if (!s.isFile()) throw klar(`${rel} ist keine Datei.`);
  if (s.size > MAX_DATEI) throw klar(`${rel} ist zu groß (${Math.round(s.size / 1e6)} MB).`);
  const b = readFileSync(voll);
  if (b.includes(0)) throw klar(`${rel} ist keine Textdatei.`);
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b); } catch { throw klar(`${rel} ist nicht als UTF-8 gespeichert.`); }
}
function* laufe(root, start) {
  const offen = [start];
  while (offen.length) {
    const dir = offen.shift();
    let list; try { list = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of list.sort((a, b) => a.name.localeCompare(b.name))) {
      const voll = join(dir, e.name), rel = relative(root, voll).split(sep).join('/');
      if (e.isDirectory()) { if (!SKIP.has(e.name)) offen.push(voll); } else if (e.isFile()) yield { voll, rel };
    }
  }
}

/** Zeilenvergleich: [' ' | '-' | '+', Text, alte Zeile, neue Zeile]. */
export function vergleich(alt, neu) {
  const a = alt === '' ? [] : alt.replace(/\r\n/g, '\n').split('\n'), b = neu === '' ? [] : neu.replace(/\r\n/g, '\n').split('\n');
  let v = 0; while (v < a.length && v < b.length && a[v] === b[v]) v++;
  let h = 0; while (h < a.length - v && h < b.length - v && a[a.length - 1 - h] === b[b.length - 1 - h]) h++;
  const x = a.slice(v, a.length - h), y = b.slice(v, b.length - h), out = a.slice(0, v).map((t) => [' ', t]);
  if (x.length * y.length > 4_000_000) out.push(...x.map((t) => ['-', t]), ...y.map((t) => ['+', t]));
  else {
    const w = y.length + 1, L = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { out.push([' ', x[i]]); i++; j++; }
      else if (i < x.length && (j >= y.length || L[(i + 1) * w + j] >= L[i * w + j + 1])) out.push(['-', x[i++]]);
      else out.push(['+', y[j++]]);
    }
  }
  out.push(...a.slice(a.length - h).map((t) => [' ', t]));
  let n = 1, m = 1;
  return out.map(([k, t]) => [k, t, k === '+' ? null : n++, k === '-' ? null : m++]);
}

const param = (props, required) => ({ type: 'object', properties: props, required });
const S = (description) => ({ type: 'string', description }), N = (description) => ({ type: 'integer', description });
export const LISTE = [
  ['list_files', 'Dateien im Projekt auflisten, ohne node_modules, .git und Build-Ordner.', param({ path: S('Ordner, Standard ist das Projekt') }, [])],
  ['search', 'Text in Dateien suchen (wörtlich, Groß und Klein egal). Gibt Datei:Zeile: Text.', param({ text: S('gesuchter Text'), path: S('Ordner oder Datei'), extension: S('nur diese Endung, z. B. js') }, ['text'])],
  ['read_file', 'Datei lesen. Jede Zeile beginnt mit Nummer und Tab, beides gehört nicht zum Inhalt.', param({ path: S('Datei'), from: N('erste Zeile'), lines: N('Anzahl, höchstens 400') }, ['path'])],
  ['edit_file', 'Eine Stelle in einer Datei ersetzen. old muss genau so und nur einmal vorkommen, sonst mehr Zeilen drumherum angeben.', param({ path: S('Datei'), old: S('bisheriger Text'), new: S('neuer Text') }, ['path', 'old', 'new'])],
  ['write_file', 'Neue Datei anlegen oder eine kleine ganz ersetzen. Für Änderungen edit_file nehmen.', param({ path: S('Datei'), content: S('ganzer Inhalt') }, ['path', 'content'])],
  ['run_command', `Befehl im Projektordner ausführen (${process.platform === 'win32' ? 'Windows PowerShell' : 'sh'}), höchstens 2 Minuten, ohne Eingaben.`, param({ command: S('Befehl') }, ['command'])],
  ['web_search', 'Im Internet suchen, zum Beispiel nach aktuellen Versionen, Dokumentation oder Fehlermeldungen. Die Person gibt jede Suche frei.', param({ query: S('kurzer Suchbegriff, nie Zugangsdaten oder Code aus dem Projekt') }, ['query'])],
].map(([name, description, parameters]) => ({ type: 'function', function: { name, description, parameters } }));

const endeBaum = (p) => { if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true }).on('error', () => p.kill()); else try { process.kill(-p.pid, 'SIGKILL'); } catch { p.kill('SIGKILL'); } };
function ausfuehren(befehl, cwd, signal, ms = 120_000) {
  const win = process.platform === 'win32';
  const env = { ...process.env }; delete env.AYVO_HUB_KEY; // Programme im Projekt brauchen den Zugang nicht
  return new Promise((fertig) => {
    const p = win ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${befehl}\nif ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }`], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      : spawn('/bin/sh', ['-c', befehl], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let out = '', grund = '';
    const nimm = (d) => { out += d; if (out.length > 200_000) out = out.slice(0, 5_000) + '\n…\n' + out.slice(-100_000); };
    p.stdout.setEncoding('utf8').on('data', nimm); p.stderr.setEncoding('utf8').on('data', nimm);
    const halt = (g) => { grund ||= g; endeBaum(p); };
    const zeit = setTimeout(() => halt('nach 2 Minuten abgebrochen'), ms), stopp = () => halt('von der Person abgebrochen');
    signal?.addEventListener('abort', stopp, { once: true });
    const ende = (code) => { clearTimeout(zeit); signal?.removeEventListener('abort', stopp); fertig({ code, out, grund }); };
    p.on('error', (e) => { out += e.message; ende(-1); }); p.on('close', ende);
  });
}

/**
 * Führt einen Aufruf aus und gibt den Text fürs Modell zurück.
 * fragen({ art, titel, ... }) entscheidet: { ja: true } oder { ja: false, hinweis }. zurueck sammelt Änderungen für „rückgängig“. suche(begriff) sucht über den KI-Hub im Internet.
 */
export async function fuehreAus(name, a, { wurzel, fragen, zurueck = [], signal, suche }) {
  const nein = (r) => `Die Person hat das abgelehnt.${r.hinweis ? ` Sie schreibt dazu: ${r.hinweis}` : ' Frag nach, was sie stattdessen möchte, oder nimm einen anderen Weg.'}`;
  try {
    if (name === 'list_files') {
      const root = realpathSync(wurzel), p = pfad(wurzel, a.path || '.');
      if (!statSync(p.voll, { throwIfNoEntry: false })?.isDirectory()) throw klar(`${p.rel} ist kein Ordner.`);
      const out = []; for (const f of laufe(root, p.voll)) { out.push(f.rel); if (out.length > 400) break; }
      return out.length ? out.slice(0, 400).join('\n') + (out.length > 400 ? '\n… es gibt mehr, nimm einen Unterordner' : '') : 'Der Ordner ist leer.';
    }
    if (name === 'search') {
      const root = realpathSync(wurzel), p = pfad(wurzel, a.path || '.'), q = String(a.text ?? '').toLowerCase(), end = String(a.extension ?? '').replace(/^\*?\./, '').toLowerCase();
      if (!q) throw klar('Der Suchtext fehlt.');
      const s = statSync(p.voll, { throwIfNoEntry: false }); if (!s) throw klar(`${p.rel} gibt es nicht.`);
      const out = [];
      for (const f of s.isFile() ? [p] : laufe(root, p.voll)) {
        if (signal?.aborted || out.length >= 80) break;
        if (geheim(f.rel) || (end && !f.rel.toLowerCase().endsWith(`.${end}`))) continue;
        let t; try { t = lies(f.voll, f.rel); } catch { continue; }
        if (!t.toLowerCase().includes(q)) continue;
        for (const [i, z] of t.split(/\r?\n/).entries()) if (z.toLowerCase().includes(q)) { out.push(`${f.rel}:${i + 1}: ${z.trim().slice(0, 200)}`); if (out.length >= 80) break; }
      }
      return kurz(out.join('\n') || 'Nichts gefunden.');
    }
    if (name === 'read_file') {
      const p = pfad(wurzel, a.path);
      if (!existsSync(p.voll)) throw klar(`${p.rel} gibt es nicht.`);
      if (geheim(p.rel) || p.rel.split('/')[0] === '.git') { const r = await fragen({ art: 'geheim', titel: p.rel }); if (!r.ja) return nein(r); }
      const z = lies(p.voll, p.rel).split(/\r?\n/), von = Math.max(1, Math.floor(a.from) || 1), n = Math.min(400, Math.max(1, Math.floor(a.lines) || 400));
      const teil = z.slice(von - 1, von - 1 + n), bis = von - 1 + teil.length;
      return kurz(teil.map((t, i) => `${von + i}\t${t}`).join('\n')) + (bis < z.length ? `\n(Zeile ${von} bis ${bis} von ${z.length})` : '');
    }
    if (name === 'edit_file' || name === 'write_file') {
      const p = pfad(wurzel, a.path), da = existsSync(p.voll);
      if (/^\.git(\/|$)/i.test(p.rel)) throw klar('Dateien in .git ändert Ayvo Code nicht.');
      const alt = da ? lies(p.voll, p.rel) : '';
      let neu;
      if (name === 'edit_file') {
        if (!da) throw klar(`${p.rel} gibt es nicht.`);
        if (typeof a.old !== 'string' || !a.old || typeof a.new !== 'string') throw klar('old und new fehlen.');
        const crlf = alt.includes('\r\n'), form = (s) => (crlf ? s.replace(/\r?\n/g, '\r\n') : s), teile = alt.split(form(a.old));
        if (teile.length !== 2) throw klar(teile.length < 2 ? 'old kommt so nicht vor. Lies die Stelle noch einmal und übernimm sie genau.' : `old kommt ${teile.length - 1}-mal vor. Gib mehr Zeilen drumherum an.`);
        neu = teile.join(form(a.new));
      } else {
        if (typeof a.content !== 'string') throw klar('content fehlt.');
        neu = alt.includes('\r\n') ? a.content.replace(/\r?\n/g, '\r\n') : a.content;
      }
      if (da && neu === alt) return 'Die Datei sieht schon so aus, nichts geändert.';
      const r = await fragen({ art: 'aendern', titel: p.rel, neu: !da, geheim: geheim(p.rel), zeilen: vergleich(alt, neu) });
      if (!r.ja) return nein(r);
      const jetzt = pfad(wurzel, a.path); // während der Frage kann sich etwas geändert haben
      if (jetzt.voll !== p.voll || existsSync(p.voll) !== da || (da && lies(p.voll, p.rel) !== alt)) throw klar('Die Datei hat sich inzwischen geändert. Lies sie neu.');
      mkdirSync(dirname(p.voll), { recursive: true });
      writeFileSync(p.voll, neu);
      zurueck.push({ ...p, alt: da ? alt : null, neu });
      return `${p.rel} ist ${da ? 'geändert' : 'angelegt'}.`;
    }
    if (name === 'run_command') {
      const befehl = String(a.command ?? '').trim(); if (!befehl) throw klar('Der Befehl fehlt.');
      const r = await fragen({ art: 'befehl', titel: befehl }); if (!r.ja) return nein(r);
      const { code, out, grund } = await ausfuehren(befehl, realpathSync(wurzel), signal), t = out.trim();
      return `${grund ? `Abgebrochen: ${grund}` : `Beendet mit Code ${code}`}\n${t.length > MAX_TEXT ? `${t.slice(0, 3000)}\n… gekürzt …\n${t.slice(-(MAX_TEXT - 3000))}` : t || '(keine Ausgabe)'}`;
    }
    if (name === 'web_search') {
      const begriff = String(a.query ?? '').replace(/\s+/g, ' ').trim(); if (!begriff) throw klar('Der Suchbegriff fehlt.');
      if (begriff.length > 300) throw klar('Der Suchbegriff ist zu lang, höchstens 300 Zeichen.');
      if (!suche) throw klar('Die Internetsuche gibt es hier nicht.');
      const r = await fragen({ art: 'internet', titel: begriff }); if (!r.ja) return nein(r);
      return kurz(await suche(begriff));
    }
    return `Das Werkzeug ${name} gibt es nicht. Es gibt: ${LISTE.map((t) => t.function.name).join(', ')}.`;
  } catch (e) { return `Fehler: ${e.klar ? e.message : `${e.code ?? ''} ${e.message}`.trim()}`; }
}

/** Letzte Änderung zurücknehmen, aber nur, wenn die Datei seitdem unberührt ist. */
export function rueckgaengig(zurueck) {
  const x = zurueck.at(-1);
  if (!x) return 'Es gibt nichts zurückzunehmen.';
  if (!existsSync(x.voll) || readFileSync(x.voll, 'utf8') !== x.neu) return `${x.rel} hat sich seitdem geändert, ich lasse die Datei so.`;
  if (x.alt === null) rmSync(x.voll); else writeFileSync(x.voll, x.alt);
  zurueck.pop();
  return x.alt === null ? `${x.rel} ist wieder entfernt.` : `${x.rel} ist wieder wie vorher.`;
}
