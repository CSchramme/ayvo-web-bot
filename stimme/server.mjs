// Ayvo Stimme: kleiner Dienst vor Pocket TTS, spricht Deutsch und Englisch. Nur der Bot erreicht ihn (eigenes Docker-Netz "stimme"), deshalb ohne Anmeldung.
//   GET    /status          { bereit, klonen, grund, wartend }   grund: warum gerade keine neue Stimme geht
//   POST   /sprechen        { text, voice, speed, format }  ->  Ton (mp3, opus oder pcm)
//   POST   /stimmen/<id>    Aufnahme als Rohdaten           ->  { sekunden, englisch, abstand }   Die Aufnahme wird danach gelöscht, es bleibt nur die Stimme.
//   DELETE /stimmen/<id>
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { join } from 'node:path';
import { alsWav, aufbereiten, kuerzen, sprache } from './ton.mjs';
import { sauber, zugangWaechter } from './zugang.mjs';

const TOKEN = sauber(process.env.HF_TOKEN), TOKEN_ROH = process.env.HF_TOKEN;
if (TOKEN) process.env.HF_TOKEN = TOKEN; else delete process.env.HF_TOKEN; // Pocket TTS liest ihn von hier

const DATA = process.env.DATA ?? './data', DIR = join(DATA, 'stimmen'), PORT = Number(process.env.PORT ?? 3200), TTS = Number(process.env.TTS_PORT ?? 3201);
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg', SR = 24_000;
const avx2 = () => { try { return process.arch !== 'x64' || /\bavx2\b/.test(readFileSync('/proc/cpuinfo', 'utf8')); } catch { return true; } };
const BIN = process.env.POCKET ?? `/opt/pocket/${avx2() ? 'neu' : 'alt'}/pocket-tts`;
export const FERTIG = ['juergen', 'anna', 'vera', 'marius']; // Stimmen, die das Modell mitbringt
const ID = /^[a-z0-9]{8,32}$/;
const MAX_TEXT = 1000, MAX_AUFNAHME = 12_000_000, MAX_WARTEND = 6, MIN_SEKUNDEN = 12, MAX_SEKUNDEN = 30; // mehr als 30 Sekunden nutzt Pocket TTS nicht
const FORMATE = { mp3: [['-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-f', 'mp3'], 'audio/mpeg'], opus: [['-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-f', 'ogg'], 'audio/ogg'], pcm: [['-c:a', 'pcm_s16le', '-ar', '24000', '-f', 's16le'], 'audio/pcm'] };
mkdirSync(DIR, { recursive: true });
for (const n of readdirSync(DATA)) if (n.startsWith('tmp-')) rmSync(join(DATA, n), { recursive: true, force: true }); // Aufnahmen, die ein Absturz liegen ließ
const fail = (status, message, detail) => Object.assign(new Error(message), { status, detail });
const datei = (id, l = 'de') => join(DIR, `${id}${l === 'de' ? '' : `.${l}`}.safetensors`);

