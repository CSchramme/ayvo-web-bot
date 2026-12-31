// Team-Akte: wann jemand im Team war und welche Team-Verwarnungen es gab (Ayvo Gesetzbuch, Verwarnungen).
// Steht bei jeder Bewerbung dabei, aber nie im Ticket mit dem Bewerber. Server-Verwarnungen (AutoMod, /verwarnung geben) liegen getrennt in state.warnings.
import { WARN_DAYS } from './config.js';
import { save, state } from './ui.js';

const DAY = 86_400_000;
const KEEP = 730 * DAY; // so lange nach dem Ausscheiden, ein endgültiger Ausschluss bleibt gespeichert
export const MAX_WARN = 3; // ab der dritten: endgültiger Ausschluss
// userId -> { zeiten: [{ von, bis, rollen: [Namen], grund }], warn: [{ grund, von, vonName, at }], raus: Zeitpunkt des endgültigen Ausschlusses }
state.teamAkte ??= {};
const akteVon = (id) => (state.teamAkte[id] ??= { zeiten: [], warn: [] });
export const teamAkte = (id) => state.teamAkte[id] ?? { zeiten: [], warn: [] };
const offen = (id) => teamAkte(id).zeiten.find((z) => !z.bis);

/** Rollen einer Person im Team festhalten. von = Beginn, null = unbekannt (war schon dabei, bevor der Bot mitschrieb). */
export function imTeam(id, rollen, von = Date.now()) {
  const z = offen(id), neu = rollen.filter((r) => !z?.rollen.includes(r));
  if (z && !neu.length) return;
  if (z) z.rollen.push(...neu); else akteVon(id).zeiten.push({ von, rollen: [...rollen] });
  save();
}
/** Ende der Zeit im Team. Der Grund darf nachgereicht werden (die Meldung kommt nach dem Entzug der Rolle). */
export function teamEnde(id, grund, now = Date.now()) {
  const z = offen(id) ?? (grund ? teamAkte(id).zeiten.findLast((x) => !x.grund && now - x.bis < 5 * 60_000) : null);
  if (!z) return;
  z.bis ??= now; if (grund) z.grund = String(grund).slice(0, 300);
  save();
}
/** Einmalig alte Meldungen „Abschied aus dem Team“ nachtragen. list = [{ id, rollen, grund, at }] */
export function nachtragen(list) {
  for (const x of list) {
    if (teamAkte(x.id).zeiten.some((z) => z.bis && Math.abs(z.bis - x.at) < DAY)) continue;
    akteVon(x.id).zeiten.unshift({ von: null, bis: x.at, rollen: x.rollen, grund: x.grund });
  }
  save();
}
/** Text einer Abschiedsmeldung aus #team-updates lesen. Ohne Erwähnung (Server verlassen) ist die Person nicht eindeutig: null. */
export function leseAbschied(text, at) {
  const feld = (k) => text.match(new RegExp(`\\*\\*${k}:\\*\\* (.+)`))?.[1].trim();
  const id = feld('Wer')?.match(/^<@!?(\d{17,20})>$/)?.[1];
  return /Abschied aus dem Team/.test(text) && id ? { id, at, grund: feld('Grund'), rollen: (feld('Letzte Rolle') ?? '').split(', ').filter(Boolean) } : null;
}
export async function abschiedeNachtragen(guild) {
  const channel = guild.channels.cache.get(state.channels.teamUpdates);
  if (state.teamAkteAlt || !channel) return;
  const list = [];
  for (let before, n = 0; n < 20; n++) { // höchstens 2000 Meldungen
    const page = await channel.messages.fetch({ limit: 100, before });
    for (const m of page.values()) {
      if (m.author.id !== guild.client.user.id) continue;
      const x = leseAbschied((m.components[0]?.toJSON().components ?? []).map((c) => c.content ?? '').join('\n'), m.createdTimestamp);
      if (x) list.push(x);
    }
    if (page.size < 100) break;
    before = page.last().id;
  }
  state.teamAkteAlt = true;
  nachtragen(list);
}

/** Team-Verwarnung eintragen. Rückgabe: Anzahl. */
export function teamVerwarnung(id, grund, by, byName, now = Date.now()) {
  const a = akteVon(id);
  a.warn.push({ grund, von: by, vonName: byName, at: now });
  if (a.warn.length >= MAX_WARN) a.raus ??= now;
  save();
  return a.warn.length;
}
export function teamVerwarnungWeg(id, nr) {
  const a = teamAkte(id);
  if (!a.warn[nr - 1]) return false;
  a.warn.splice(nr - 1, 1);
  if (a.warn.length < MAX_WARN) delete a.raus;
  save();
  return true;
}

/** Wer den Server verlassen hat, ist raus. Alte Akten löschen. da = IDs aller Mitglieder oder null. */
export function akteAufraeumen(da, now = Date.now()) {
  for (const [id, a] of Object.entries(state.teamAkte)) {
    if (da && !da.has(id)) teamEnde(id, 'Nicht mehr auf dem Server', now);
    const ende = Math.max(0, ...a.zeiten.map((z) => z.bis ?? Infinity), ...a.warn.map((w) => w.at));
    if (!a.raus && now - ende > KEEP) { delete state.teamAkte[id]; save(); }
  }
}

const datum = (t) => new Date(t).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium' });
const kurz = (s) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > 160 ? `${t.slice(0, 159)}…` : t; };
/** Vorgeschichte einer Person für die Leitung, Zeile für Zeile, ohne Formatierung. */
export function vorgeschichte(id, now = Date.now()) {
  const a = teamAkte(id), server = state.warnings?.[id] ?? [], aktiv = server.filter((w) => now - w.at < WARN_DAYS * DAY).length;
  const zeit = (z) => `${z.rollen.join(', ') || 'Rolle unbekannt'}, ${z.von ? `${datum(z.von)} bis ` : 'bis '}${z.bis ? datum(z.bis) : 'heute'}${z.grund ? `, Grund: ${kurz(z.grund)}` : ''}`;
  const rest = server.length - 5;
  return [
    a.zeiten.length ? `Bereits im Team: Ja${a.zeiten.length > 1 ? `, ${a.zeiten.length}-mal` : ''}` : 'Bereits im Team: Nein, dem Bot ist nichts bekannt',
    ...a.zeiten.slice(-5).map((z) => `- ${zeit(z)}`),
    `Team-Verwarnungen: ${a.warn.length || 'keine'}`,
    ...a.warn.map((w, i) => `- ${i + 1}. am ${datum(w.at)} von ${w.vonName}: ${kurz(w.grund)}`),
    `Server-Verwarnungen: ${server.length ? `${server.length}, davon ${aktiv} aktiv` : 'keine'}`,
    ...server.slice(-5).map((w) => `- ${datum(w.at)} von ${w.byName}: ${w.paragraf ? `${w.paragraf}, ` : ''}${kurz(w.reason)}`),
    ...(rest > 0 ? [`- und ${rest} ältere`] : []),
    ...(a.raus ? ['Achtung: nach der dritten Team-Verwarnung endgültig ausgeschlossen, keine Wiederaufnahme'] : []),
  ].join('\n');
}
