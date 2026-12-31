// Wahlen: Wird eine Stelle frei, schreibt die Leitung sie aus. Erst kandidieren, dann geheim abstimmen, dann die Auswertung (Gesetz-Seite /wahlen, Karten in #wahlen oder #team-news).
// Geheim heißt: Wer gewählt hat (w.gewaehlt, sortiert) und was gewählt wurde (w.urne, nur Summen) stehen getrennt und ohne Uhrzeit. Nach der Auswertung ist auch die Liste weg.
// Zwischenstände gibt die Website niemandem, auch nicht der Leitung. Ablauf und Regeln stehen im Achten Buch (teamgesetz.js).
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { ActionRowBuilder, escapeMarkdown, MediaGalleryBuilder, MessageFlags } from 'discord.js';
import { leitet } from './antraege.js';
import { STAFF } from './config.js';
import { announceTeam, grantable, mayGrant, setTeamRole } from './team.js';
import { isTeam } from './teamdata.js';
import { GESETZ, PARAGRAF } from './teamgesetz.js';
import { card, em, ephemeral, gesetzUrl, linkKnopf, save, state } from './ui.js';
import { ergebnisBild } from './wahlbild.js';

state.wahlen ??= { nr: 0, liste: {} };
const liste = () => state.wahlen.liste;
const TAG = 86_400_000, AUFBEWAHREN = 730 * TAG, MINDEST = 3, STICHWAHL = 3 * TAG;
export const WAHL_STATUS = { kandidatur: 'Kandidaturen offen', wahl: 'Abstimmung läuft', beendet: 'Ausgezählt', ungueltig: 'Ohne Ergebnis', abgebrochen: 'Abgebrochen' };
const laeuft = (w) => w.status === 'kandidatur' || w.status === 'wahl';
const dabei = (w) => w.kand.filter((k) => k.status === 'dabei');
/** Höchstens so viele Bewerber wie Plätze: dann stimmt man über jede Person mit Ja oder Nein ab. */
const jaNein = (w) => dabei(w).length <= w.plaetze;
const text = (v, min, max) => { const s = String(v ?? '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); return s.length >= min && s.length <= max ? s : null; };
const imTeam = (m) => isTeam(m) || leitet(m);
const da = (m, w) => !m.user.bot && (m.joinedTimestamp ?? Infinity) <= w.at; // wer erst nach der Ausschreibung kam, ist nicht dabei
const darfWaehlen = (m, w) => da(m, w) && (w.waehler === 'alle' || imTeam(m));
const darfKandidieren = (m, w) => da(m, w) && (w.kandidieren === 'alle' || imTeam(m));
const sieht = (m, w) => imTeam(m) || w.waehler === 'alle' || w.kandidieren === 'alle';
const oeffentlich = (w) => w.waehler === 'alle' || w.kandidieren === 'alle';
const prozent = (n, von) => (von ? Math.round((n / von) * 1000) / 10 : 0);
export const prozentText = (p) => `${String(p).replace('.', ',')} %`;

// ---------- Ausschreiben ----------
/** Rollen, die diese Person nach der Wahl auch selbst übertragen darf. */
const stellen = (m) => { const g = new Set(grantable(m)); return STAFF.filter((k) => g.has(k) && mayGrant(m, k)).map((k) => ({ key: k, name: m.guild.roles.cache.get(state.roles[k])?.name ?? k })); };
const tage = (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 21 ? Number(v) : null);
export async function schreibeAus(m, b, now = Date.now()) {
  if (!leitet(m)) return 'Wahlen schreibt nur die Leitung aus.';
  const stelle = b?.stelle ? stellen(m).find((s) => s.key === b.stelle) : null;
  if (b?.stelle && !stelle) return 'Diese Rolle kannst du nicht vergeben, also auch nicht ausschreiben.';
  const amt = stelle?.name ?? text(b?.amt, 3, 60); if (!amt) return 'Bitte wähl eine Rolle oder schreib, worum es geht (3 bis 60 Zeichen).';
  const beschreibung = text(b?.text, 10, 1500); if (!beschreibung) return 'Bitte beschreib die Aufgabe (10 bis 1500 Zeichen).';
  const plaetze = Number(b?.plaetze ?? 1); if (!Number.isInteger(plaetze) || plaetze < 1 || plaetze > 5) return 'Möglich sind 1 bis 5 Plätze.';
  const kandTage = tage(b?.kandTage), wahlTage = tage(b?.wahlTage); if (!kandTage || !wahlTage) return 'Kandidatur und Abstimmung dauern jeweils 1 bis 21 Tage.';
  if (!['team', 'alle'].includes(b?.waehler) || !['team', 'alle'].includes(b?.kandidieren)) return 'Bitte leg fest, wer wählen und wer kandidieren darf.';
  if (Object.values(liste()).filter(laeuft).length >= 10) return 'Es laufen schon zehn Wahlen gleichzeitig.';
  const w = neu({ amt, stelle: stelle?.key ?? null, text: beschreibung, plaetze, waehler: b.waehler, kandidieren: b.kandidieren, kandBis: now + kandTage * TAG, wahlBis: now + (kandTage + wahlTage) * TAG, von: m.id, vonName: m.displayName }, now);
  await still(melde(m.guild, w), 'Ausschreibung');
  return w;
}
function neu(x, now) {
  const nr = ++state.wahlen.nr;
  const w = liste()[nr] = { nr, status: 'kandidatur', at: now, kand: [], gewaehlt: [], urne: { ja: {}, nein: {}, enthaltung: 0, abgegeben: 0 }, ...x };
  save();
  return w;
}

// ---------- Kandidieren ----------
async function kandidiere(m, w, b) {
  if (w.status !== 'kandidatur' || Date.now() >= w.kandBis) return 'Die Zeit für Kandidaturen ist vorbei.';
  if (!darfKandidieren(m, w)) return w.kandidieren === 'team' && !imTeam(m) ? 'Für diese Stelle kandidiert nur das Team.' : 'Du warst bei der Ausschreibung noch nicht auf dem Server.';
  const t = text(b?.text, 30, 1500); if (!t) return 'Bitte stell dich vor (30 bis 1500 Zeichen).';
  const alt = w.kand.find((k) => k.user === m.id);
  if (alt?.status === 'abgelehnt') return `Deine Kandidatur wurde abgelehnt: ${alt.grund}`;
  const wer = { user: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 128, extension: 'png' }), text: t, status: 'dabei' };
  if (alt) Object.assign(alt, wer);
  else if (dabei(w).length >= 25) return 'Mehr als 25 Kandidaturen sind nicht möglich.';
  else w.kand.push({ id: randomBytes(5).toString('hex'), ...wer });
  save(); await still(erneuere(m.guild, w), 'Karte');
  return w;
}
async function ziehZurueck(m, w) {
  const k = w.kand.find((x) => x.user === m.id && x.status === 'dabei');
  if (!k) return 'Du kandidierst hier nicht.';
  if (w.status !== 'kandidatur') return 'Die Abstimmung läuft schon, zurückziehen geht nicht mehr.';
  w.kand = w.kand.filter((x) => x !== k); save(); await still(erneuere(m.guild, w), 'Karte');
  return w;
}
async function lehneAb(m, w, b) {
  if (!leitet(m)) return 'Das darf nur die Leitung.';
  const k = w.kand.find((x) => x.id === b?.kand && x.status === 'dabei'), grund = text(b?.grund, 10, 500);
  if (!k || w.status !== 'kandidatur') return 'Diese Kandidatur lässt sich nicht mehr ablehnen.';
  if (k.user === m.id) return 'Über die eigene Kandidatur entscheidest du nicht. Du kannst sie zurückziehen.';
  if (w.kand.some((x) => x.user === m.id && x.status === 'dabei')) return 'Du kandidierst selbst und darfst andere nicht ablehnen.';
  if (!grund) return 'Bitte nenn den Grund (10 bis 500 Zeichen).';
  Object.assign(k, { status: 'abgelehnt', grund }); save();
  await still(erneuere(m.guild, w), 'Karte');
  await still(schreibe(m.guild, k.user, w, 'Deine Kandidatur wurde abgelehnt', `**Grund:** ${escapeMarkdown(grund)}`), 'Nachricht');
  return w;
}

