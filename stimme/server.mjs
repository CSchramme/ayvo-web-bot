// Ayvo Stimme: kleiner Dienst vor Pocket TTS. Nur der Bot erreicht ihn (eigenes Docker-Netz "stimme"), deshalb ohne Anmeldung.
//   GET    /status          { bereit, klonen, grund, wartend }   grund: warum gerade keine neue Stimme geht
//   POST   /sprechen        { text, voice, speed, format }  ->  Ton (mp3, opus oder pcm)
//   POST   /stimmen/<id>    Aufnahme als Rohdaten           ->  { sekunden }   Die Aufnahme wird danach gelöscht, es bleibt nur die Stimme.
//   DELETE /stimmen/<id>
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { join } from 'node:path';
import { sauber, zugangWaechter } from './zugang.mjs';

const TOKEN = sauber(process.env.HF_TOKEN), TOKEN_ROH = process.env.HF_TOKEN;
if (TOKEN) process.env.HF_TOKEN = TOKEN; else delete process.env.HF_TOKEN; // Pocket TTS liest ihn von hier

const DATA = process.env.DATA ?? './data', DIR = join(DATA, 'stimmen'), PORT = Number(process.env.PORT ?? 3200), TTS = Number(process.env.TTS_PORT ?? 3201);
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg', LANG = 'german';
const avx2 = () => { try { return process.arch !== 'x64' || /\bavx2\b/.test(readFileSync('/proc/cpuinfo', 'utf8')); } catch { return true; } };
const BIN = process.env.POCKET ?? `/opt/pocket/${avx2() ? 'neu' : 'alt'}/pocket-tts`;
export const FERTIG = ['juergen', 'anna', 'vera', 'marius']; // Stimmen, die das Modell mitbringt
const ID = /^[a-z0-9]{8,32}$/;
const MAX_TEXT = 1000, MAX_AUFNAHME = 12_000_000, MAX_WARTEND = 6, MIN_SEKUNDEN = 8;
const FORMATE = { mp3: [['-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-f', 'mp3'], 'audio/mpeg'], opus: [['-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-f', 'ogg'], 'audio/ogg'], pcm: [['-c:a', 'pcm_s16le', '-ar', '24000', '-f', 's16le'], 'audio/pcm'] };
mkdirSync(DIR, { recursive: true });
for (const n of readdirSync(DATA)) if (n.startsWith('tmp-')) rmSync(join(DATA, n), { recursive: true, force: true }); // Aufnahmen, die ein Absturz liegen ließ
const fail = (status, message, detail) => Object.assign(new Error(message), { status, detail });
const datei = (id) => join(DIR, `${id}.safetensors`);

