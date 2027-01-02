// Antwortspeicher des KI-Hubs: Stellt eine Anwendung dieselbe Anfrage noch einmal, kommt die Antwort von hier statt neu vom KI-Anbieter.
// Je Zugang getrennt. Gespeichert wird nur die Antwort, verschlüsselt, eine Datei je Anfrage. Von der Frage bleibt nur ein Prüfwert im Dateinamen.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { seal, unseal } from './mail.js';

const DAY = 86_400_000, MAX_FILES = 20_000, MAX_BYTES = 200_000;
export const DIR = new URL('../data/hub-antworten/', import.meta.url);
const running = new Map(); // dieselbe Anfrage zweimal gleichzeitig: die zweite wartet auf die erste

const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : typeof v === 'string' ? v.replaceAll('\r\n', '\n').trim() : v);
/** Prüfwert einer Anfrage. stream, cache, user und ein ausgeschaltetes web_search ändern die Antwort nicht. */
export function cacheId(owner, { stream, cache, user, web_search, ...rest }) { // eslint-disable-line no-unused-vars
  return createHash('sha256').update(JSON.stringify([owner, sorted({ ...rest, model: rest.model ?? 'ayvo-auto' })])).digest('hex');
}
/** Nur vollständige Textantworten. Internetsuche soll frisch sein, Werkzeugaufrufe gehören zum laufenden Gespräch. */
const usable = (r) => { const c = r?.choices; return c?.length === 1 && c[0].finish_reason === 'stop' && typeof c[0].message?.content === 'string' && !!c[0].message.content.trim() && !c[0].message.tool_calls?.length; };
const wanted = (body) => !!body && typeof body === 'object' && Array.isArray(body.messages) && body.cache !== false && !body.web_search;

/** Antwort holen: aus dem Speicher oder mit ask(). Gibt { out, hit } zurück. Fehler beim Speichern stören die Antwort nie. */
export async function remembered({ owner, body, days, key, ask, dir = DIR, now = Date.now() }) {
  if (!days || !key || !wanted(body)) return { out: await ask(), hit: false };
  const id = cacheId(owner, body), file = new URL(id, dir);
  const again = (r) => ({ out: { ...r, created: Math.floor(now / 1000), usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } }, hit: true, saved: r.usage?.total_tokens ?? 0 });
  try {
    const { at, r } = JSON.parse(unseal(await readFile(file, 'utf8'), key));
    if (now - at < days * DAY) return again(r);
  } catch { /* noch nicht da, abgelaufen oder nicht lesbar: neu fragen */ }
  if (running.has(id)) return again(await running.get(id));
  const job = ask();
  running.set(id, job);
  try {
    const r = await job, data = usable(r) && JSON.stringify({ at: now, r });
    if (data && data.length <= MAX_BYTES) { try { await mkdir(dir, { recursive: true }); await writeFile(file, seal(data, key)); } catch (e) { console.error(`[ki-hub] Antwort nicht gespeichert: ${e.message}`); } }
    return { out: r, hit: false };
  } finally { running.delete(id); }
}
const files = async (dir) => (await readdir(dir).catch(() => [])).filter((f) => /^[a-f0-9]{64}$/.test(f));
export const cacheCount = async (dir = DIR) => (await files(dir)).length;
export async function clearCache(dir = DIR) { for (const f of await files(dir)) await rm(new URL(f, dir), { force: true }); }
/** Abgelaufenes löschen, außerdem die ältesten, wenn es zu viele werden. */
export async function sweep(days, dir = DIR, now = Date.now()) {
  const all = [];
  for (const f of await files(dir)) { const s = await stat(new URL(f, dir)).catch(() => null); if (s) all.push([f, s.mtimeMs]); }
  all.sort((a, b) => b[1] - a[1]);
  for (const [i, [f, at]] of all.entries()) if (i >= MAX_FILES || now - at >= days * DAY) await rm(new URL(f, dir), { force: true });
}