// ---------- Abstimmen ----------
function stimme(m, w, b, now = Date.now()) {
  if (w.status !== 'wahl' || now >= w.wahlBis) return 'Hier wird gerade nicht abgestimmt.';
  if (!darfWaehlen(m, w)) return w.waehler === 'team' && !imTeam(m) ? 'Hier wählt nur das Team.' : 'Du warst bei der Ausschreibung noch nicht auf dem Server.';
  if (w.gewaehlt.includes(m.id)) return 'Du hast schon abgestimmt. Jede Stimme zählt nur einmal.';
  const ids = new Set(dabei(w).map((k) => k.id)), ja = [], nein = [];
  if (b?.enthaltung !== true) {
    if (jaNein(w)) {
      for (const [id, v] of Object.entries(b?.antwort ?? {})) { if (!ids.has(id) || !['ja', 'nein'].includes(v)) return 'Diese Stimme ist ungültig.'; (v === 'ja' ? ja : nein).push(id); }
      if (ja.length + nein.length !== ids.size) return 'Bitte stimm über jede Person ab.';
    } else {
      const wahl = Array.isArray(b?.wahl) ? [...new Set(b.wahl)] : [];
      if (!wahl.length) return 'Bitte wähl jemanden aus oder enthalte dich.';
      if (wahl.length > w.plaetze || wahl.some((id) => !ids.has(id))) return `Du kannst höchstens ${w.plaetze} ${w.plaetze === 1 ? 'Person' : 'Personen'} wählen.`;
      ja.push(...wahl);
    }
  }
  const u = w.urne;
  for (const id of ja) u.ja[id] = (u.ja[id] ?? 0) + 1;
  for (const id of nein) u.nein[id] = (u.nein[id] ?? 0) + 1;
  if (!ja.length && !nein.length) u.enthaltung++;
  u.abgegeben++;
  w.gewaehlt.push(m.id); w.gewaehlt.sort(); // sortiert: die Reihenfolge der Stimmen bleibt unbekannt
  save();
  return w;
}

