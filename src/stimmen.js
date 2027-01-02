// Eigene Stimmen: Teammitglieder lesen auf /stimme einen Text vor, danach kann der Speech-Hub (speech.js) mit ihrer Stimme sprechen.
// Rechnen tut der Container "stimme" (Ordner stimme/, Pocket TTS auf dem eigenen Server, keine Kosten pro Zeichen).
// Nur mit ausdrücklicher Zustimmung der Person. Die Aufnahme selbst wird nie gespeichert. Zurückziehen geht jederzeit,
// und wer das Team verlässt, dessen Stimme löscht der Bot (über dropTeamData).
import { randomBytes } from 'node:crypto';
import { isTeam } from './teamdata.js';
import { save, state } from './ui.js';

state.stimmen ??= {}; // userId -> { id, name, at, sekunden, englisch, abstand, zustimmung }
state.stimmenWeg ??= []; // Stimmen, die im Sprachdienst noch zu löschen sind (er war gerade nicht erreichbar)

export const PRE = 'ayvo-', MAX_EIGEN = 1000, MAX_AUFNAHME = 12_000_000;
const FERTIG = { juergen: ['Jürgen', 'männlich'], anna: ['Anna', 'weiblich'], vera: ['Vera', 'weiblich'], marius: ['Marius', 'männlich'] };
/** Fassung der Zustimmung. Bei jeder inhaltlichen Änderung am Text hochzählen, sie wird bei der Stimme gespeichert. */
export const ZUSTIMMUNG = { fassung: 1, text: [
  'Ich spreche selbst und bin mindestens 18 Jahre alt, oder meine Eltern sind einverstanden.',
  'Ayvo darf mit einem Computermodell meiner Stimme beliebige Texte sprechen lassen, zum Beispiel Ansagen in der App, im Discord und in Videos. Ausgewählt wird sie vom Management.',
  'Ich kann das hier jederzeit zurücknehmen. Dann wird das Modell gelöscht. Schon veröffentlichte Aufnahmen bleiben davon unberührt. Verlasse ich das Team, wird es ebenfalls gelöscht.',
] };
/** Lang genug für 30 Sekunden reine Sprache, mehr nutzt das Modell nicht. Mit Frage, Ausruf und ruhigen Sätzen, damit es die ganze Stimme hört. */
export const VORLESEN = 'Hallo, schön, dass du da bist! Ich bin Teil vom Ayvo Team, und heute zeige ich dir, wie ein Zuhause mitdenken kann.\n\nStell dir vor, es ist kurz nach sechs. Draußen ist es noch dunkel, im Flur geht langsam das Licht an, und die Heizung läuft schon seit zwanzig Minuten. In der Küche riecht es nach frischem Kaffee. Klingt gut, oder?\n\nHast du eigentlich das Fenster im Bad geschlossen? Keine Sorge: Falls nicht, sage ich dir rechtzeitig Bescheid. Achtung, gleich fängt es an zu regnen!\n\nAm Nachmittag kommen die Kinder nach Hause, jemand hört Musik, und die Waschmaschine ist endlich fertig. Ich erinnere dich daran, ganz ruhig und ohne Stress.\n\nUnd wenn abends alle schlafen, prüfe ich noch einmal die Türen, mache überall das Licht aus und passe auf, bis der nächste Tag beginnt. Gute Nacht, und bis morgen früh.';

const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
async function dienst(method, path, body, ms) {
  let r;
  try {
    r = await fetch(`${process.env.STIMME_URL || 'http://stimme:3200'}${path}`, { method, body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body, signal: AbortSignal.timeout(ms) });
    if (r.ok) return r.headers.get('content-type')?.startsWith('application/json') ? await r.json() : Buffer.from(await r.arrayBuffer());
  } catch (e) { throw e.name === 'TimeoutError' ? fail(504, 'Das hat zu lange gedauert. Bitte versuch es gleich noch einmal.', 'voice_timeout') : fail(503, 'Der Sprachdienst auf dem Server läuft gerade nicht.', 'voice_service_down'); }
  const { error: msg, detail } = (await r.json().catch(() => null)) ?? {};
  throw Object.assign(fail(r.status >= 500 && r.status !== 503 ? 502 : r.status, msg || 'Der Sprachdienst meldet einen Fehler.', r.status === 429 ? 'rate_limit' : r.status === 503 ? 'voice_unavailable' : 'voice_error'), { detail });
}