// ---------- Sprachmodelle: eins je Sprache. Deutsch läuft dauerhaft, damit es nicht bei jedem Satz neu lädt. Englisch startet bei Bedarf und geht nach zehn ruhigen Minuten wieder aus ----------
const RUHE = 600_000;
/** Wird der Speicher knapp, beendet Linux zuerst diese Programme und nicht den Bot oder eine Datenbank. 1000 zuerst. */
const opfern = (p, rang) => { if (p.pid) try { writeFileSync(`/proc/${p.pid}/oom_score_adj`, String(rang)); } catch { /* nur unter Linux */ } };
const modelle = { de: { name: 'german', port: TTS, immer: true }, en: { name: 'english', port: TTS + 10 } };
let ende = false, pausiert = false;
function start(l) {
  const m = modelle[l]; clearTimeout(m.neustart); if (m.kind || ende || pausiert) return;
  m.seit = Date.now();
  const k = m.kind = spawn(BIN, ['serve', '--host', '127.0.0.1', '--port', String(m.port), '--language', m.name, '--quantize'], { stdio: ['ignore', 'inherit', 'inherit'] });
  opfern(k, 500);
  k.on('error', (e) => console.error(`[stimme] Sprachmodell ${l} startet nicht:`, e.message));
  k.on('close', (code) => { m.kind = null; if (!ende && !pausiert && !m.aus) { console.warn(`[stimme] Sprachmodell ${l} beendet (${code}), neuer Versuch in 10 Sekunden`); if (m.immer) m.neustart = setTimeout(start, 10_000, l); } m.aus = false; });
}
async function stopp(l) {
  const m = modelle[l], k = m.kind; clearTimeout(m.neustart); clearTimeout(m.ruhe); if (!k) return;
  m.aus = true; const zu = new Promise((r) => { k.once('close', r); }), hart = setTimeout(() => k.kill('SIGKILL'), 5000);
  k.kill(); await zu; clearTimeout(hart);
}
/** Beendet die Sprachmodelle, solange fn läuft. Eine Stimme zu lernen lädt das Modell noch einmal und in voller Größe, für beides reicht der Speicher eines kleinen Servers nicht. */
async function mitPause(fn) {
  pausiert = true;
  try { await Promise.all([stopp('de'), stopp('en')]); return await fn(); } finally { pausiert = false; start('de'); }
}
const bereit = (l = 'de') => fetch(`http://127.0.0.1:${modelle[l].port}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
const warteBereit = async (l, ms) => { for (const bis = Date.now() + ms; Date.now() < bis;) { if (await bereit(l)) return true; await new Promise((r) => { setTimeout(r, 300); }); } return false; };
/** Freier und ganzer Arbeitsspeicher des Servers, fürs Protokoll */
const speicher = () => { try { const t = readFileSync('/proc/meminfo', 'utf8'), mb = (k) => Math.round(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(t)[1] / 1024); return `${mb('MemAvailable')} von ${mb('MemTotal')} MB Speicher frei, Auslagerung ${mb('SwapFree')} MB`; } catch { return 'Speicher unbekannt'; } };

/** Programm ausführen, Eingabe hineingeben, Ausgabe zurück. opfer: siehe opfern() */
const SPARSAM = { MALLOC_ARENA_MAX: '1', MALLOC_MMAP_THRESHOLD_: '262144', MALLOC_TRIM_THRESHOLD_: '262144' }; // gibt freien Speicher sofort zurück
const lauf = (cmd, args, input, ms, opfer = false) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], ...(opfer && { env: { ...process.env, ...SPARSAM } }) }), out = []; let err = '', zuLange = false;
  if (opfer) opfern(p, 1000);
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
  let l = sprache(text);
  if (FERTIG.includes(voice)) form.set('voice_url', voice);
  else if (ID.test(voice ?? '') && existsSync(datei(voice))) {
    if (!existsSync(datei(voice, l))) l = 'de'; // Stimme aus der Zeit vor Englisch
    form.set('voice_wav', new Blob([await readFile(datei(voice, l))]), 'stimme.safetensors');
  } else throw fail(404, 'Diese Stimme gibt es nicht.');
  const m = modelle[l];
  if (l === 'de' && !pausiert && Date.now() - m.seit > 60_000 && !(await bereit())) throw fail(503, 'Die Sprachausgabe startet gerade, bitte in ein paar Minuten noch einmal.');
  return anstellen(async () => {
    clearTimeout(m.ruhe); start(l);
    if (!(await warteBereit(l, 45_000))) throw fail(503, 'Die Sprachausgabe startet gerade, bitte in ein paar Minuten noch einmal.'); // z.B. gerade erst wieder gestartet
    if (!m.immer) m.ruhe = setTimeout(() => anstellen(() => stopp(l)).catch(() => {}), RUHE);
    const r = await fetch(`http://127.0.0.1:${m.port}/tts`, { method: 'POST', body: form, signal: AbortSignal.timeout(90_000) }).catch(() => null);
    if (!r?.ok) throw fail(502, 'Das Sprachmodell hat nicht geantwortet.');
    const wav = Buffer.from(await r.arrayBuffer().catch(() => { throw fail(504, 'Das Sprechen hat zu lange gedauert. Bitte den Text kürzen.'); }));
    if (wav.length < 5000) throw fail(502, 'Das Sprachmodell hat keinen Ton geliefert.');
    const filter = `${speed !== 1 ? `atempo=${speed},` : ''}loudnorm=I=-16:TP=-1.5`; // alle Stimmen gleich laut
    return { ton: await lauf(FFMPEG, ['-v', 'error', '-f', 'wav', '-i', 'pipe:0', '-af', filter, '-ac', '1', ...FORMATE[format][0], 'pipe:1'], wav, 30_000), typ: FORMATE[format][1] };
  });
}