// ---------- Auszählen ----------
/** Ergebnis aus der Urne. lose: Gleichstand wird ausgelost statt in einer Stichwahl entschieden. */
export function zaehle(w, berechtigt, lose = false) {
  const u = w.urne, jn = jaNein(w), gueltig = u.abgegeben - u.enthaltung;
  const reihen = dabei(w).map((k) => { const ja = u.ja[k.id] ?? 0, nein = u.nein[k.id] ?? 0; return { id: k.id, user: k.user, name: k.name, tag: k.tag, avatar: k.avatar, stimmen: ja, ...(jn ? { nein } : {}), prozent: prozent(ja, jn ? ja + nein : gueltig), gewaehlt: false }; })
    .sort((a, b) => b.stimmen - a.stimmen || (jn ? a.nein - b.nein : 0) || a.name.localeCompare(b.name, 'de'));
  const e = { jaNein: jn, reihen, abgegeben: u.abgegeben, enthaltung: u.enthaltung, berechtigt, beteiligung: berechtigt ? Math.min(100, prozent(u.abgegeben, berechtigt)) : null, gleichstand: [] };
  if (jn) for (const r of reihen) r.gewaehlt = r.stimmen > r.nein;
  else {
    const grenze = reihen[w.plaetze - 1]?.stimmen ?? 0, sicher = reihen.filter((r) => r.stimmen > grenze), knapp = reihen.filter((r) => r.stimmen === grenze && grenze > 0), frei = w.plaetze - sicher.length;
    for (const r of sicher) r.gewaehlt = true;
    if (knapp.length <= frei) for (const r of knapp) r.gewaehlt = true;
    else if (lose) { const topf = [...knapp]; for (let i = 0; i < frei; i++) topf.splice(randomInt(topf.length), 1)[0].gewaehlt = true; e.los = true; }
    else e.gleichstand = knapp.map((r) => r.id);
  }
  return e;
}
async function berechtigte(guild, w) {
  const alle = await guild.members.fetch().catch(() => guild.members.cache);
  return [...alle.values()].filter((m) => darfWaehlen(m, w)).length;
}
async function werteAus(guild, w, now) {
  const zahl = await berechtigte(guild, w);
  if (!liste()[w.nr] || w.status !== 'wahl') return;
  w.endeAt = now;
  if (w.urne.abgegeben < MINDEST || w.urne.abgegeben === w.urne.enthaltung) {
    w.status = 'ungueltig'; w.grund = w.urne.abgegeben < MINDEST ? `Es wurden weniger als ${MINDEST} Stimmen abgegeben. Damit niemand einzelne Stimmen erraten kann, bleibt das Ergebnis geheim.` : 'Alle haben sich enthalten.';
  } else {
    w.ergebnis = zaehle(w, Math.max(zahl, w.urne.abgegeben), !!w.stichwahlVon); w.status = 'beendet';
    const g = new Set(w.ergebnis.gleichstand);
    if (g.size) { // Stichwahl nur zwischen den Gleichen, um die Plätze, die noch offen sind
      const s = neu({ amt: w.amt, stelle: w.stelle, text: `Stichwahl zur Wahl Nr. ${w.nr}. ${w.text}`.slice(0, 1500), plaetze: w.plaetze - w.ergebnis.reihen.filter((r) => r.gewaehlt).length, waehler: w.waehler, kandidieren: w.kandidieren, at: w.at, kandBis: now, wahlBis: now + STICHWAHL, von: w.von, vonName: w.vonName, stichwahlVon: w.nr, status: 'wahl', kand: dabei(w).filter((k) => g.has(k.id)).map((k) => ({ ...k })) }, now);
      w.stichwahl = s.nr;
    }
  }
  w.gewaehlt = []; delete w.urne; // Nach der Auszählung bleibt nur das Ergebnis
  save();
  await still(erneuere(guild, w), 'Karte');
  await still(melde(guild, w), 'Ergebnis');
  for (const r of w.ergebnis?.reihen.filter((x) => x.gewaehlt) ?? []) await still(schreibe(guild, r.user, w, 'Du bist gewählt', `Herzlichen Glückwunsch! Die Leitung überträgt dir die Stelle bis spätestens <t:${Math.floor((now + 7 * TAG) / 1000)}:D>.`), 'Nachricht');
  if (w.stichwahl) await still(melde(guild, liste()[w.stichwahl]), 'Stichwahl');
}

