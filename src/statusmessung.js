// Stößt alle 5 Minuten die Messung für status.<domain> bei GitHub an (Repository ayvohome/ayvo-status, Ablauf „Messen“).
// Gemessen wird bei GitHub, also von außen. Hier läuft nur der Zeitgeber, weil GitHub geplante Abläufe oft stundenlang auslässt.
// Fällt dieser Server aus, misst GitHub allein weiter (Wache in messen.yml). Ohne STATUS_GITHUB_TOKEN passiert hier nichts.
const URL_RUN = 'https://api.github.com/repos/ayvohome/ayvo-status/actions/workflows/messen.yml/dispatches';

/** Ein Anstoß. Gibt null zurück oder den Grund, warum es nicht ging (nie den Schlüssel). */
export async function triggerCheck(token, ask = fetch) {
  try {
    const r = await ask(URL_RUN, { method: 'POST', headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'status-trigger' }, body: '{"ref":"main"}', signal: AbortSignal.timeout(15_000) });
    if (r.ok) return null;
    return [401, 403, 404].includes(r.status) ? `GitHub lehnt den Schlüssel ab (${r.status}). Er braucht Actions: Read and write für ayvohome/ayvo-status und darf nicht abgelaufen sein.` : `GitHub antwortet mit ${r.status}.`;
  } catch { return 'GitHub ist nicht erreichbar.'; }
}
const TOKEN = () => process.env.STATUS_GITHUB_TOKEN?.trim();
export const canPoke = () => !!TOKEN();
/** Sofort messen, zum Beispiel nach einer neuen Meldung. Ohne Schlüssel holt GitHub sie bei der nächsten Messung. */
export const pokeStatus = () => { if (TOKEN()) triggerCheck(TOKEN()).then((err) => err && console.log(`Status-Messung: ${err}`)); };
export function startStatusTrigger(token = TOKEN()) {
  if (!token) return;
  let last;
  const run = async () => { // nur Änderungen ins Protokoll, nicht alle 5 Minuten dieselbe Zeile
    const err = await triggerCheck(token);
    if (err !== last) console.log(`Status-Messung: ${err ?? 'Anstoß alle 5 Minuten läuft.'}`);
    last = err;
  };
  run(); setInterval(run, 5 * 60_000).unref();
}
