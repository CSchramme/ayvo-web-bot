// Server-Logo und Server-Banner zu den Festen: Der Bot setzt sie zum Beginn ein und tauscht danach das vorherige Bild zurück.
// Das vorherige Bild liegt so lange in data/serverbild. Ändert jemand Logo oder Banner von Hand, bleibt dessen Bild bis zum nächsten Fest stehen.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { berlinMs, ostern } from './feiertage.js';
import { bannerSvg, bewegt, logoSvg, standbild } from './feiertagsbild.js';
import { save, state } from './ui.js';

const ORDNER = new URL('../data/serverbild/', import.meta.url), TAG = 86_400_000, PAUSE = 30 * 60_000;
const datei = (art, endung) => new URL(`${art}.${endung}`, ORDNER);

/** von und bis (bis zählt nicht mehr mit) in Berliner Zeit. fest: gehört zusammen, motiv: Szene in feiertagsbild.js */
const ZEITEN = (j) => {
  const [om, ot] = ostern(j), oster = Date.UTC(j, om - 1, ot), tag = (n) => { const d = new Date(oster + n * TAG); return berlinMs(j, d.getUTCMonth() + 1, d.getUTCDate(), 0); };
  return [
    { fest: `ostern-${j}`, motiv: 'ostern', von: tag(-5), bis: tag(5), zeilen: ['Frohe', 'Ostern'] }, // drei Tage vor Karfreitag bis drei Tage nach Ostermontag
    { fest: `halloween-${j}`, motiv: 'halloween', von: berlinMs(j, 10, 22, 0), bis: berlinMs(j, 11, 4, 0), zeilen: ['Happy', 'Halloween'] },
    { fest: `weihnachten-${j}`, motiv: 'weihnachten', von: berlinMs(j, 12, 1, 0), bis: berlinMs(j, 12, 31, 6), zeilen: ['Frohe', 'Weihnachten'] }, // geht direkt in Silvester über
    { fest: `silvester-${j}`, motiv: 'neujahr', von: berlinMs(j, 12, 31, 6), bis: berlinMs(j + 1, 1, 1, 0), zeilen: ['Guten', 'Rutsch'] },
    { fest: `silvester-${j}`, motiv: 'neujahr', von: berlinMs(j + 1, 1, 1, 0), bis: berlinMs(j + 1, 1, 1, 22), zeilen: ['Frohes neues', `Jahr ${j + 1}`] }, // vom 31. früh bis zum 1. abends
  ];
};
export const zeitraeume = (now) => { const j = new Date(now).getUTCFullYear(); return [j - 1, j, j + 1].flatMap(ZEITEN).sort((a, b) => a.von - b.von); };
export const jetzt = (now) => zeitraeume(now).find((z) => now >= z.von && now < z.bis) ?? null;

const ARTEN = {
  icon: { name: 'Logo', pfad: 'icons', groesse: 1024, geht: () => true, gif: 'ANIMATED_ICON', breit: 512, bild: (z) => z.motiv, svg: (z) => logoSvg(z.motiv) }, // bewegt ab Boost-Level 1
  banner: { name: 'Banner', pfad: 'banners', groesse: 2048, geht: (g) => g.features.includes('BANNER'), gif: 'ANIMATED_BANNER', breit: 960, bild: (z) => z.zeilen.join(' '), svg: (z) => bannerSvg(z.motiv, z.zeilen) }, // ab Level 2, bewegt ab Level 3
};
const daten = (b) => `data:image/${b.subarray(0, 3).toString() === 'GIF' ? 'gif' : 'png'};base64,${b.toString('base64')}`;
const istBild = (b) => b.subarray(1, 4).toString() === 'PNG' || b.subarray(0, 3).toString() === 'GIF';

/** Vorheriges Bild sichern. Klappt das nicht, wird nichts ausgetauscht. Bewegte Bilder zusätzlich als Standbild. */
async function sichern(guild, art, hole) {
  const hash = guild[art]; if (!hash) return [];
  mkdirSync(ORDNER, { recursive: true });
  const endungen = hash.startsWith('a_') ? ['gif', 'png'] : ['png'];
  for (const e of endungen) {
    const r = await hole(`https://cdn.discordapp.com/${ARTEN[art].pfad}/${guild.id}/${hash}.${e}?size=${ARTEN[art].groesse}`, { signal: AbortSignal.timeout(15_000) }), b = Buffer.from(await r.arrayBuffer());
    if (!r.ok || !istBild(b)) throw new Error(`Vorheriges ${ARTEN[art].name} nicht ladbar (${r.status})`);
    writeFileSync(datei(art, e), b);
  }
  return endungen;
}
/** Nimmt das erste Bild, das Discord annimmt: ohne passenden Boost lehnt es bewegte ab, dann kommt das Standbild. holer: Funktionen, die ein Bild liefern */
async function setze(guild, art, holer, reason) {
  let fehler;
  for (const h of holer) try { return await guild.edit({ [art]: daten(await h()), reason }); } catch (e) { fehler = e; }
  throw fehler;
}
const zurueck = (guild, art, endungen) => (endungen.length ? setze(guild, art, endungen.map((e) => () => readFileSync(datei(art, e))), 'Fest vorbei') : guild.edit({ [art]: null, reason: 'Fest vorbei' }));