// ---------- Sprachmodell: läuft dauerhaft, damit es nicht bei jedem Satz neu lädt ----------
let kind = null, ende = false, pausiert = false, uhrStart = null, seit = 0;
function start() {
  clearTimeout(uhrStart); if (kind || ende || pausiert) return;
  seit = Date.now();
  kind = spawn(BIN, ['serve', '--host', '127.0.0.1', '--port', String(TTS), '--language', LANG, '--quantize'], { stdio: ['ignore', 'inherit', 'inherit'] });
  kind.on('error', (e) => console.error('[stimme] Sprachmodell startet nicht:', e.message));
  kind.on('close', (code) => { kind = null; if (!ende && !pausiert) { console.warn(`[stimme] Sprachmodell beendet (${code}), neuer Versuch in 10 Sekunden`); uhrStart = setTimeout(start, 10_000); } });
}
/** Beendet das Sprachmodell, solange fn läuft. Eine Stimme zu lernen lädt das Modell ein zweites Mal und in voller Größe, für beides reicht der Speicher eines kleinen Servers nicht. */
async function mitPause(fn) {
  pausiert = true; clearTimeout(uhrStart);
  const k = kind;
  if (k) { const zu = new Promise((r) => { k.once('close', r); }), hart = setTimeout(() => k.kill('SIGKILL'), 5000); k.kill(); await zu; clearTimeout(hart); }
  try { return await fn(); } finally { pausiert = false; start(); }
}
const bereit = () => fetch(`http://127.0.0.1:${TTS}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
const warteBereit = async (ms) => { for (const bis = Date.now() + ms; Date.now() < bis;) { if (await bereit()) return true; await new Promise((r) => { setTimeout(r, 500); }); } return false; };
/** Freier und ganzer Arbeitsspeicher des Servers, fürs Protokoll */
const speicher = () => { try { const t = readFileSync('/proc/meminfo', 'utf8'), mb = (k) => Math.round(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(t)[1] / 1024); return `${mb('MemAvailable')} von ${mb('MemTotal')} MB Speicher frei, Auslagerung ${mb('SwapFree')} MB`; } catch { return 'Speicher unbekannt'; } };

/** Programm ausführen, Eingabe hineingeben, Ausgabe zurück. opfer: Wird der Speicher knapp, beendet Linux zuerst dieses Programm und nicht den Bot oder eine Datenbank. */
const lauf = (cmd, args, input, ms, opfer = false) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] }), out = []; let err = '', zuLange = false;
  if (opfer && p.pid) try { writeFileSync(`/proc/${p.pid}/oom_score_adj`, '1000'); } catch { /* nur unter Linux */ }
  const uhr = setTimeout(() => { zuLange = true; p.kill('SIGKILL'); }, ms);
  p.stdout.on('data', (b) => out.push(b)); p.stderr.on('data', (b) => { err = (err + b).slice(-2000); });
  p.on('error', (e) => { clearTimeout(uhr); no(e); });
  p.on('close', (code, signal) => { clearTimeout(uhr); if (code === 0) ok(Buffer.concat(out)); else no(Object.assign(new Error(`${err.trim()} | ${zuLange ? `nach ${ms / 1000} s abgebrochen` : signal ? `beendet durch ${signal}` : `Abbruch (${code})`}`), { lauf: true, signal: zuLange ? null : signal })); });
  p.stdin.on('error', () => {}); p.stdin.end(input);
});

// Eins nach dem anderen: Das Modell nutzt die Kerne voll aus, zwei gleichzeitig wären für beide langsamer.
let kette = Promise.resolve(), wartend = 0;
function anstellen(fn) {
  if (wartend >= MAX_WARTEND) throw fail(429, 'Es warten schon zu viele Texte, bitte gleich noch einmal.');
  wartend++;
  const p = kette.then(fn).finally(() => { wartend--; });
  kette = p.catch(() => {});
  return p;
}

async function sprechen({ text, voice, speed = 1, format = 'mp3' }) {
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw fail(400, `Der Text darf 1 bis ${MAX_TEXT} Zeichen lang sein.`);
  if (!Object.hasOwn(FORMATE, format)) throw fail(400, 'Unbekanntes Format.');
  if (typeof speed !== 'number' || !(speed >= 0.7 && speed <= 1.2)) throw fail(400, 'Das Tempo muss zwischen 0.7 und 1.2 liegen.');
  const form = new FormData();
  form.set('text', text.trim());
  if (FERTIG.includes(voice)) form.set('voice_url', voice);
  else if (ID.test(voice ?? '') && existsSync(datei(voice))) form.set('voice_wav', new Blob([await readFile(datei(voice))]), 'stimme.safetensors');
  else throw fail(404, 'Diese Stimme gibt es nicht.');
  if (!pausiert && Date.now() - seit > 60_000 && !(await bereit())) throw fail(503, 'Die Sprachausgabe startet gerade, bitte in ein paar Minuten noch einmal.');
  return anstellen(async () => {
    if (!(await warteBereit(45_000))) throw fail(503, 'Die Sprachausgabe startet gerade, bitte in ein paar Minuten noch einmal.'); // z.B. gerade erst wieder gestartet
    const r = await fetch(`http://127.0.0.1:${TTS}/tts`, { method: 'POST', body: form, signal: AbortSignal.timeout(90_000) }).catch(() => null);
    if (!r?.ok) throw fail(502, 'Das Sprachmodell hat nicht geantwortet.');
    const wav = Buffer.from(await r.arrayBuffer().catch(() => { throw fail(504, 'Das Sprechen hat zu lange gedauert. Bitte den Text kürzen.'); }));
    if (wav.length < 5000) throw fail(502, 'Das Sprachmodell hat keinen Ton geliefert.');
    const filter = `${speed !== 1 ? `atempo=${speed},` : ''}loudnorm=I=-16:TP=-1.5`; // alle Stimmen gleich laut
    return { ton: await lauf(FFMPEG, ['-v', 'error', '-f', 'wav', '-i', 'pipe:0', '-af', filter, '-ac', '1', ...FORMATE[format][0], 'pipe:1'], wav, 30_000), typ: FORMATE[format][1] };
  });
}