// ---------- Nach der Wahl ----------
async function uebertrage(m, w, b) {
  const r = w.ergebnis?.reihen.find((x) => x.id === b?.kand && x.gewaehlt && !x.uebertragen && !x.absehen);
  if (!leitet(m) || !r) return 'Hier gibt es nichts zu übertragen.';
  if (r.user === m.id) return 'Dir selbst kannst du die Stelle nicht übertragen. Das macht jemand anderes aus der Leitung.';
  if (w.stelle) {
    const ziel = await m.guild.members.fetch(r.user).catch(() => null);
    if (!ziel) return `${r.name} ist nicht mehr auf dem Server.`;
    const res = await setTeamRole(m, ziel, w.stelle, true);
    if (typeof res === 'string') return res;
    await still(announceTeam(m.guild, ziel, w.stelle, { ...res, byName: m.displayName, reason: `Gewählt in der Wahl Nr. ${w.nr}` }), 'Team-Update');
  }
  Object.assign(r, { uebertragen: Date.now(), vonName: m.displayName }); save(); await still(erneuere(m.guild, w), 'Karte');
  return w;
}
async function sieheAb(m, w, b) {
  const r = w.ergebnis?.reihen.find((x) => x.id === b?.kand && x.gewaehlt && !x.uebertragen && !x.absehen), grund = text(b?.grund, 10, 500);
  if (!leitet(m) || !r) return 'Hier gibt es nichts zu entscheiden.';
  if (!grund) return 'Bitte nenn den wichtigen Grund (10 bis 500 Zeichen).';
  Object.assign(r, { absehen: grund, vonName: m.displayName }); save(); await still(erneuere(m.guild, w), 'Karte');
  await still(schreibe(m.guild, r.user, w, 'Die Stelle wird nicht übertragen', `**Grund:** ${escapeMarkdown(grund)}`), 'Nachricht');
  return w;
}
async function brichAb(m, w, b) {
  const grund = text(b?.grund, 10, 500);
  if (!leitet(m) || !laeuft(w)) return 'Diese Wahl lässt sich nicht abbrechen.';
  if (!grund) return 'Bitte nenn den Grund (10 bis 500 Zeichen).';
  Object.assign(w, { status: 'abgebrochen', grund, endeAt: Date.now(), gewaehlt: [] }); delete w.urne; save();
  await still(erneuere(m.guild, w), 'Karte');
  return w;
}

