// Feiertagsgrüße: zum festen Zeitpunkt (Berliner Zeit) ein Gruß an alle in #ankündigungen und ein eigener fürs Team in #team-news, jeweils mit bewegtem Bild.
// Jeder Gruß geht pro Jahr und Kanal genau einmal raus. War der Bot da gerade aus, holt er ihn bis zu sechs Stunden lang nach, danach nicht mehr.
import { ChannelType, MediaGalleryBuilder } from 'discord.js';
import { bewegt, feiertagsSvg, standbild } from './feiertagsbild.js';
import { card, save, state } from './ui.js';

const STUNDE = 3_600_000, NACHHOLEN = 6 * STUNDE;

/** Ostersonntag im gregorianischen Kalender als [Monat, Tag] */
export function ostern(j) {
  const a = j % 19, b = Math.floor(j / 100), c = j % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}
/** Berliner Uhrzeit als Zeitpunkt, auch rund um die Zeitumstellung */
export function berlinMs(j, m, t, std, min = 0) {
  const soll = Date.UTC(j, m - 1, t, std, min), ab = (ms) => Date.parse(`${new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T')}Z`) - ms;
  return soll - ab(soll - ab(soll));
}

/** wann: Jahr -> [Monat, Tag, Stunde]. bild: [Zeilen der Überschrift, kleine Zeile darunter] */
export const FEIERTAGE = {
  neujahr: { name: 'Neujahr', wann: () => [1, 1, 0],
    alle: { bild: (j) => [['Frohes neues', `Jahr ${j}`], 'Schön, dass du dabei bist'], text: (j) => `## Frohes neues Jahr ${j}!\nDanke, dass du ein Teil von Ayvo bist. Wir wünschen dir und deinen Liebsten Gesundheit, viel Glück und jede Menge schöne Momente.\n\nKomm gut rein und pass beim Feuerwerk auf dich auf.` },
    team: { bild: (j) => [['Frohes neues', `Jahr ${j}, Team`], 'Danke für euren Einsatz'], text: (j) => `## Frohes neues Jahr ${j}, Team!\nDanke für alles, was ihr in den letzten Monaten in Ayvo gesteckt habt: jede beantwortete Frage, jede Zeile Code, jede Idee. Ohne euch gäbe es das hier nicht.\n\nFeiert schön, kommt gut rein und ruht euch aus. Wir freuen uns auf ${j} mit euch.` } },
  ostern: { name: 'Ostern', wann: (j) => [...ostern(j), 9],
    alle: { bild: () => [['Frohe', 'Ostern'], 'wünscht dir das Ayvo Team'], text: () => '## Frohe Ostern!\nWir wünschen dir sonnige Feiertage, viel Zeit mit den Menschen, die dir wichtig sind, und ein gut gefülltes Nest.' },
    team: { bild: () => [['Frohe Ostern,', 'Team'], 'Danke für euren Einsatz'], text: () => '## Frohe Ostern, Team!\nDanke, dass ihr Ayvo Tag für Tag voranbringt. Genießt die freien Tage und lasst die Aufgaben ruhig einmal liegen, sie laufen nicht weg.' } },
  einheit: { name: 'Tag der Deutschen Einheit', wann: () => [10, 3, 9],
    alle: { bild: () => [['Tag der', 'Deutschen', 'Einheit'], 'Hab einen schönen Feiertag'], text: () => '## Einen schönen Tag der Deutschen Einheit!\nHeute feiern wir, was Menschen gemeinsam schaffen können. Wir wünschen dir einen entspannten Feiertag.' },
    team: { bild: () => [['Schönen', 'Feiertag,', 'Team'], 'Zum Tag der Deutschen Einheit'], text: () => '## Schönen Feiertag, Team!\nZum Tag der Deutschen Einheit einmal Danke für euren Zusammenhalt. Macht euch einen ruhigen Tag.' } },
  halloween: { name: 'Halloween', wann: () => [10, 31, 17],
    alle: { bild: () => [['Happy', 'Halloween'], 'Gruselige Grüße vom Ayvo Team'], text: () => '## Happy Halloween!\nHeute ist der Tag für unser kleines Gespenst. Wir wünschen dir einen schaurig schönen Abend und viel Süßes.' },
    team: { bild: () => [['Happy', 'Halloween,', 'Team'], 'Danke für euren Einsatz'], text: () => '## Happy Halloween, Team!\nIhr verjagt das ganze Jahr über Fehler, Spam und offene Tickets. Heute dürfen die Geister kommen. Habt einen schönen Abend.' } },
  nikolaus: { name: 'Nikolaus', wann: () => [12, 6, 9],
    alle: { bild: () => [['Schönen', 'Nikolaustag'], 'wünscht dir das Ayvo Team'], text: () => '## Einen schönen Nikolaustag!\nHast du heute früh schon in deinen Stiefel geschaut? Wir wünschen dir eine gemütliche Adventszeit.' },
    team: { bild: () => [['Schönen', 'Nikolaustag,', 'Team'], 'Danke für euren Einsatz'], text: () => '## Einen schönen Nikolaustag, Team!\nIhr wart dieses Jahr auf jeden Fall brav. Danke für eure Arbeit und habt eine ruhige Adventszeit.' } },
  weihnachten: { name: 'Weihnachten', wann: () => [12, 24, 12],
    alle: { bild: () => [['Frohe', 'Weihnachten'], 'wünscht dir das Ayvo Team'], text: () => '## Frohe Weihnachten!\nWir wünschen dir und deiner Familie besinnliche Feiertage, gutes Essen und Zeit zum Durchatmen. Schön, dass du bei Ayvo dabei bist.' },
    team: { bild: () => [['Frohe', 'Weihnachten,', 'Team'], 'Danke für euren Einsatz'], text: () => '## Frohe Weihnachten, Team!\nDanke für eure Zeit, eure Ideen und eure Geduld in diesem Jahr. Macht die Rechner aus, genießt die Feiertage und kommt gut erholt wieder.' } },
};
const KANAELE = { alle: 'news', team: 'teamNews' };