const ohneToken = (s) => (TOKEN ? String(s).replaceAll(TOKEN, '***') : String(s));
const lerne = (wav, ziel, ms) => lauf(BIN, ['export-voice', '--language', LANG, wav, ziel], null, ms, true);
/** Lädt das Modell zum Lernen von Stimmen einmal vor, mit einem Testton statt einer Aufnahme */
async function vorladen() {
  const tmp = await mkdtemp(join(DATA, 'tmp-'));
  try {
    const wav = join(tmp, 'ton.wav');
    await lauf(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=180:duration=6', '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', wav], null, 30_000);
    const los = () => lerne(wav, join(tmp, 'ton.safetensors'), 1_800_000);
    await los().catch((e) => { if (e.signal) return anstellen(() => mitPause(los)); throw e; }).catch((e) => { throw new Error(ohneToken(e.message).slice(-600)); });
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
const zugang = zugangWaechter({ token: TOKEN_ROH, laden: vorladen });
const aktiv = new Set(), geloescht = new Set();
async function aufnehmen(id, body) {
  if (!zugang.stand.ok) { zugang.pruefe(); throw fail(503, zugang.stand.grund); }
  const p = anstellen(async () => {
    const tmp = await mkdtemp(join(DATA, 'tmp-'));
    try {
      const roh = join(tmp, 'aufnahme'), wav = join(tmp, 'stimme.wav'), neu = join(tmp, 'neu.safetensors');
      await writeFile(roh, body);
      // Nur echte Tonformate öffnen, Stille am Anfang und lange Pausen entfernen, höchstens 30 Sekunden
      await lauf(FFMPEG, ['-v', 'error', '-protocol_whitelist', 'file', '-format_whitelist', 'matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,ogg,wav,mp3', '-i', roh, '-map', '0:a:0', '-ac', '1',
        '-af', 'highpass=f=70,silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=1:stop_threshold=-45dB,loudnorm=I=-20:TP=-2', '-ar', '24000', '-t', '30', '-c:a', 'pcm_s16le', '-f', 'wav', wav], null, 60_000)
        .catch((e) => { throw e.lauf ? fail(400, 'Die Aufnahme lässt sich nicht lesen. Bitte nimm sie noch einmal auf.') : e; });
      let sekunden = Math.round(((await stat(wav)).size - 44) / 48_000);
      if (sekunden < MIN_SEKUNDEN) throw fail(400, 'Auf der Aufnahme ist zu wenig zu hören. Bitte sprich näher am Mikrofon und lies den ganzen Text.');
      // Je länger der Ton, desto mehr Speicher. Beendet das System das Programm, reicht auch ein kürzerer Ausschnitt.
      const info = [];
      await mitPause(async () => {
        const laengen = [sekunden, ...[18, 10].filter((l) => l < sekunden)];
        for (const [i, l] of laengen.entries()) {
          let ton = wav;
          if (i) { ton = join(tmp, `kurz${l}.wav`); await lauf(FFMPEG, ['-v', 'error', '-i', wav, '-t', String(l), '-c:a', 'pcm_s16le', '-f', 'wav', ton], null, 30_000); }
          info.push(`${l} s: ${speicher()}`);
          try { await lerne(ton, neu, 120_000); sekunden = l; return; } catch (e) {
            const text = `${ohneToken(e.message).slice(-200)} | ${info.join('; ')}`; console.error('[stimme] Übernahme fehlgeschlagen:', text);
            if (e.signal && i < laengen.length - 1) continue;
            throw e.signal === 'SIGKILL' ? fail(503, 'Der Arbeitsspeicher des Servers reicht gerade nicht, um deine Stimme zu übernehmen.', text) : fail(502, 'Die Stimme ließ sich nicht übernehmen. Bitte nimm sie noch einmal auf.', text); // detail: nur fürs Protokoll des Bots
          }
        }
      });
      if (geloescht.delete(id)) throw fail(400, 'Die Aufnahme wurde abgebrochen.'); // kam das Löschen schon vorher, bleibt nichts liegen
      await rename(neu, datei(id));
      return { sekunden, detail: info.join('; ') };
    } finally { aktiv.delete(id); geloescht.delete(id); await rm(tmp, { recursive: true, force: true }); }
  });
  aktiv.add(id);
  return p;
}

async function lesen(req, max) {
  const teile = []; let n = 0;
  for await (const b of req) { n += b.length; if (n > max) throw fail(413, 'Zu groß.'); teile.push(b); }
  return Buffer.concat(teile);
}
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
const server = http.createServer(async (req, res) => {
  try {
    const id = /^\/stimmen\/([a-z0-9]{8,32})$/.exec(req.url)?.[1];
    if (req.method === 'GET' && req.url === '/status') return json(res, 200, { bereit: await bereit(), klonen: zugang.stand.ok, grund: zugang.stand.grund, wartend });
    if (req.method === 'POST' && req.url === '/sprechen') {
      let body; try { body = JSON.parse(await lesen(req, 20_000)); } catch (e) { throw e.status ? e : fail(400, 'JSON erwartet.'); }
      const { ton, typ } = await sprechen(body ?? {});
      res.writeHead(200, { 'Content-Type': typ, 'Content-Length': ton.length }); return res.end(ton);
    }
    if (id && !FERTIG.includes(id) && req.method === 'POST') return json(res, 200, await aufnehmen(id, await lesen(req, MAX_AUFNAHME)));
    if (id && req.method === 'DELETE') { if (aktiv.has(id)) geloescht.add(id); await rm(datei(id), { force: true }); return json(res, 200, { ok: true }); }
    json(res, 404, { error: 'Nicht gefunden.' });
  } catch (e) {
    if (!e.status) console.error('[stimme]', e);
    if (!res.headersSent) json(res, e.status ?? 500, { error: e.status ? e.message : 'Interner Fehler', detail: e.status ? e.detail : ohneToken(e.message).slice(-300) });
  }
});
server.requestTimeout = 60_000;
server.listen(PORT, () => console.log(`Ayvo Stimme läuft auf Port ${PORT}`));
start();
zugang.pruefe(); setInterval(() => { if (!zugang.stand.ok) zugang.pruefe(); }, 600_000).unref(); // z.B. Bedingungen gerade erst angenommen
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { ende = true; kind?.kill(); server.close(); setTimeout(() => process.exit(0), 1000).unref(); });