// ---------- Discord ----------
const still = (p, was) => Promise.resolve(p).catch((e) => console.error(`[wahl] ${was}:`, e.message));
const zeit = (t, f = 'f') => `<t:${Math.floor(t / 1000)}:${f}>`;
const knopf = (w, label, emoji = 'wahl') => (gesetzUrl('/') ? [new ActionRowBuilder().addComponents(linkKnopf(label, gesetzUrl(`/wahlen?nr=${w.nr}`), emoji))] : []);
const wer = (w) => ({ team: 'das Team', alle: 'alle auf dem Server' })[w.waehler];
const recht = () => `Grundlage: §§ ${PARAGRAF.wahl} bis ${PARAGRAF.wahlergebnis} ${GESETZ.kurz}`;
const titel = (w) => `${w.stichwahlVon ? 'Stichwahl' : 'Wahl'}: ${escapeMarkdown(w.amt)}`;
function mitBild(payload, name, daten) { // Bild ganz oben in die Karte
  payload.files = [{ attachment: daten, name }];
  payload.components[0].spliceComponents(0, 0, new MediaGalleryBuilder().addItems((i) => i.setURL(`attachment://${name}`)));
  return payload;
}
async function karte(w, phase = w.status) {
  const plaetze = w.plaetze > 1 ? `\n${em('community')} **${w.plaetze} Plätze** zu vergeben` : '';
  if (phase === 'kandidatur') {
    const n = dabei(w).length, zu = w.status !== 'kandidatur';
    return card({ header: 'wahlen', sections: [`## ${em('wahl')} ${titel(w)}\n${escapeMarkdown(w.text)}`,
      `${em('kandidat')} **Kandidieren ${zu ? 'ging' : 'kannst du'}** bis ${zeit(w.kandBis)}${zu ? '' : ` (${zeit(w.kandBis, 'R')})`}\n${em('frist')} **Abgestimmt wird** danach bis ${zeit(w.wahlBis)}\n${em('schloss')} **Wählen ${zu ? 'durften' : 'dürfen'}** ${wer(w)}, geheim auf der Website${plaetze}`,
      w.status === 'abgebrochen' ? `${em('fehler')} **Abgebrochen.** ${escapeMarkdown(w.grund)}` : `${em('info')} Bisher ${n === 1 ? 'eine Kandidatur' : `${n} Kandidaturen`}`], footer: recht(), rows: zu ? knopf(w, 'Zur Wahl') : knopf(w, 'Zur Wahl aufstellen', 'kandidat') });
  }
  if (phase === 'wahl') {
    const zu = w.status !== 'wahl';
    return card({ header: 'wahlen', sections: [`## ${em('wahl')} ${zu ? titel(w) : `Jetzt abstimmen: ${escapeMarkdown(w.amt)}`}\n${w.stichwahlVon ? 'Die Wahl endete an der Spitze gleich. Jetzt entscheidet die Stichwahl.\n' : ''}${jaNein(w) ? 'Ja, Nein oder Enthaltung.' : w.plaetze > 1 ? `Du hast bis zu ${w.plaetze} Stimmen.` : 'Du hast eine Stimme.'} ${em('schloss')} Niemand sieht, wen du wählst.`,
      `### Zur Wahl stehen\n${dabei(w).map((k) => `${em('kandidat')} <@${k.user}>`).join('\n')}`,
      w.status === 'abgebrochen' ? `${em('fehler')} **Abgebrochen.** ${escapeMarkdown(w.grund)}` : zu ? `${em('frist')} Die Abstimmung ist beendet.` : `${em('frist')} **Offen bis** ${zeit(w.wahlBis)} (${zeit(w.wahlBis, 'R')})\nWählen dürfen ${wer(w)}, die bei der Ausschreibung schon hier waren.`],
    footer: recht(), rows: knopf(w, zu ? 'Zur Wahl' : 'Jetzt abstimmen') });
  }
  if (!w.ergebnis) return card({ header: 'wahlen', sections: [`## ${em('ergebnis')} ${titel(w)}\nDie Wahl endet ohne Ergebnis.\n${escapeMarkdown(w.grund)}`], footer: recht(), rows: knopf(w, 'Zur Wahl') });
  const e = w.ergebnis, sieger = e.reihen.filter((r) => r.gewaehlt), platz = (r) => `${r.gewaehlt ? em('pokal') : em('kandidat')} **${escapeMarkdown(r.name)}**\u2003${prozentText(r.prozent)} (${e.jaNein ? `${r.stimmen} Ja, ${r.nein} Nein` : `${r.stimmen} ${r.stimmen === 1 ? 'Stimme' : 'Stimmen'}`})`;
  const folge = sieger.map((r) => (r.uebertragen ? `${em('erfolg')} <@${r.user}> hat die Stelle übernommen.` : r.absehen ? `${em('info')} Die Leitung überträgt die Stelle nicht an <@${r.user}>. Grund: ${escapeMarkdown(r.absehen)}` : null)).filter(Boolean);
  const kopf = `## ${em('ergebnis')} Ergebnis der ${titel(w)}\n` + (sieger.length ? `Gewählt ${sieger.length === 1 ? 'ist' : 'sind'} ${sieger.map((r) => `<@${r.user}>`).join(', ')}. Herzlichen Glückwunsch!${e.los ? ' Bei Gleichstand hat das Los entschieden.' : ''}` : e.gleichstand.length ? '' : 'Niemand hat die nötige Mehrheit.') +
    (w.stichwahl ? `${sieger.length ? '\n' : ''}Gleichstand: Es gibt eine Stichwahl zwischen ${e.reihen.filter((r) => e.gleichstand.includes(r.id)).map((r) => `<@${r.user}>`).join(' und ')}.` : '');
  const out = card({ sections: [kopf, `### Stimmen\n${e.reihen.slice(0, 10).map(platz).join('\n')}${e.reihen.length > 10 ? `\nund ${e.reihen.length - 10} weitere auf der Website` : ''}`,
    `${em('wahl')} **${e.abgegeben} abgegebene Stimmen**${e.enthaltung ? `, davon ${e.enthaltung} ${e.enthaltung === 1 ? 'Enthaltung' : 'Enthaltungen'}` : ''}${e.beteiligung === null ? '' : `\n${em('community')} **Wahlbeteiligung ${prozentText(e.beteiligung)}** (${e.berechtigt} durften wählen)`}${folge.length ? `\n\n${folge.join('\n')}` : ''}`],
  footer: recht(), rows: knopf(w, 'Ganze Auswertung ansehen', 'ergebnis') });
  const bild = await ergebnisBild(w).catch((err) => { console.error('[wahl] Bild:', err.message); return null; });
  return bild ? mitBild(out, 'wahlergebnis.png', bild) : out;
}
/** Neue Nachricht je Abschnitt: Ausschreibung, Abstimmung, Ergebnis. */
async function melde(guild, w) {
  const kanal = guild.channels.cache.get(state.channels[oeffentlich(w) ? 'elections' : 'teamNews']);
  if (!kanal) return;
  const phase = laeuft(w) ? w.status : 'ergebnis', msg = await kanal.send(await karte(w, phase));
  (w.msgs ??= {})[phase] = msg.id; w.kanal = kanal.id; save();
  const rolle = state.roles[oeffentlich(w) ? 'pingNews' : 'team']; // Karten selbst pingen nicht
  if (rolle && phase !== 'ergebnis') await kanal.send({ content: `<@&${rolle}>`, allowedMentions: { roles: [rolle] } }).then((x) => x.delete()).catch(() => {});
}
/** Alle Karten dieser Wahl auf den neuen Stand bringen. */
async function erneuere(guild, w) {
  const kanal = guild.channels.cache.get(w.kanal);
  for (const [phase, id] of Object.entries(w.msgs ?? {})) {
    const msg = await kanal?.messages.fetch(id).catch(() => null);
    if (msg) await msg.edit({ ...(await karte(w, phase)), attachments: [] });
  }
}
async function schreibe(guild, id, w, kopf, inhalt) {
  const user = await guild.client.users.fetch(id);
  await user.send(card({ sections: [`### ${em('wahl')} ${kopf}\n${titel(w)}\n\n${inhalt}`], rows: knopf(w, 'Wahl ansehen') }));
}
/** /wahlen: laufende Wahlen und das letzte Ergebnis, nur für die Person sichtbar. */
export async function wahlenCommand(i) {
  const alle = Object.values(liste()).filter((w) => sieht(i.member, w)).sort((a, b) => b.nr - a.nr), offen = alle.filter(laeuft), letzte = alle.find((w) => w.ergebnis);
  const zeilen = offen.map((w) => `${em(w.status === 'wahl' ? 'wahl' : 'kandidat')} **${escapeMarkdown(w.amt)}**\u2003${w.status === 'wahl' ? `${w.gewaehlt.includes(i.user.id) ? 'du hast abgestimmt' : 'jetzt abstimmen'}, bis ${zeit(w.wahlBis, 'R')}` : `Kandidaturen bis ${zeit(w.kandBis, 'R')}`}`);
  const sieger = letzte?.ergebnis.reihen.filter((r) => r.gewaehlt).map((r) => `<@${r.user}>`).join(', ');
  return i.reply({ ...card({ sections: [`### ${em('wahl')} Wahlen\n${zeilen.join('\n') || 'Gerade läuft keine Wahl.'}`, ...(sieger ? [`${em('pokal')} Zuletzt gewählt: ${sieger} (${escapeMarkdown(letzte.amt)})`] : [])],
    rows: gesetzUrl('/') ? [new ActionRowBuilder().addComponents(linkKnopf('Wahlen öffnen', gesetzUrl('/wahlen'), 'wahl'))] : [] }), flags: ephemeral('').flags | MessageFlags.IsComponentsV2 });
}