/** Alle Grüße rund um einen Zeitpunkt: [{ key, jahr, at }], sortiert */
export const termine = (now) => { const j = new Date(now).getUTCFullYear(); return [j - 1, j, j + 1].flatMap((jahr) => Object.entries(FEIERTAGE).map(([key, f]) => ({ key, jahr, at: berlinMs(jahr, ...f.wann(jahr)) }))).sort((a, b) => a.at - b.at); };
export const naechster = (now) => termine(now).find((t) => t.at > now);

/** Bild zum Gruß: bewegt, ersatzweise als Standbild, zur Not keins. Wird vorab gezeichnet, damit der Gruß pünktlich rausgeht. */
const fertig = new Map();
export function bildFuer(key, art, jahr) {
  const id = `${key}-${art}-${jahr}`; if (fertig.has(id)) return fertig.get(id);
  const [zeilen, unter] = FEIERTAGE[key][art].bild(jahr), svg = feiertagsSvg(key, { zeilen, unter, team: art === 'team' }), fehler = (e) => console.error('[feiertage] Bild:', e.message);
  const bild = bewegt(svg, 1000).then((data) => ({ data, endung: 'gif' })).catch(async (e) => { fehler(e); return { data: await standbild(svg), endung: 'png' }; }).catch((e) => { fehler(e); fertig.delete(id); return null; });
  fertig.set(id, bild); return bild;
}

export async function gruss(key, art, jahr) {
  const g = FEIERTAGE[key][art], [zeilen, unter] = g.bild(jahr), payload = card({ sections: [g.text(jahr)] }), bild = await bildFuer(key, art, jahr);
  if (bild) {
    const name = `ayvo-${key}-${jahr}.${bild.endung}`;
    payload.files.push({ attachment: bild.data, name });
    payload.components[0].spliceComponents(0, 0, new MediaGalleryBuilder().addItems((i) => i.setURL(`attachment://${name}`).setDescription(`${zeilen.join(' ')}. ${unter}`)));
  }
  return payload;
}

let laeuft = null;
/** Schickt alles, was fällig und noch offen ist. Läuft nie doppelt. */
export const faellig = (guild, now = Date.now()) => (laeuft ??= sende(guild, now).finally(() => { laeuft = null; }));
async function sende(guild, now) {
  const S = state.feiertage ??= {};
  for (const { key, jahr, at } of termine(now)) {
    if (now < at || now >= at + NACHHOLEN) continue;
    const done = S[`${key}-${jahr}`] ??= {};
    await Promise.all(Object.entries(KANAELE).map(async ([art, k]) => {
      if (done[art]) return;
      const kanal = guild.channels.cache.get(state.channels[k]);
      if (!kanal) return;
      try {
        const msg = await kanal.send(await gruss(key, art, jahr));
        done[art] = msg.id; save(); fertig.delete(`${key}-${art}-${jahr}`);
        console.log(`[feiertage] ${FEIERTAGE[key].name} ${jahr} steht in #${kanal.name}`);
        if (kanal.type === ChannelType.GuildAnnouncement) await msg.crosspost().catch((e) => console.error('[feiertage] Weiterleiten:', e.message));
      } catch (e) { console.error(`[feiertage] ${FEIERTAGE[key].name} in #${kanal.name}:`, e.message); } // nächster Versuch in 30 Sekunden
    }));
  }
  for (const k of Object.keys(S)) if (Number(k.split('-')[1]) < new Date(now).getUTCFullYear() - 1) delete S[k];
}

export function startFeiertage(guild) {
  const n = naechster(Date.now()); let geplant = 0;
  console.log(`[feiertage] Nächster Gruß: ${FEIERTAGE[n.key].name}, ${new Date(n.at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short' })} Uhr`);
  const run = () => {
    faellig(guild).catch((e) => console.error('[feiertage]', e.message));
    const t = naechster(Date.now()), rest = t.at - Date.now();
    if (rest <= 10 * 60_000) for (const art of Object.keys(KANAELE)) bildFuer(t.key, art, t.jahr);
    if (rest <= 60_000 && geplant !== t.at) { geplant = t.at; setTimeout(() => faellig(guild).catch((e) => console.error('[feiertage]', e.message)), rest + 50); } // auf die Sekunde genau
  };
  run(); setInterval(run, 30_000).unref();
}
