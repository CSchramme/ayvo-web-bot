// Macht aus einer Aufnahme eine gute Vorlage zum Lernen: nur Sprache, kurze Pausen, gleichmäßig laut. Ton als Float32Array, mono.
// Die Lautstärke ändert sich nur im Ganzen. Ein Kompressor würde mitgelernt, genau wie Rauschen und Hall.
const SCHRITT = 0.02; // Sekunden je Messung
const db = (x) => 20 * Math.log10(x + 1e-9);

function messen(ton, sr) {
  const n = Math.round(SCHRITT * sr), laut = [];
  for (let i = 0; i + n <= ton.length; i += n) { let s = 0; for (let k = i; k < i + n; k++) s += ton[k] * ton[k]; laut.push(db(Math.sqrt(s / n))); }
  return { n, laut };
}
const anteil = (werte, p) => [...werte].sort((a, b) => a - b)[Math.min(werte.length - 1, Math.floor(werte.length * p))] ?? -180;

/** Gibt { ton, sekunden, abstand } zurück. abstand: wie viel lauter die Stimme als der Hintergrund ist, in dB */
export function aufbereiten(roh, sr, pause = 0.45) {
  const { n, laut } = messen(roh, sr), stimme = anteil(laut, 0.9), grund = anteil(laut, 0.05);
  if (stimme < -75) return { ton: new Float32Array(0), sekunden: 0, abstand: 0 };
  const grenze = Math.max(stimme - 38, Math.min(grund + 8, stimme - 22)), RAND = 0.12, rand = Math.round(RAND / SCHRITT); // Rand: Wortenden klingen leise aus
  const spricht = laut.map((l) => l > grenze), behalten = new Uint8Array(laut.length);
  // Einzelne Klicks zählen nicht als Sprache: mindestens 60 ms am Stück
  for (let i = 0; i < spricht.length;) { let e = i; while (e < spricht.length && spricht[e] === spricht[i]) e++; if (spricht[i] && e - i >= 3) for (let k = Math.max(0, i - rand); k < Math.min(laut.length, e + rand); k++) behalten[k] = 1; i = e; }
  const stuecke = []; // [von, bis] in Messungen; längere Pausen werden auf pause gekürzt
  const halb = Math.round((pause / 2 - RAND) / SCHRITT);
  for (let i = 0; i < behalten.length;) { if (!behalten[i]) { i++; continue; } let e = i; while (e < behalten.length && behalten[e]) e++; const v = stuecke.at(-1); if (v && i - v[1] <= 2 * halb) v[1] = e; else { if (v) { v[1] += halb; stuecke.push([i - halb, e]); } else stuecke.push([i, e]); } i = e; }
  const blende = Math.round(0.01 * sr), ton = new Float32Array(stuecke.reduce((a, [v, b]) => a + (b - v) * n, 0));
  let o = 0, spitze = 0;
  for (const [v, b] of stuecke) {
    const t = roh.subarray(v * n, b * n);
    for (let i = 0; i < t.length; i++) ton[o + i] = t[i] * Math.min(1, i / blende, (t.length - 1 - i) / blende); // weich ein und aus, sonst knackt der Schnitt
    o += t.length;
  }
  for (const x of ton) spitze = Math.max(spitze, Math.abs(x));
  const faktor = Math.min(10 ** ((-19 - stimme) / 20), 0.89 / (spitze || 1));
  for (let i = 0; i < ton.length; i++) ton[i] *= faktor;
  return { ton, sekunden: ton.length / sr, abstand: stimme - grund };
}

/** Kürzt auf höchstens sek Sekunden, möglichst in einer Pause und nie mitten im Wort, wenn eine in der Nähe ist */
export function kuerzen(ton, sr, sek) {
  if (ton.length <= sek * sr) return ton;
  const { n, laut } = messen(ton.subarray(0, Math.floor(sek * sr)), sr), grenze = anteil(laut, 0.9) - 28;
  let ende = laut.length;
  for (let i = laut.length - 1, still = 0; i > laut.length * 0.75; i--) { still = laut[i] < grenze ? still + 1 : 0; if (still === 5) { ende = i + 3; break; } }
  return ton.subarray(0, ende * n);
}

export function alsWav(ton, sr) {
  const b = Buffer.alloc(44 + ton.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + ton.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(ton.length * 2, 40);
  for (let i = 0; i < ton.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ton[i])) * 32767), 44 + i * 2);
  return b;
}

// Ohne Wörter, die es in beiden Sprachen gibt (was, will, war, home)
const EN = new Set('the and is are were be been have has had you your we our they their this that these those with from for of to it its not do does did would can could should what when where why how who there here please hello welcome thanks thank good morning evening night house light lights door window heating on off now today tomorrow my me she he him at by or if but because about into out up down all just like more'.split(' '));
const DE = new Set('der die das den dem des ein eine einen einem einer und ist sind da waren sein bin bist habe hat haben hatte ich du er sie wir ihr euch uns dir dich mir mich mein dein nicht kein keine mit von für zu zum zur auf aus bei nach vor über unter im ins wird werden wurde kann können soll wann wo warum wie wer dass wenn weil aber oder auch noch schon jetzt heute morgen hallo willkommen danke bitte guten hause haus licht tür fenster heizung läuft'.split(' '));
/** 'en' oder 'de'. Im Zweifel Deutsch. */
export function sprache(text) {
  let en = 0, de = (text.match(/[äöüß]/gi)?.length ?? 0);
  for (const w of text.toLowerCase().match(/[a-zäöüß]+/g) ?? []) { if (EN.has(w)) en++; if (DE.has(w)) de++; }
  return en > de ? 'en' : 'de';
}