// ---------- Uhr ----------
let belegt = false;
export async function wahlTakt(guild, now = Date.now()) {
  if (belegt) return; belegt = true;
  try {
    for (const w of Object.values(liste())) {
      if (w.status === 'kandidatur' && now >= w.kandBis) {
        if (dabei(w).length) w.status = 'wahl';
        else Object.assign(w, { status: 'ungueltig', grund: 'Niemand hat kandidiert.', endeAt: now });
        save(); await still(erneuere(guild, w), 'Karte'); await still(melde(guild, w), w.status === 'wahl' ? 'Abstimmung' : 'Ergebnis');
      } else if (w.status === 'wahl' && now >= w.wahlBis) await werteAus(guild, w, now);
      else if (!laeuft(w) && now - (w.endeAt ?? w.at) > AUFBEWAHREN) { delete liste()[w.nr]; save(); }
    }
  } finally { belegt = false; }
}
export function startWahlen(guild) {
  const run = () => wahlTakt(guild).catch((e) => console.error('[wahl]', e.message));
  run(); setInterval(run, 60_000).unref();
}

// ---------- Website ----------
const kopf = (m, w) => ({ nr: w.nr, amt: w.amt, status: w.status, plaetze: w.plaetze, waehler: w.waehler, kandidieren: w.kandidieren, at: w.at, kandBis: w.kandBis, wahlBis: w.wahlBis, stichwahlVon: w.stichwahlVon ?? null, kandidaten: dabei(w).length,
  offen: w.status === 'wahl' && darfWaehlen(m, w) && !w.gewaehlt.includes(m.id), abgestimmt: w.status === 'wahl' && w.gewaehlt.includes(m.id), gewaehlt: w.ergebnis?.reihen.filter((r) => r.gewaehlt).map((r) => ({ name: r.name, avatar: r.avatar })) ?? [] });