async function eins(guild, art, z, hole) {
  const A = ARTEN[art], S = state.serverbild ??= {}; let s = S[art];
  if (s?.offen) { // Der Bot ging mitten im Wechsel aus: Steht noch das alte Bild, von vorn, sonst ist es schon unseres
    if (guild[art] === s.vorherHash) { delete S[art]; s = null; } else { s.gesetzt = guild[art]; delete s.offen; }
    save();
  }
  if (s && guild[art] !== s.gesetzt) { // von Hand geändert
    console.log(`[serverbild] ${A.name} wurde von Hand geändert und bleibt so`);
    (S.hand ??= {})[art] = s.fest; delete S[art]; s = null; save();
  }
  if (!z) {
    if (!s) return;
    await zurueck(guild, art, s.vorher); delete S[art]; save();
    for (const e of s.vorher) rmSync(datei(art, e), { force: true });
    return console.log(`[serverbild] ${A.name}: vorheriges Bild ist wieder da`);
  }
  const gif = guild.features.includes(A.gif), bild = `${A.bild(z)}${gif ? ' bewegt' : ''}`; // kommt mitten im Fest ein Boost dazu, wird daraus das bewegte Bild
  if (!A.geht(guild) || S.hand?.[art] === z.fest || s?.bild === bild) return;
  const svg = A.svg(z), neu = gif ? await bewegt(svg, A.breit).catch((e) => { console.error(`[serverbild] ${A.name}:`, e.message); return null; }) : null;
  if (s) { s.vorherHash = s.gesetzt; s.offen = true; } else s = S[art] = { vorher: await sichern(guild, art, hole), vorherHash: guild[art], offen: true };
  const alt = { bild: s.bild, fest: s.fest }; Object.assign(s, { bild, fest: z.fest }); save();
  try { await setze(guild, art, [...(neu ? [() => neu] : []), () => standbild(svg)], `Fest: ${z.zeilen.join(' ')}`); } catch (e) {
    if (alt.bild) { Object.assign(s, alt, { gesetzt: s.vorherHash }); delete s.offen; } else delete S[art];
    save(); throw e;
  }
  s.gesetzt = guild[art]; delete s.offen; save();
  console.log(`[serverbild] ${A.name}: ${z.zeilen.join(' ')} ist eingesetzt${guild[art]?.startsWith('a_') ? ', bewegt' : ''}`);
}

let laeuft = null; const wieder = {};
/** Bringt Logo und Banner auf den Stand, der zur Uhrzeit passt. Läuft nie doppelt. */
export const abgleich = (guild, now = Date.now(), hole = fetch) => (laeuft ??= (async () => {
  const z = jetzt(now);
  for (const art of Object.keys(ARTEN)) {
    if (now < (wieder[art] ?? 0)) continue;
    try { await eins(guild, art, z, hole); } catch (e) { wieder[art] = now + PAUSE; console.error(`[serverbild] ${ARTEN[art].name}:`, e.message); } // neuer Versuch in 30 Minuten
  }
})().finally(() => { laeuft = null; }));

export function startServerbild(guild) {
  const run = () => abgleich(guild).catch((e) => console.error('[serverbild]', e.message));
  const f = (x) => guild.features.includes(x), z = jetzt(Date.now());
  console.log(`[serverbild] Boost-Level ${guild.premiumTier}: Logo ${f('ANIMATED_ICON') ? 'bewegt' : 'als Standbild (bewegt ab Level 1)'}, Banner ${f('ANIMATED_BANNER') ? 'bewegt' : f('BANNER') ? 'als Standbild (bewegt ab Level 3)' : 'erst ab Level 2'}. Jetzt: ${z ? z.zeilen.join(' ') : 'kein Fest'}`);
  run(); setInterval(run, 60_000).unref();
}
