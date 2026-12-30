// Speech-Hub: Text wird gesprochener Ton, mit eigenen Stimmen (kostenlos, stimmen.js) oder über ElevenLabs. Teil des KI-Hubs: POST api.<domain>/v1/speech, Zugang mit Hub-Schlüssel (Bereich „speech“).
// Das Management wählt in der Verwaltung eine Haupt- und eine Zweitstimme. Anwendungen kennen nur "main" und "second", nie die Kennung der Stimme:
// So lässt sich eine Stimme tauschen, ohne eine Anwendung anzufassen. Der Schlüssel liegt verschlüsselt in state.json, ersatzweise gilt ELEVENLABS_API_KEY aus der .env.
import { fail, hubKey } from './aihub.js';
import { seal, unseal } from './mail.js';
import { MAX_EIGEN, dienstStatus, eigenSprechen, eigeneStimmen, hoerprobe, istEigen, stimmeEntfernen } from './stimmen.js';
import { save, state, webUrl } from './ui.js';

const API = 'https://api.elevenlabs.io';
state.speech ??= {};
const S = state.speech;
S.model ??= 'eleven_multilingual_v2';
S.limit ??= 100_000; // Zeichen im Monat bei ElevenLabs für alle Anwendungen zusammen, 0 = ohne Limit. Eigene Stimmen zählen nicht
export const MAX_CHARS = 5000;
export const MODELS = { eleven_multilingual_v2: 'Natürlich', eleven_flash_v2_5: 'Schnell, halber Preis', eleven_v4: 'Ausdrucksstark' };
const SLOTS = { main: 'Hauptstimme', second: 'Zweitstimme' };
const FORMATS = { mp3: ['mp3_44100_128', 'audio/mpeg'], opus: ['opus_48000_64', 'audio/ogg'], pcm: ['pcm_24000', 'audio/pcm'] };

const month = () => new Date().toISOString().slice(0, 7);
const apiKey = () => { try { if (S.key) return unseal(S.key, hubKey); } catch { return ''; } return process.env.ELEVENLABS_API_KEY ?? ''; };
const used = () => (S.month === month() ? S.chars ?? 0 : 0);
const works = (v) => Boolean(v && (istEigen(v.id) || apiKey()));

