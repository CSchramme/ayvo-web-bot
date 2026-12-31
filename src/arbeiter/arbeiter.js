// Fremde Dateien nie im Bot selbst auswerten: Lesen und Prüfen laufen in einem eigenen Thread mit Zeit- und Speichergrenze.
// Eine kaputte oder absichtlich gebaute Datei kann so höchstens diesen Thread beenden.
import { Worker } from 'node:worker_threads';

/** datei: Skript in diesem Ordner. Rückgabe: seine Antwort. Wirft bei Fehler, Zeitüberschreitung oder zu viel Speicher. */
export function imArbeiter(datei, daten, { sekunden = 30, mb = 256, unterwegs } = {}) {
  return new Promise((ok, nein) => {
    const w = new Worker(new URL(datei, import.meta.url), { workerData: daten, env: {}, resourceLimits: { maxOldGenerationSizeMb: mb } });
    const ende = (f, x) => { clearTimeout(uhr); w.removeAllListeners(); w.on('error', () => {}); w.terminate(); f(x); };
    const uhr = setTimeout(() => ende(nein, new Error('Die Datei ließ sich nicht rechtzeitig auswerten.')), sekunden * 1000);
    w.on('message', (m) => { if (m?.unterwegs !== undefined) unterwegs?.(m.unterwegs); else ende(m.fehler ? nein : ok, m.fehler ? new Error(m.fehler) : m); });
    w.on('error', (e) => ende(nein, e));
    w.on('exit', () => ende(nein, new Error('Die Auswertung ist abgebrochen.')));
  });
}