export const istEigen = (id) => String(id ?? '').startsWith(PRE);
/** Alle Stimmen ohne ElevenLabs, für die Auswahl in der Verwaltung. */
export const eigeneStimmen = () => [
  ...Object.values(state.stimmen).map((v) => ({ id: PRE + v.id, name: v.name, info: 'aus dem Team', team: true, preview: true })).sort((a, b) => a.name.localeCompare(b.name, 'de')),
  ...Object.entries(FERTIG).map(([id, [name, info]]) => ({ id: PRE + id, name, info: `Ayvo, ${info}`, preview: true })),
];
export const dienstStatus = () => dienst('GET', '/status', null, 3000).then((s) => ({ laeuft: true, bereit: !!s.bereit, klonen: !!s.klonen, grund: s.klonen ? '' : String(s.grund ?? '') }), () => ({ laeuft: false, bereit: false, klonen: false, grund: '' }));

/** Text mit einer eigenen Stimme sprechen. id mit Vorsilbe, wie in eigeneStimmen(). */
export async function eigenSprechen(id, { text, speed = 1, format = 'mp3' }) {
  if (text.length > MAX_EIGEN) throw fail(400, `Mit einer eigenen Stimme gehen höchstens ${MAX_EIGEN.toLocaleString('de-DE')} Zeichen auf einmal.`, 'invalid_request');
  if (!eigeneStimmen().some((v) => v.id === id)) throw fail(503, 'Diese Stimme gibt es nicht mehr. Bitte in der Verwaltung neu wählen.', 'voice_gone');
  return dienst('POST', '/sprechen', { text, voice: id.slice(PRE.length), speed, format }, 95_000);
}
export const hoerprobe = (id) => eigenSprechen(id, { text: 'Hallo, so klinge ich. Willkommen bei Ayvo.' });

// ---------- Löschen: erst aus dem Speicher des Bots, dann im Sprachdienst. Klappt das nicht sofort, versucht es der Bot weiter ----------
let raeumt = null;
export function aufraeumen() {
  return (raeumt ??= (async () => {
    for (const id of [...state.stimmenWeg]) {
      try { await dienst('DELETE', `/stimmen/${id}`, null, 100_000); } catch { break; }
      state.stimmenWeg = state.stimmenWeg.filter((x) => x !== id); save();
    }
  })().finally(() => { raeumt = null; }));
}
const weg = (id) => { state.stimmenWeg.push(id); save(); aufraeumen(); };
const plaetze = (id) => ['main', 'second'].filter((s) => state.speech?.[s]?.id === PRE + id);
export function stimmeLoeschen(userId) {
  const l = laufend.get(userId); if (l) l.abgebrochen = true; // eine Aufnahme, die noch verarbeitet wird, zählt dann auch nicht mehr
  const v = state.stimmen[userId];
  if (!v) return false;
  delete state.stimmen[userId];
  for (const s of plaetze(v.id)) delete state.speech[s];
  weg(v.id);
  return true;
}
/** Löschen durch das Management, id wie in der Auswahl. */
export function stimmeEntfernen(id) {
  const user = Object.keys(state.stimmen).find((u) => PRE + state.stimmen[u].id === id);
  return !!user && stimmeLoeschen(user);
}