async function eleven(path, body) {
  const key = apiKey();
  if (!key) throw fail(503, 'Für die Sprachausgabe ist noch kein ElevenLabs-Schlüssel hinterlegt.', 'no_provider_key');
  let r;
  try {
    r = await fetch(`${API}${path}`, { method: body ? 'POST' : 'GET', headers: { 'xi-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    if (r.ok) return body ? Buffer.from(await r.arrayBuffer()) : await r.json();
  } catch { throw fail(504, 'ElevenLabs ist gerade nicht erreichbar.', 'upstream_unreachable'); }
  const d = (await r.json().catch(() => null))?.detail, code = d?.code ?? d?.status;
  console.warn(`[speech] ElevenLabs ${r.status} ${code ?? ''} ${typeof d?.message === 'string' ? d.message.slice(0, 200) : ''}`);
  if (code === 'quota_exceeded' || r.status === 402) throw fail(502, 'Das Guthaben bei ElevenLabs reicht nicht aus.', 'upstream_quota');
  if (code === 'missing_permissions') throw fail(502, 'Dem ElevenLabs-Schlüssel fehlt ein Recht. Er braucht „Text to Speech“ und „Voices: Read“.', 'upstream_error');
  if (r.status === 401) throw fail(502, 'ElevenLabs lehnt den Schlüssel ab.', 'upstream_error');
  if (r.status === 429) throw fail(429, 'ElevenLabs ist gerade ausgelastet, bitte gleich noch einmal.', 'rate_limit');
  if (r.status === 404) throw fail(502, 'Diese Stimme gibt es bei ElevenLabs nicht mehr. Bitte in der Verwaltung neu wählen.', 'voice_gone');
  throw fail(502, `ElevenLabs meldet Fehler ${r.status}.`, 'upstream_error');
}

/** Spricht einen Text. body wie bei OpenAI: input, voice ("main" oder "second"), speed, response_format. Gibt { audio, type, voice, chars } zurück. */
export async function speak(body) {
  const { input, voice = 'main', speed = 1, response_format: format = 'mp3' } = body && typeof body === 'object' ? body : {};
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_CHARS) throw fail(400, `input muss 1 bis ${MAX_CHARS.toLocaleString('de-DE')} Zeichen enthalten.`, 'invalid_request');
  if (!Object.hasOwn(SLOTS, voice)) throw fail(400, 'voice muss "main" oder "second" sein.', 'invalid_voice');
  if (typeof speed !== 'number' || !(speed >= 0.7 && speed <= 1.2)) throw fail(400, 'speed muss zwischen 0.7 und 1.2 liegen.', 'invalid_request');
  if (!Object.hasOwn(FORMATS, format)) throw fail(400, 'response_format muss mp3, opus oder pcm sein.', 'invalid_request');
  const v = S[voice];
  if (!v) throw fail(503, `Die ${SLOTS[voice]} ist noch nicht gewählt.`, 'voice_unavailable');
  const text = input.trim(), n = text.length, m = month();
  if (istEigen(v.id)) return { audio: await eigenSprechen(v.id, { text, speed, format }), type: FORMATS[format][1], voice, chars: n };
  if (S.month !== m) Object.assign(S, { month: m, chars: 0 });
  if (S.limit && S.chars + n > S.limit) throw fail(429, 'Das Monatslimit der Sprachausgabe ist erreicht.', 'quota_exceeded');
  S.chars += n; // vorher zählen, damit gleichzeitige Anfragen das Limit nicht überziehen
  try {
    const audio = await eleven(`/v1/text-to-speech/${v.id}?output_format=${FORMATS[format][0]}`, { text, model_id: S.model, ...(speed !== 1 ? { voice_settings: { speed } } : {}) });
    return { audio, type: FORMATS[format][1], voice, chars: n };
  } catch (e) { if (S.month === m) S.chars -= n; throw e; } finally { save(); }
}

/** Für Anwendungen: welche Stimmen es gerade gibt. */
export const speechInfo = () => ({ available: works(S.main), max_characters: istEigen(S.main?.id) || istEigen(S.second?.id) ? MAX_EIGEN : MAX_CHARS, formats: Object.keys(FORMATS), voices: Object.entries(SLOTS).map(([id, label]) => ({ id, label, name: S[id]?.name ?? null, available: works(S[id]) })) });

// ---------- Verwaltung ----------
const GENDER = { female: 'weiblich', male: 'männlich', neutral: 'neutral' }, LANG = new Intl.DisplayNames('de', { type: 'language' });
const langName = (c) => { try { return c && LANG.of(c); } catch { return ''; } };
let cache = null; // Stimmen des Kontos, 10 Minuten
async function voices() {
  const key = apiKey();
  if (cache?.key === key && Date.now() - cache.at < 600_000) return cache.list;
  const list = [];
  for (let token = '', i = 0; i < 5; i++) {
    const j = await eleven(`/v2/voices?page_size=100${token && `&next_page_token=${encodeURIComponent(token)}`}`);
    list.push(...(j.voices ?? []).map((v) => ({ id: v.voice_id, name: String(v.name ?? v.voice_id).slice(0, 80), info: [langName(v.labels?.language), GENDER[v.labels?.gender]].filter(Boolean).join(', '), preview: v.preview_url ?? '' })));
    if (!j.has_more || !(token = j.next_page_token)) break;
  }
  list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  cache = { key, at: Date.now(), list };
  return list;
}
async function view() {
  let list = [], error = '';
  const eigen = eigeneStimmen(), dienst = await dienstStatus();
  if (apiKey()) try { list = await voices(); } catch (e) { error = e.message; }
  return { hasKey: !!apiKey(), ownKey: !!S.key, main: S.main ?? null, second: S.second ?? null, model: S.model, models: MODELS, limit: S.limit, used: used(), voices: [...eigen.map((v) => ({ ...v, eigen: true })), ...list.map(({ preview, ...v }) => ({ ...v, preview: !!preview }))], dienst, seite: webUrl('/stimme'), error };
}

/** Verwaltung des Speech-Hubs. Rechte prüft web.js. Gibt [Status, Antwort] zurück, bei Ton ist die Antwort ein Buffer (MP3). */
export async function speechAdmin(method, path, body) {
  try {
    if (method === 'GET' && path === '') return [200, await view()];
    if (method === 'GET' && istEigen(path.slice(8)) && path.startsWith('preview/')) return [200, await hoerprobe(path.slice(8))];
    if (method === 'GET' && path.startsWith('preview/')) { // fertige Hörprobe von ElevenLabs, kostet nichts
      const url = (await voices()).find((v) => v.id === path.slice(8))?.preview;
      if (!/^https:\/\//.test(url ?? '')) return [404, { error: 'Für diese Stimme gibt es keine Hörprobe.' }];
      const r = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
      return r?.ok ? [200, Buffer.from(await r.arrayBuffer())] : [502, { error: 'Die Hörprobe lässt sich gerade nicht laden.' }];
    }
    if (method !== 'POST') return [405, { error: 'Methode nicht erlaubt.' }];
    if (path === 'test') return [200, (await speak({ input: body?.text, voice: body?.voice })).audio];
    if (path === 'weg') return stimmeEntfernen(String(body?.id ?? '')) ? [200, await view()] : [404, { error: 'Diese Stimme gibt es nicht mehr.' }];
    if (path === 'key') {
      if (!hubKey) return [503, { error: 'Es fehlt ein Schlüssel zum Verschlüsseln (SHOP_SECRET, VAULT_SECRET oder MAIL_SECRET in der .env).' }];
      const key = String(body?.key ?? '').trim();
      if (key && !/^[\w-]{20,200}$/.test(key)) return [400, { error: 'Das sieht nicht nach einem ElevenLabs-Schlüssel aus.' }];
      if (key) S.key = seal(key, hubKey); else delete S.key;
      cache = null; save();
      return [200, await view()];
    }
    if (path === '') {
      const pick = {}, list = eigeneStimmen(), ids = Object.keys(SLOTS).map((s) => String(body?.[s] ?? ''));
      if (ids.some((id) => id && !istEigen(id))) list.push(...await voices());
      for (const slot of Object.keys(SLOTS)) {
        const id = String(body?.[slot] ?? '');
        pick[slot] = id ? list.find((v) => v.id === id) : null;
        if (id && !pick[slot]) return [400, { error: `Die gewählte ${SLOTS[slot]} gibt es nicht mehr.` }];
      }
      if (!pick.main) return [400, { error: 'Bitte eine Hauptstimme wählen.' }];
      if (pick.second?.id === pick.main.id) return [400, { error: 'Bitte zwei verschiedene Stimmen wählen.' }];
      if (!Object.hasOwn(MODELS, String(body.model))) return [400, { error: 'Unbekanntes Modell.' }];
      const limit = Number(body.limit);
      if (!Number.isInteger(limit) || limit < 0 || limit > 100_000_000) return [400, { error: 'Das Limit muss eine ganze Zahl ab 0 sein.' }];
      for (const slot of Object.keys(SLOTS)) if (pick[slot]) S[slot] = { id: pick[slot].id, name: pick[slot].name }; else delete S[slot];
      S.model = body.model; S.limit = limit; save();
      return [200, await view()];
    }
    return [404, { error: 'Nicht gefunden.' }];
  } catch (e) { if (!e.status) throw e; return [e.status, { error: e.message }]; }
}
