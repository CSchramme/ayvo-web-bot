// Eigene Stimmen: Teammitglieder lesen auf /stimme einen Text vor, danach kann der Speech-Hub (speech.js) mit ihrer Stimme sprechen.
// Rechnen tut der Container "stimme" (Ordner stimme/, Pocket TTS auf dem eigenen Server, keine Kosten pro Zeichen).
// Nur mit ausdrücklicher Zustimmung der Person. Die Aufnahme selbst wird nie gespeichert. Zurückziehen geht jederzeit,
// und wer das Team verlässt, dessen Stimme löscht der Bot (über dropTeamData).
import { randomBytes } from 'node:crypto';
import { isTeam } from './teamdata.js';
import { save, state } from './ui.js';

state.stimmen ??= {}; // userId -> { id, name, at, sekunden, zustimmung }
state.stimmenWeg ??= []; // Stimmen, die im Sprachdienst noch zu löschen sind (er war gerade nicht erreichbar)

export const PRE = 'ayvo-', MAX_EIGEN = 1000, MAX_AUFNAHME = 12_000_000;
const FERTIG = { juergen: ['Jürgen', 'männlich'], anna: ['Anna', 'weiblich'], vera: ['Vera', 'weiblich'], marius: ['Marius', 'männlich'] };
/** Fassung der Zustimmung. Bei jeder inhaltlichen Änderung am Text hochzählen, sie wird bei der Stimme gespeichert. */
export const ZUSTIMMUNG = { fassung: 1, text: [
  'Ich spreche selbst und bin mindestens 18 Jahre alt, oder meine Eltern sind einverstanden.',
  'Ayvo darf mit einem Computermodell meiner Stimme beliebige Texte sprechen lassen, zum Beispiel Ansagen in der App, im Discord und in Videos. Ausgewählt wird sie vom Management.',
  'Ich kann das hier jederzeit zurücknehmen. Dann wird das Modell gelöscht. Schon veröffentlichte Aufnahmen bleiben davon unberührt. Verlasse ich das Team, wird es ebenfalls gelöscht.',
] };
export const VORLESEN = 'Hallo, ich bin Teil vom Ayvo Team. Heute zeige ich dir, wie ein Zuhause mitdenken kann. Am Morgen geht das Licht langsam an, die Heizung läuft schon, und der Kaffee ist in fünf Minuten fertig. Hast du das Fenster im Bad geschlossen? Falls nicht, sage ich dir rechtzeitig Bescheid. Und wenn abends alle schlafen, wird es ganz von selbst ruhig im Haus.';

const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
async function dienst(method, path, body, ms) {
  let r;
  try {
    r = await fetch(`${process.env.STIMME_URL || 'http://stimme:3200'}${path}`, { method, body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body, signal: AbortSignal.timeout(ms) });
    if (r.ok) return r.headers.get('content-type')?.startsWith('application/json') ? await r.json() : Buffer.from(await r.arrayBuffer());
  } catch (e) { throw e.name === 'TimeoutError' ? fail(504, 'Das hat zu lange gedauert. Bitte versuch es gleich noch einmal.', 'voice_timeout') : fail(503, 'Der Sprachdienst auf dem Server läuft gerade nicht.', 'voice_service_down'); }
  const msg = (await r.json().catch(() => null))?.error;
  throw fail(r.status >= 500 && r.status !== 503 ? 502 : r.status, msg || 'Der Sprachdienst meldet einen Fehler.', r.status === 429 ? 'rate_limit' : r.status === 503 ? 'voice_unavailable' : 'voice_error');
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
const beschaeftigt = new Set();
async function ansicht(member) {
  const v = state.stimmen[member.id], s = await dienstStatus();
  return { name: member.displayName, tag: member.user.username, avatar: member.displayAvatarURL({ size: 64 }), team: isTeam(member), ...s, vorlesen: VORLESEN, zustimmung: ZUSTIMMUNG.text, fassung: ZUSTIMMUNG.fassung,
    stimme: v ? { at: v.at, sekunden: v.sekunden, spricht: plaetze(v.id).map((p) => (p === 'main' ? 'Hauptstimme' : 'Zweitstimme')) } : null };
}
/** Gibt [Status, Antwort] zurück, bei Ton ist die Antwort ein Buffer (MP3). body: Aufnahme als Buffer oder JSON. */
export async function stimmeApi(member, method, path, body, zugestimmt) {
  try {
    if (method === 'GET' && path === '') return [200, await ansicht(member)];
    if (method === 'DELETE' && path === '') { stimmeLoeschen(member.id); return [200, await ansicht(member)]; }
    if (!isTeam(member)) return [403, { error: 'Diese Seite ist nur für Mitglieder des Ayvo Teams.' }];
    if (method === 'POST' && path === '') {
      if (Number(zugestimmt) !== ZUSTIMMUNG.fassung) return [400, { error: 'Bitte stimme zuerst zu.' }];
      if (!Buffer.isBuffer(body) || body.length < 5000) return [400, { error: 'Die Aufnahme ist leer. Bitte nimm sie noch einmal auf.' }];
      if (beschaeftigt.has(member.id)) return [409, { error: 'Deine letzte Aufnahme wird noch verarbeitet.' }];
      beschaeftigt.add(member.id);
      const id = randomBytes(8).toString('hex');
      try {
        const at = Date.now(), { sekunden } = await dienst('POST', `/stimmen/${id}`, body, 95_000);
        const alt = state.stimmen[member.id];
        state.stimmen[member.id] = { id, name: member.displayName.slice(0, 60), at, sekunden, zustimmung: ZUSTIMMUNG.fassung };
        if (alt) { for (const s of plaetze(alt.id)) state.speech[s] = { id: PRE + id, name: state.stimmen[member.id].name }; weg(alt.id); } // neue Aufnahme ersetzt die alte, auch wo sie gerade spricht
        save();
      } catch (e) { weg(id); throw e; } finally { beschaeftigt.delete(member.id); } // auch bei Zeitüberschreitung bleibt nichts liegen
      return [200, await ansicht(member)];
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
