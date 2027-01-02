// Zugang zum Modell, das neue Stimmen lernen kann (bei Hugging Face nur mit Zustimmung und Token).
// Pocket TTS meldet bei jedem Problem denselben Satz. Deshalb fragt der Dienst selbst nach und nennt die echte Ursache, nie den Token.
const HF = 'https://huggingface.co', REPO = 'kyutai/pocket-tts', DATEI = `${HF}/${REPO}/resolve/main/languages/german/model.safetensors`;

/** Token aus der .env: Leerzeichen, Anführungszeichen und unsichtbare Zeichen vom Einfügen fallen weg. Leer, wenn keiner drinsteht. */
export const sauber = (roh) => String(roh ?? '').match(/hf_[A-Za-z0-9]{10,}/)?.[0] ?? '';

/** null, wenn der Token das Modell laden darf, sonst { grund, dauerhaft }. dauerhaft: Hier muss jemand etwas ändern. */
export async function pruefeZugang(roh, hole = fetch) {
  const token = sauber(roh);
  if (!String(roh ?? '').trim()) return { dauerhaft: true, grund: 'Auf dem Server fehlt HF_TOKEN.' };
  if (!token) return { dauerhaft: true, grund: 'HF_TOKEN auf dem Server ist kein gültiger Token. Er muss mit hf_ beginnen.' };
  const o = { headers: { Authorization: `Bearer ${token}` }, redirect: 'manual' };
  const frage = (url, mehr) => hole(url, { ...o, ...mehr, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const r = await frage(DATEI, { method: 'HEAD' });
  if (r && r.status >= 200 && r.status < 400) return null;
  if (!r || ![401, 403].includes(r.status)) return { dauerhaft: false, grund: `Hugging Face antwortet gerade nicht${r ? ` (${r.status})` : ''}. Der Server versucht es von selbst weiter.` };
  const w = await frage(`${HF}/api/whoami-v2`);
  if (w?.status === 401) return { dauerhaft: true, grund: 'Hugging Face kennt den Token nicht. Er ist falsch kopiert, abgelaufen oder gelöscht. Bitte einen neuen vom Typ Read anlegen und in HF_TOKEN eintragen.' };
  const rolle = w?.ok ? (await w.json().catch(() => null))?.auth?.accessToken?.role : null;
  if (rolle === 'fineGrained') return { dauerhaft: true, grund: 'Der Token ist vom Typ Fine-grained und darf das Modell nicht laden. Bitte einen neuen vom Typ Read anlegen und in HF_TOKEN eintragen.' };
  return { dauerhaft: true, grund: 'Der Token stimmt, aber sein Konto hat die Bedingungen von Pocket TTS nicht angenommen. Wahrscheinlich gehört er zu einem anderen Hugging-Face-Konto.' };
}

/** Hält fest, ob Aufnehmen geht. laden(): lädt das Modell einmal vor, damit die erste Aufnahme nicht darauf wartet. */
export function zugangWaechter({ token, laden, hole, melde = console.log }) {
  const stand = { ok: false, grund: 'Der Zugang zum Modell wird gerade geprüft. Bitte in einer Minute noch einmal laden.' };
  let laeuft = null;
  const setze = (ok, grund) => { if (ok !== stand.ok || grund !== stand.grund) melde(`[stimme] ${ok ? 'Eigene Stimmen sind an.' : `Eigene Stimmen sind aus: ${grund}`}`); Object.assign(stand, { ok, grund }); };
  const pruefe = () => (laeuft ??= (async () => {
    const problem = await pruefeZugang(token, hole);
    if (problem) return setze(false, problem.grund);
    if (!stand.ok) setze(false, 'Das Modell zum Aufnehmen wird gerade geladen (einmalig rund 450 MB). Bitte in ein paar Minuten noch einmal laden.');
    try { await laden(); setze(true, ''); } catch (e) { melde('[stimme] Vorladen fehlgeschlagen:', e.message); setze(false, 'Der Token passt, aber das Modell ließ sich nicht laden. Der Server versucht es von selbst weiter.'); }
  })().finally(() => { laeuft = null; }));
  return { stand, pruefe };
}
