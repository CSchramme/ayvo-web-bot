#!/usr/bin/env node
// Ayvo Code: Ayvo AI fürs Programmieren im Terminal. Start im Projektordner mit „ayvo-code“.
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { Gespraech, hub } from './gespraech.mjs';
import { rueckgaengig, sauber } from './werkzeuge.mjs';

const VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
const ORDNER = process.env.AYVO_CODE_HOME || join(homedir(), '.ayvo-code'), DATEI = join(ORDNER, 'config.json');
const URL_STANDARD = 'https://api.ayvo-home.eu';
const MODELLE = { code: 'ayvo-code', impuls: 'ayvo-impuls', fokus: 'ayvo-fokus', atlas: 'ayvo-atlas' };

// ---------- Farben: die Pastelltöne aus dem Ayvo-Design ----------
const TTY = process.stdout.isTTY, BUNT = TTY && !process.env.NO_COLOR && process.env.TERM !== 'dumb';
const farbe = (r, g, b) => (s) => (BUNT ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[39m` : String(s));
const gruen = farbe(95, 200, 130), rot = farbe(235, 120, 100), blau = farbe(110, 165, 245), violett = farbe(165, 140, 240);
const fett = (s) => (BUNT ? `\x1b[1m${s}\x1b[22m` : String(s)), matt = (s) => (BUNT ? `\x1b[2m${s}\x1b[22m` : String(s));
const pille = (s) => (BUNT ? `\x1b[7m\x1b[1m ${s} \x1b[0m` : `[${s}]`);
const zeile = (s = '') => process.stdout.write(`${s}\n`);

// ---------- Einstellungen ----------
const gespeichert = () => { try { return JSON.parse(readFileSync(DATEI, 'utf8')); } catch { return {}; } };
function adresse(u) {
  let x; try { x = new URL(u); } catch { throw new Error('AYVO_API_URL ist keine gültige Adresse.'); }
  if (x.protocol !== 'https:' && !(x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname))) throw new Error('AYVO_API_URL muss mit https:// beginnen, sonst ginge dein Zugang unverschlüsselt durchs Netz.');
  return x.href.replace(/\/$/, '');
}
function speichern(cfg) { mkdirSync(ORDNER, { recursive: true, mode: 0o700 }); writeFileSync(DATEI, `${JSON.stringify(cfg, null, 2)}\n`, { mode: 0o600 }); try { chmodSync(DATEI, 0o600); } catch { /* Windows regelt das über den Benutzerordner */ } }

// ---------- Eingabe ----------
let rl = null, stumm = false, abbruch = null, wartet = null, puffer = [], zu = false, sammel = null;
const stueck = [];
function eingabe() {
  const schreib = process.stdout.write.bind(process.stdout);
  rl = createInterface({ input: process.stdin, output: { write: (s, ...x) => (stumm ? true : schreib(s, ...x)), isTTY: TTY, get columns() { return process.stdout.columns; }, on: () => {}, once: () => {}, emit: () => {}, removeListener: () => {}, end: () => {} }, terminal: !!process.stdin.isTTY, historySize: 200 });
  // Eingefügter Text kommt als viele Zeilen kurz nacheinander: zu einer Nachricht zusammenfassen
  rl.on('line', (z) => { stueck.push(z); clearTimeout(sammel); sammel = setTimeout(() => { const t = stueck.splice(0).join('\n'); if (wartet) { const w = wartet; wartet = null; w(t); } else if (!abbruch) puffer.push(t); }, process.stdin.isTTY ? 25 : 0); });
  rl.on('SIGINT', () => {
    if (wartet && abbruch) { const w = wartet; wartet = null; zeile(); abbruch.abort(new Error('Abgebrochen.')); w(null); } // während einer Rückfrage
    else if (abbruch) abbruch.abort(new Error('Abgebrochen.'));
    else if (rl.line) { rl.write(null, { ctrl: true, name: 'u' }); } else { zeile(); rl.close(); }
  });
  rl.on('close', () => { zu = true; setTimeout(() => { wartet?.(null); wartet = null; }, 30); });
}
/** Eine Eingabe holen, null = Ende oder Abbruch. frisch: vorher Getipptes zählt nicht als Antwort (Freigaben). */
function frage(text, { frisch = false, geheim = false } = {}) {
  if (frisch) { puffer = []; stueck.length = 0; }
  if (puffer.length) { const t = puffer.shift(); zeile(text + t); return Promise.resolve(t); }
  if (zu) return Promise.resolve(null);
  return new Promise((ok) => {
    rl.setPrompt(text); rl.prompt(); stumm = geheim;
    wartet = (t) => { if (geheim) { stumm = false; zeile(); rl.history?.shift(); } ok(t); };
  });
}

// ---------- Ausgabe ----------
let punkt = null;
function denkt(text) {
  clearInterval(punkt); punkt = null;
  if (!TTY) return;
  process.stdout.write('\r\x1b[K');
  if (!text) return;
  const t0 = Date.now(), bild = () => { const s = Math.floor((Date.now() - t0) / 1000); process.stdout.write(`\r\x1b[K${matt(`${text}${'.'.repeat(1 + (s % 3))}${s >= 3 ? `  ${s} s, Strg+C bricht ab` : ''}`)}`); };
  bild(); punkt = setInterval(bild, 1000);
}
/** Antwort zeigen: Überschriften und Fettes hervorheben, Code einrücken. */
function text(s) {
  let code = false;
  zeile();
  for (const z of sauber(s).trim().split('\n')) {
    if (/^\s*```/.test(z)) { code = !code; continue; }
    if (code) { zeile(`  ${blau(z)}`); continue; }
    const k = /^#{1,6}\s+(.*)$/.exec(z);
    zeile(k ? fett(k[1]) : z.replace(/\*\*(.+?)\*\*/g, (_, t) => fett(t)).replace(/`([^`]+)`/g, (_, t) => blau(t)));
  }
  zeile();
}
const eine = (s) => { const t = sauber(s).replace(/\n/g, ' ↵ '); return t.length > 100 ? `${t.slice(0, 100)} …` : t; };
const TUT = { list_files: (a) => `Dateien ansehen ${a.path ?? ''}`, search: (a) => `Suchen nach „${a.text}“${a.path ? ` in ${a.path}` : ''}`, read_file: (a) => `Lesen ${a.path}${a.from ? ` ab Zeile ${a.from}` : ''}` };
const ui = {
  denkt, text, warnt: (s) => { denkt(null); zeile(violett(sauber(s))); },
  werkzeug: (name, a) => { if (TUT[name]) zeile(matt(eine(TUT[name](a)))); },
  ergebnis: (name, out) => {
    denkt(null);
    if (out.startsWith('Die Person hat das abgelehnt')) return zeile(matt('  Nicht gemacht.'));
    if (name === 'run_command') { const z = sauber(out).split('\n'); for (const t of z.slice(0, 1).concat(z.length > 13 ? ['…'] : [], z.slice(Math.max(1, z.length - 12)))) zeile(`  ${matt(t.slice(0, 200))}`); }
    else if (out.startsWith('Fehler')) zeile(`  ${matt(eine(out))}`);
    else if (name === 'edit_file' || name === 'write_file') zeile(gruen(eine(out)));
  },
};
/** Änderung zeigen: je Stelle drei Zeilen drumherum. */
function diff(zeilen, alles) {
  const nah = new Uint8Array(zeilen.length);
  zeilen.forEach(([k], i) => { if (k !== ' ') for (let j = Math.max(0, i - 3); j <= Math.min(zeilen.length - 1, i + 3); j++) nah[j] = 1; });
  const out = []; let luecke = false;
  zeilen.forEach(([k, t, a, n], i) => {
    if (!nah[i]) { luecke = true; return; }
    if (luecke && out.length) out.push(matt('     …')); luecke = false;
    const s = `${String(k === '-' ? a : n).padStart(5)} ${k} ${sauber(t)}`;
    out.push(k === '+' ? gruen(s) : k === '-' ? rot(s) : matt(s));
  });
  const zeig = alles ? out : out.slice(0, 60);
  for (const s of zeig) zeile(s);
  return out.length - zeig.length;
}

// ---------- Freigaben ----------
function freigabe({ darfAendern, stumpf }) {
  const immer = { aendern: darfAendern, befehle: new Set() };
  const ja = (q) => { if (q.art === 'befehl') denkt('Befehl läuft'); if (q.art === 'internet') denkt('Sucht im Internet'); return { ja: true }; };
  return async (q) => {
    const kopf = { aendern: q.neu ? 'Neue Datei' : 'Ändern', befehl: 'Befehl', geheim: 'Zugangsdaten', internet: 'Internetsuche' }[q.art];
    zeile(`\n${pille(kopf)} ${fett(sauber(q.titel).split('\n').join('\n  '))}`);
    let rest = 0;
    if (q.art === 'aendern') rest = diff(q.zeilen, false);
    if (q.art === 'geheim') zeile(matt('  Der Inhalt ginge an den KI-Hub und den KI-Anbieter dahinter.'));
    if (q.art === 'internet') zeile(matt('  Der Suchbegriff geht über den KI-Hub an eine Internetsuche.'));
    if ((q.art === 'aendern' && immer.aendern && !q.geheim) || (q.art === 'befehl' && immer.befehle.has(q.titel))) return ja(q);
    if (stumpf) { zeile(matt('  Abgelehnt: ohne Rückfrage geht das nicht.')); return { ja: false, hinweis: `Niemand kann gerade zustimmen. ${q.art === 'internet' ? 'Antworte ohne Internet.' : 'Beschreibe die Änderung stattdessen als Text.'}` }; }
    if (rest) zeile(matt(`  … ${rest} weitere Zeilen, v zeigt alles`));
    const dritte = q.art === 'aendern' && !q.geheim ? ', i = ja, für alle Änderungen in dieser Sitzung' : q.art === 'befehl' ? ', i = ja, für genau diesen Befehl immer' : '';
    zeile(matt(`  j = ja${dritte}, n = nein\n  Oder schreib, was anders sein soll.`));
    for (;;) {
      const roh = await frage(`${violett('Erlauben?')} `, { frisch: true });
      if (roh === null) return { ja: false };
      const t = roh.trim(), k = t.toLowerCase();
      if (['j', 'ja', 'y', 'yes'].includes(k)) return ja(q);
      if (k === 'i' && dritte) { if (q.art === 'aendern') immer.aendern = true; else immer.befehle.add(q.titel); return ja(q); }
      if (['n', 'nein', 'no'].includes(k)) return { ja: false };
      if (k === 'v' && rest) { diff(q.zeilen, true); rest = 0; continue; }
      if (t.length > 2) return { ja: false, hinweis: t };
    }
  };
}

// ---------- Anmelden ----------
async function anmelden(url) {
  zeile(`\n${pille('Ayvo Code')} Anmelden\n`);
  zeile('Du brauchst einen Hub-Zugang. Den legt das Management in der Verwaltung an:');
  zeile(matt('KI-Hub, Zugänge für Anwendungen, Bereich „KI“, am besten einer je Person mit Monatslimit.\n'));
  for (;;) {
    const key = (await frage('Zugang einfügen und Enter drücken (wird nicht angezeigt): ', { geheim: true }))?.trim();
    if (key == null) return null;
    if (!/^ayhub_[a-f0-9]{48}$/.test(key)) { zeile(rot('Das ist kein Hub-Zugang. Er beginnt mit ayhub_.')); continue; }
    try { await hub({ url, key }, '/v1/models'); } catch (e) { zeile(rot(e.message)); continue; }
    speichern({ ...gespeichert(), key });
    zeile(gruen('Angemeldet.')); zeile(matt(`Gespeichert in ${DATEI}`));
    return key;
  }
}

const HILFE = `
${fett('So geht es')}
  Schreib, was du brauchst, zum Beispiel: „Warum schlägt der Test in login.js fehl?“
  Vor jeder Änderung und jedem Befehl fragt Ayvo Code nach.

${fett('Befehle')}
  /neu             neues Gespräch, der bisherige Verlauf ist weg
  /zurueck         letzte Änderung an einer Datei zurücknehmen
  /modell [name]   Modell wechseln: code, impuls, fokus, atlas
  /status          Projekt, Modell und Verbrauch
  /abmelden        Zugang von diesem Computer löschen
  /ende            beenden, auch mit Strg+C
`;
const AUFRUF = `Ayvo Code ${VERSION}

  ayvo-code                 im Projektordner starten
  ayvo-code "Frage"         gleich mit einer Aufgabe starten
  ayvo-code -p "Frage"      nur antworten und beenden, ändert nichts
  ayvo-code anmelden        Zugang eingeben oder wechseln
  ayvo-code abmelden        Zugang löschen

Regeln fürs Projekt stehen in AYVO.md, sonst liest Ayvo Code AGENTS.md oder CLAUDE.md.
Zugang und Adresse gehen auch über AYVO_HUB_KEY und AYVO_API_URL.`;

async function main() {
  const argv = process.argv.slice(2), nurAntwort = ['-p', '--print'].includes(argv[0]);
  if (nurAntwort) argv.shift();
  if (['-h', '--help', 'hilfe'].includes(argv[0])) return zeile(AUFRUF);
  if (['-v', '--version'].includes(argv[0])) return zeile(VERSION);
  if (argv[0]?.startsWith('-')) { zeile(AUFRUF); process.exitCode = 1; return; }
  if (argv[0] === 'abmelden' && argv.length === 1) { rmSync(DATEI, { force: true }); return zeile('Der Zugang ist von diesem Computer gelöscht.'); }
  const alt = gespeichert(), cfg = { url: adresse(process.env.AYVO_API_URL || URL_STANDARD), key: process.env.AYVO_HUB_KEY || alt.key, modell: Object.values(MODELLE).includes(alt.modell) ? alt.modell : MODELLE.code };
  const erste = argv.join(' ').trim();
  if (nurAntwort) { if (!erste) throw new Error('Nach -p fehlt die Frage.'); if (!cfg.key) throw new Error('Nicht angemeldet. Starte zuerst: ayvo-code anmelden'); } else eingabe();
  if (erste === 'anmelden') { await anmelden(cfg.url); rl.close(); return; }
  if (!cfg.key) { cfg.key = await anmelden(cfg.url); if (!cfg.key) { rl.close(); return; } }

  const wurzel = realpathSync(process.cwd());
  if (wurzel === realpathSync(homedir()) || wurzel === realpathSync('/')) throw new Error('Starte Ayvo Code in einem Projektordner, nicht in deinem Benutzerordner. Sonst könnte es alles darin lesen.');
  const regelDatei = ['AYVO.md', 'AGENTS.md', 'CLAUDE.md'].find((f) => existsSync(join(wurzel, f)));
  const regeln = regelDatei ? readFileSync(join(wurzel, regelDatei), 'utf8').slice(0, 6000) : '';
  const g = new Gespraech({ cfg, wurzel, projekt: basename(wurzel), regeln, system: { win32: 'Windows', darwin: 'macOS' }[process.platform] ?? 'Linux', fragen: freigabe({ darfAendern: false, stumpf: nurAntwort }), ui });
  if (nurAntwort) { const c = new AbortController(); process.once('SIGINT', () => c.abort(new Error('Abgebrochen.'))); return g.sende(erste, c.signal); }

  zeile(`\n${pille('Ayvo Code')} ${fett(basename(wurzel))}`);
  zeile(matt(`${wurzel}${regelDatei ? `, Regeln aus ${regelDatei}` : ''}`));
  zeile(matt('Schreib, was du brauchst. /hilfe zeigt die Befehle.\n'));
  let naechste = erste;
  while (!zu || puffer.length || naechste) {
    const roh = naechste || await frage(`${blau('›')} `); naechste = '';
    if (roh === null) break;
    const t = roh.trim(); if (!t) continue;
    if (t.startsWith('/') && !t.includes('\n')) {
      const [b, w] = t.slice(1).toLowerCase().split(/\s+/);
      if (['ende', 'exit', 'quit'].includes(b)) break;
      if (b === 'hilfe' || b === 'help') zeile(HILFE);
      else if (b === 'neu' || b === 'clear') { g.neu(); zeile(matt('Neues Gespräch.')); }
      else if (b === 'zurueck' || b === 'zurück') zeile(rueckgaengig(g.zurueck));
      else if (b === 'abmelden') { rmSync(DATEI, { force: true }); zeile('Der Zugang ist von diesem Computer gelöscht.'); break; }
      else if (b === 'status') zeile(`Projekt  ${wurzel}\nModell   ${cfg.modell}\nTokens   ${g.tokens.toLocaleString('de-DE')} in dieser Sitzung\nHub      ${cfg.url}`);
      else if (b === 'modell') {
        if (MODELLE[w]) { cfg.modell = MODELLE[w]; if (alt.key) speichern({ ...gespeichert(), modell: cfg.modell }); zeile(`Ab jetzt antwortet ${cfg.modell}.`); }
        else zeile(`Gerade antwortet ${cfg.modell}. Wechseln mit /modell und einem Namen: ${Object.keys(MODELLE).join(', ')}.`);
      } else zeile('Diesen Befehl gibt es nicht. /hilfe zeigt alle.');
      continue;
    }
    abbruch = new AbortController();
    try { await g.sende(t, abbruch.signal); } catch (e) {
      denkt(null);
      zeile(rot(sauber(e.message)));
      if (e.status === 401) zeile(matt('Neuen Zugang eingeben mit: ayvo-code anmelden'));
      if (e.code === 'model_not_found') zeile(matt('Der Server kennt Ayvo Code noch nicht, er braucht das neueste Update.'));
      if (e.status === 413) zeile(matt('Mit /neu beginnst du ein frisches Gespräch, das ist kürzer.'));
    } finally { abbruch = null; }
  }
  rl.close();
}
main().catch((e) => { denkt(null); zeile(rot(sauber(e.message))); process.exitCode = 1; rl?.close(); });