function ansicht(m, w) {
  const chef = leitet(m), meine = w.kand.find((k) => k.user === m.id);
  // Reihenfolge auf dem Stimmzettel ist je Person anders, damit niemand immer oben steht
  const misch = (k) => createHash('sha256').update(`${w.nr}:${m.id}:${k.id}`).digest('hex');
  const kand = [...dabei(w)].sort((a, b) => (misch(a) < misch(b) ? -1 : 1)).map((k) => ({ id: k.id, name: k.name, tag: k.tag, avatar: k.avatar, text: k.text, ich: k.user === m.id }));
  return {
    ...kopf(m, w), text: w.text, vonName: w.vonName, stelle: !!w.stelle, grund: w.grund ?? '', stichwahl: w.stichwahl ?? null, jaNein: jaNein(w), kand, meine: meine ? { text: meine.text, status: meine.status, grund: meine.grund ?? '' } : null, endeAt: w.endeAt ?? null,
    ergebnis: w.ergebnis ? { ...w.ergebnis, reihen: w.ergebnis.reihen.map(({ user, ...r }) => ({ ...r, ich: user === m.id })) } : null,
    darf: { kandidieren: w.status === 'kandidatur' && darfKandidieren(m, w) && meine?.status !== 'abgelehnt', waehlen: w.status === 'wahl' && darfWaehlen(m, w) && !w.gewaehlt.includes(m.id), ablehnen: chef && w.status === 'kandidatur' && meine?.status !== 'dabei', abbrechen: chef && laeuft(w), uebertragen: chef && w.status === 'beendet' },
  };
}
/** Rückgabe: [Status, Daten]. */
export async function wahlenApi(m, method, path, body) {
  if (path === '/api/wahlen') {
    if (method === 'GET') return [200, { leitet: leitet(m), team: imTeam(m), status: WAHL_STATUS, ...(leitet(m) ? { stellen: stellen(m) } : {}), wahlen: Object.values(liste()).filter((w) => sieht(m, w)).sort((a, b) => b.nr - a.nr).map((w) => kopf(m, w)) }];
    if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
    const w = await schreibeAus(m, body);
    return typeof w === 'string' ? [400, { error: w }] : [200, ansicht(m, w)];
  }
  const p = path.match(/^\/api\/wahlen\/(\d{1,6})(?:\/(kandidatur|zurueck|ablehnen|stimme|uebertragen|absehen|abbrechen))?$/), w = p && liste()[p[1]];
  if (!w || !sieht(m, w)) return [404, { error: 'Diese Wahl gibt es nicht.' }];
  if (method === 'GET' && !p[2]) return [200, ansicht(m, w)];
  if (method !== 'POST' || !p[2]) return [405, { error: 'Nicht erlaubt' }];
  const r = await { kandidatur: kandidiere, zurueck: ziehZurueck, ablehnen: lehneAb, stimme, uebertragen: uebertrage, absehen: sieheAb, abbrechen: brichAb }[p[2]](m, w, body);
  return typeof r === 'string' ? [400, { error: r }] : [200, ansicht(m, r)];
}