const ohneToken = (s) => (TOKEN ? String(s).replaceAll(TOKEN, '***') : String(s));
const lerne = (l, wav, ziel, ms) => lauf(BIN, ['export-voice', '--language', modelle[l].name, wav, ziel], null, ms, true);
/** Lädt die Modelle zum Lernen von Stimmen einmal vor, mit einem Testton statt einer Aufnahme */
async function vorladen() {
  const tmp = await mkdtemp(join(DATA, 'tmp-'));
  try {
    const wav = join(tmp, 'ton.wav');
    await writeFile(wav, alsWav(Float32Array.from({ length: SR * 6 }, (_, i) => Math.sin(i / 20) * 0.2), SR));
    for (const l of Object.keys(modelle)) {
      const los = () => lerne(l, wav, join(tmp, 'ton.safetensors'), 1_800_000);
      await los().catch((e) => { if (e.signal) return anstellen(() => mitPause(los)); throw e; }).catch((e) => {
        const text = ohneToken(e.message).slice(-600); if (l === 'de') throw new Error(text);
        console.error('[stimme] Englisches Modell nicht geladen:', text); // Deutsch geht trotzdem
      });
    }
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
const zugang = zugangWaechter({ token: TOKEN_ROH, laden: vorladen });
const aktiv = new Set(), geloescht = new Set();
async function aufnehmen(id, body) {
  if (!zugang.stand.ok) { zugang.pruefe(); throw fail(503, zugang.stand.grund); }
  const p = anstellen(async () => {
    const tmp = await mkdtemp(join(DATA, 'tmp-'));
    try {
      const quelle = join(tmp, 'aufnahme'), neu = { de: join(tmp, 'de.safetensors'), en: join(tmp, 'en.safetensors') };
      await writeFile(quelle, body);
      // Nur echte Tonformate öffnen, höchstens zwei Minuten
      const pcm = await lauf(FFMPEG, ['-v', 'error', '-protocol_whitelist', 'file', '-format_whitelist', 'matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,ogg,wav,mp3', '-i', quelle, '-map', '0:a:0', '-ac', '1', '-af', 'highpass=f=70', '-ar', String(SR), '-t', '120', '-f', 'f32le', 'pipe:1'], null, 60_000)
        .catch((e) => { throw e.lauf ? fail(400, 'Die Aufnahme lässt sich nicht lesen. Bitte nimm sie noch einmal auf.') : e; });
      const { ton, sekunden: ganz, abstand } = aufbereiten(new Float32Array(new Uint8Array(pcm).buffer, 0, Math.floor(pcm.length / 4)), SR);
      if (ganz < MIN_SEKUNDEN) throw fail(400, 'Auf der Aufnahme ist zu wenig zu hören. Bitte sprich näher am Mikrofon und lies den ganzen Text.');
      // Je länger der Ton, desto besser die Stimme, aber auch desto mehr Speicher. Beendet das System das Programm, reicht auch ein kürzerer Ausschnitt.
      const info = [`Hintergrund ${Math.round(abstand)} dB leiser`], laengen = [Math.min(ganz, MAX_SEKUNDEN), ...[24, 18, 12].filter((x) => x < ganz - 1)], anfang = Date.now();
      let sekunden = 0, englisch = false;
      await mitPause(async () => {
        for (const l of Object.keys(modelle)) for (const [i, x] of laengen.entries()) {
          if (l !== 'de' && (x > sekunden + 1 || Date.now() - anfang > 150_000)) continue;
          const stueck = kuerzen(ton, SR, x), dauer = stueck.length / SR, wav = join(tmp, 'vorlage.wav');
          await writeFile(wav, alsWav(stueck, SR));
          info.push(`${l} ${dauer.toFixed(1)} s: ${speicher()}`);
          try { await lerne(l, wav, neu[l], 100_000); if (l === 'de') sekunden = dauer; else englisch = true; break; } catch (e) {
            const text = `${ohneToken(e.message).slice(-200)} | ${info.join('; ')}`; console.error('[stimme] Übernahme fehlgeschlagen:', text);
            if (e.signal && i < laengen.length - 1) continue;
            if (l !== 'de') { info.push('Englisch fehlgeschlagen'); break; } // Deutsch ist schon da
            throw e.signal === 'SIGKILL' ? fail(503, 'Der Arbeitsspeicher des Servers reicht gerade nicht, um deine Stimme zu übernehmen.', text) : fail(502, 'Die Stimme ließ sich nicht übernehmen. Bitte nimm sie noch einmal auf.', text); // detail: nur fürs Protokoll des Bots
          }
        }
      });
      if (geloescht.delete(id)) throw fail(400, 'Die Aufnahme wurde abgebrochen.'); // kam das Löschen schon vorher, bleibt nichts liegen
      await rename(neu.de, datei(id)); if (englisch) await rename(neu.en, datei(id, 'en'));
      return { sekunden: Math.round(sekunden), englisch, abstand: Math.round(abstand), detail: info.join('; ') };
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
    if (id && req.method === 'DELETE') { if (aktiv.has(id)) geloescht.add(id); await Promise.all(['de', 'en'].map((l) => rm(datei(id, l), { force: true }))); return json(res, 200, { ok: true }); }
    json(res, 404, { error: 'Nicht gefunden.' });
  } catch (e) {
    if (!e.status) console.error('[stimme]', e);
    if (!res.headersSent) json(res, e.status ?? 500, { error: e.status ? e.message : 'Interner Fehler', detail: e.status ? e.detail : ohneToken(e.message).slice(-300) });
  }
});
server.requestTimeout = 60_000;
server.listen(PORT, () => console.log(`Ayvo Stimme läuft auf Port ${PORT}`));
start('de');
zugang.pruefe(); setInterval(() => { if (!zugang.stand.ok) zugang.pruefe(); }, 600_000).unref(); // z.B. Bedingungen gerade erst angenommen
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { ende = true; for (const m of Object.values(modelle)) m.kind?.kill(); server.close(); setTimeout(() => process.exit(0), 1000).unref(); });