// ---------- Seite /stimme ----------
const laufend = new Map(); // Person -> { seit, fertig, fehler, abgebrochen }, nur im Speicher
/** Nimmt eine Stimme auf. Läuft im Hintergrund weiter, denn das dauert auf dem Server manchmal länger, als eine Anfrage offen bleiben darf. */
async function uebernehmen(member, body, l) {
  const id = randomBytes(8).toString('hex'), dauer = () => `${Math.round((Date.now() - l.seit) / 1000)} s`;
  try {
    const { sekunden, englisch, abstand, detail } = await dienst('POST', `/stimmen/${id}`, body, 290_000);
    if (l.abgebrochen || !isTeam(member)) throw fail(400, 'Die Aufnahme wurde abgebrochen.');
    const alt = state.stimmen[member.id];
    state.stimmen[member.id] = { id, name: member.displayName.slice(0, 60), at: l.seit, sekunden, englisch: !!englisch, abstand, zustimmung: ZUSTIMMUNG.fassung };
    if (alt) { for (const s of plaetze(alt.id)) state.speech[s] = { id: PRE + id, name: state.stimmen[member.id].name }; weg(alt.id); } // neue Aufnahme ersetzt die alte, auch wo sie gerade spricht
    save(); laufend.delete(member.id);
    console.log(`[stimme] Aufnahme übernommen, ${sekunden} s Ton${englisch ? ', auch Englisch,' : ''} in ${dauer()}${detail ? ` | ${detail}` : ''}`);
  } catch (e) { // auch bei Zeitüberschreitung bleibt nichts liegen
    weg(id); l.fehler = { status: e.status ?? 500, error: e.status ? e.message : 'Interner Fehler' };
    console.error(`[stimme] Aufnahme nicht übernommen nach ${dauer()}, ${Math.round(body.length / 1024)} KB, Status ${e.status ?? '-'}: ${e.message}${e.detail ? ` | ${e.detail}` : ''}`);
  } finally { l.fertig = true; }
}
async function ansicht(member) {
  const v = state.stimmen[member.id], s = await dienstStatus();
  return { name: member.displayName, tag: member.user.username, avatar: member.displayAvatarURL({ size: 64 }), team: isTeam(member), ...s, vorlesen: VORLESEN, zustimmung: ZUSTIMMUNG.text, fassung: ZUSTIMMUNG.fassung, arbeitet: laufend.get(member.id)?.fertig === false,
    stimme: v ? { at: v.at, sekunden: v.sekunden, englisch: !!v.englisch, laut: v.abstand < 25, spricht: plaetze(v.id).map((p) => (p === 'main' ? 'Hauptstimme' : 'Zweitstimme')) } : null };
}
/** Gibt [Status, Antwort] zurück, bei Ton ist die Antwort ein Buffer (MP3). body: Aufnahme als Buffer oder JSON. */
export async function stimmeApi(member, method, path, body, zugestimmt, warten = 20_000) {
  try {
    if (method === 'GET' && path === '') {
      const v = await ansicht(member), { fehler } = laufend.get(member.id) ?? {};
      if (!fehler) return [200, v];
      laufend.delete(member.id); return [200, { ...v, arbeitet: false, fehler: fehler.error }]; // einmal anzeigen
    }
    if (method === 'DELETE' && path === '') { stimmeLoeschen(member.id); return [200, await ansicht(member)]; }
    if (!isTeam(member)) return [403, { error: 'Diese Seite ist nur für Mitglieder des Ayvo Teams.' }];
    if (method === 'POST' && path === '') {
      if (Number(zugestimmt) !== ZUSTIMMUNG.fassung) return [400, { error: 'Bitte stimme zuerst zu.' }];
      if (!Buffer.isBuffer(body) || body.length < 5000) return [400, { error: 'Die Aufnahme ist leer. Bitte nimm sie noch einmal auf.' }];
      if (laufend.get(member.id)?.fertig === false) return [409, { error: 'Deine letzte Aufnahme wird noch verarbeitet.' }];
      const l = { seit: Date.now(), fertig: false }; laufend.set(member.id, l);
      let uhr; await Promise.race([uebernehmen(member, body, l), new Promise((r) => { uhr = setTimeout(r, warten); })]); clearTimeout(uhr);
      if (l.fehler) { laufend.delete(member.id); return [l.fehler.status, { error: l.fehler.error }]; }
      return [l.fertig ? 200 : 202, await ansicht(member)]; // 202: Die Seite fragt nach, bis es fertig ist
    }
    if (method === 'POST' && path === '/probe') {
      const v = state.stimmen[member.id], text = String(body?.text ?? '').trim();
      if (!v) return [404, { error: 'Du hast noch keine Stimme aufgenommen.' }];
      if (!text || text.length > 200) return [400, { error: 'Der Text darf 1 bis 200 Zeichen lang sein.' }];
      return [200, await eigenSprechen(PRE + v.id, { text })];
    }
    return [404, { error: 'Nicht gefunden.' }];
  } catch (e) { if (!e.status) throw e; return [e.status, { error: e.message }]; }
}
