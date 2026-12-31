// Antragsstelle: Anträge stellen, entscheiden und im Archiv nachschlagen (Website /antraege und /antragsarchiv, Kanal #team-anträge).
// Grundlage ist das Fünfte Buch in teamgesetz.js, die Antragsarten stehen in antragskatalog.js.
import { ActionRowBuilder, ButtonStyle, escapeMarkdown, ModalBuilder, TextInputStyle } from 'discord.js';
import { rm } from 'node:fs/promises';
import { AREAS, setAccess } from './access.js';
import { ARTEN, KATALOG } from './antragskatalog.js';
import { MANAGER_ID, OWNER_ID } from './config.js';
import { antragPdf } from './pdf.js';
import { isTeam, teamRole } from './teamdata.js';
import { formular, vordrucke } from './formulare.js';
import { strafenApi } from './strafen.js';
import { ANZAHL, GESETZ, gesetzDaten, PARAGRAF, STUFEN } from './teamgesetz.js';
import { button, card, em, ephemeral, gesetzUrl, linkKnopf, save, state, teamPing } from './ui.js';

state.antraege ??= { nr: 0, liste: {} }; // laufende Nummer -> { az, art, user, name, tag, avatar, rolle, gegenstand, grund, bis, at, status, von, vonName, vonAt, bescheid, recht, msg, kanal }
const TAG = 86_400_000;
const AUFBEWAHREN = 730 * TAG;
const LEITUNG = ['founder', 'coFounder', 'manager', 'management'];
export const STATUS = { offen: 'Eingereicht', genehmigt: 'Genehmigt', abgelehnt: 'Abgelehnt', zurueck: 'Zurückgenommen', widerrufen: 'Widerrufen', abgelaufen: 'Abgelaufen' };
const liste = () => state.antraege.liste;
const artVon = (a) => ARTEN.get(a.art);
const hat = (m, keys) => keys.some((k) => state.roles[k] && m.roles.cache.has(state.roles[k]));
export const leitet = (m) => [OWNER_ID, MANAGER_ID].includes(m.id) || hat(m, LEITUNG);
/** Zuständig nach dem Gesetzbuch. Rechte im Panel vergeben nur Founder und Discord Manager, wie im Bereich Rechte. */
const zustaendig = (m, art) => (art.recht ? [OWNER_ID, MANAGER_ID].includes(m.id) : leitet(m) || hat(m, art.leitung));
const darfEntscheiden = (m, a) => isTeamOderLeitung(m) && a.user !== m.id && zustaendig(m, artVon(a));
const isTeamOderLeitung = (m) => isTeam(m) || leitet(m);
/** Vertrauliche Anträge sehen nur die Person selbst und die zuständige Stelle. */
const sieht = (m, a) => a.user === m.id || !artVon(a).vertraulich || zustaendig(m, artVon(a));
const datum = (t) => new Date(t).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'long', year: 'numeric' });

const text = (v, min, max) => { const s = String(v ?? '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); return s.length >= min && s.length <= max ? s : null; };
/** Datum JJJJ-MM-TT: gilt bis Ende dieses Tages. '' = unbefristet, null = ungültig oder nicht in der Zukunft. */
export function frist(v, now = Date.now()) {
  if (!v) return '';
  const t = /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T21:59:00Z`) : NaN;
  return t > now && t < now + 1830 * TAG && new Date(t).toISOString().startsWith(v) ? t : null;
}

const zeile = (a) => ({ nr: a.nr, az: a.az, art: a.art, titel: artVon(a).titel, gruppe: artVon(a).gruppe, vertraulich: artVon(a).vertraulich, status: a.status, at: a.at, bis: a.bis || null, user: a.user, name: a.name, tag: a.tag, avatar: a.avatar });
const ansicht = (m, a) => ({
  ...zeile(a), rolle: a.rolle, paragraf: artVon(a).paragraf, gegenstand: a.gegenstand, grund: a.grund, wunschBis: a.wunschBis || null, vonName: a.vonName ?? null, vonAt: a.vonAt ?? null, bescheid: a.bescheid ?? '',
  recht: artVon(a).recht ? AREAS[artVon(a).recht] : null, meiner: a.user === m.id, original: a.original ? { name: a.original.name, typ: a.original.typ } : null,
  darf: { entscheiden: a.status === 'offen' && darfEntscheiden(m, a), widerrufen: a.status === 'genehmigt' && darfEntscheiden(m, a), zurueck: a.status === 'offen' && a.user === m.id },
});

// ---------- Panel-Rechte, die aus einer Genehmigung kommen ----------
const rechte = (id) => state.panelAccess[id] ?? [];
const setze = (id, areas) => setAccess(id, areas, state.botChannels[id] ?? []);
function erteile(a) {
  const recht = artVon(a).recht;
  if (!recht || rechte(a.user).includes(recht)) return; // schon vorhanden: dann nimmt ein Widerruf es auch nicht weg
  setze(a.user, [...rechte(a.user), recht]); a.recht = recht;
}
function nimm(a) {
  if (!a.recht) return;
  const erbe = Object.values(liste()).find((b) => b !== a && b.user === a.user && b.status === 'genehmigt' && artVon(b).recht === a.recht);
  if (erbe) erbe.recht = a.recht; // eine andere Genehmigung trägt das Recht weiter
  else setze(a.user, rechte(a.user).filter((r) => r !== a.recht));
  delete a.recht;
}

// ---------- Discord ----------
const knopf = (label, path, emoji) => linkKnopf(label, gesetzUrl(path), emoji);
const md = (s, max) => { const t = escapeMarkdown(s); return t.length > max ? `${t.slice(0, max)} …` : t; };
/** Oben in #team-anträge */
export function antragPanel() {
  return card({
    header: 'team',
    sections: [`## ${em('antrag')} Antragsstelle\nDu brauchst ein Recht, einen Zugang oder eine Ausnahme? Stell hier einen Antrag. Er bekommt ein Aktenzeichen, landet als PDF in diesem Kanal und die zuständige Stelle entscheidet.`,
      `**${ARTEN.size} Antragsarten** in ${KATALOG.length} Bereichen, dazu der formlose Antrag für alles andere.\nVertrauliche Anträge (Datenschutz und Persönliches) erscheinen hier nicht.`],
    footer: `Grundlage: §§ ${PARAGRAF.erlaubnis} bis ${PARAGRAF.aufbewahrung} ${GESETZ.kurz}`,
    rows: gesetzUrl('/') ? [new ActionRowBuilder().addComponents(knopf('Antrag stellen', '/formulare', 'antrag'), knopf('Archiv', '/antragsarchiv', 'archiv'), knopf('Gesetzbuch', '/gesetzbuch', 'gesetzbuch'))] : [],
  });
}
export const dateiname = (a) => `Antrag-${a.az.replace(/\W+/g, '-')}.pdf`;
async function antragKarte(a, ping = []) {
  const art = artVon(a), offen = a.status === 'offen';
  const symbol = { offen: 'info', genehmigt: 'erfolg', zurueck: 'info' }[a.status] ?? 'fehler';
  const rows = new ActionRowBuilder();
  if (offen) rows.addComponents(button(`antrag:ja:${a.nr}`, 'Genehmigen', 'erfolg', ButtonStyle.Success), button(`antrag:nein:${a.nr}`, 'Ablehnen', 'fehler', ButtonStyle.Danger));
  if (gesetzUrl('/')) rows.addComponents(knopf('Im Archiv öffnen', `/antragsarchiv?nr=${a.nr}`, 'archiv'));
  return card({
    sections: [
      `${ping.length ? `${teamPing(ping).text}\n` : ''}### ${em('antrag')} Antrag auf ${art.titel}\n**Az. ${a.az}** von <@${a.user}>`,
      `**Gegenstand**\n${md(a.gegenstand, 400)}\n\n**Begründung**\n${md(a.grund, 1200)}\n\n${em('frist')} **Gewünscht bis:** ${a.wunschBis ? datum(a.wunschBis) : 'unbefristet'}`,
      `${em(symbol)} **${STATUS[a.status]}**${a.vonAt && a.vonName ? ` von ${escapeMarkdown(a.vonName)} am ${datum(a.vonAt)}` : ''}${a.status === 'genehmigt' ? `, ${a.bis ? `gültig bis ${datum(a.bis)}` : 'unbefristet'}` : ''}${a.bescheid ? `\n${md(a.bescheid, 900)}` : ''}`,
    ],
    footer: `Rechtsgrundlage: § ${art.paragraf} ${GESETZ.kurz}`,
    rows: rows.components.length ? [rows] : [],
    mentions: ping.length ? { roles: teamPing(ping).ids } : {},
    attachments: [{ name: dateiname(a), data: await pdf(a) }],
  });
}
const pdf = (a) => { const art = artVon(a); return antragPdf({ ...a, titel: art.titel, gruppe: art.gruppe, paragraf: art.paragraf, statusText: STATUS[a.status], kurz: GESETZ.kurz, form: PARAGRAF.form, widerspruch: PARAGRAF.widerspruch }); };
const kanalFuer = (guild, a) => guild.channels.cache.get(state.channels[artVon(a).vertraulich ? 'managementChat' : 'teamRequests']);
/** Neue Anträge bekannt geben. Vertrauliche gehen an die Leitung statt ans ganze Team. */
async function melde(guild, a) {
  const kanal = kanalFuer(guild, a), art = artVon(a);
  if (!kanal) return;
  const msg = await kanal.send(await antragKarte(a, art.recht ? ['manager'] : art.leitung.length ? art.leitung : ['management']));
  Object.assign(a, { msg: msg.id, kanal: kanal.id }); save();
}
async function erneuere(guild, a) {
  const msg = a.msg && await guild.channels.cache.get(a.kanal)?.messages.fetch(a.msg).catch(() => null);
  if (msg) await msg.edit({ ...(await antragKarte(a)), attachments: [] });
}
/** Bescheid als Direktnachricht. Sind Direktnachrichten aus, steht er trotzdem im Archiv. */
async function stelleZu(guild, a) {
  const user = await guild.client.users.fetch(a.user);
  await user.send(card({
    sections: [`### ${em('urteil')} Bescheid zu Az. ${a.az}\nDein Antrag auf ${artVon(a).titel}: **${STATUS[a.status]}**${a.status === 'genehmigt' ? ` (${a.bis ? `gültig bis ${datum(a.bis)}` : 'unbefristet'})` : ''}${a.bescheid ? `\n\n${md(a.bescheid, 1500)}` : ''}`],
    footer: ['abgelehnt', 'widerrufen'].includes(a.status) ? `Widerspruch ist innerhalb von 14 Tagen möglich (§ ${PARAGRAF.widerspruch} ${GESETZ.kurz}), Antragsart 959.` : undefined,
    attachments: [{ name: dateiname(a), data: await pdf(a) }],
  }));
}
const still = (p, was) => p.catch((e) => console.error(`[antrag] ${was}:`, e.message));

// ---------- Vorgänge. Rückgabe: Fehlertext oder der Antrag ----------
export async function stelleAntrag(m, b, now = Date.now()) {
  if (!isTeamOderLeitung(m)) return 'Anträge können nur Mitglieder des Ayvo Teams stellen.';
  const art = ARTEN.get(Number(b?.art));
  if (!art) return 'Diese Antragsart gibt es nicht.';
  const gegenstand = text(b.gegenstand, 3, 300), grund = text(b.grund, 20, 2000), bis = frist(b.bis, now);
  if (!gegenstand) return 'Bitte gib den Gegenstand an (3 bis 300 Zeichen).';
  if (!grund) return 'Bitte begründe deinen Antrag (20 bis 2000 Zeichen).';
  if (bis === null) return 'Das Enddatum muss in der Zukunft liegen, höchstens fünf Jahre.';
  if (b.wahr !== true) return 'Bitte bestätige, dass deine Angaben stimmen.';
  const offen = Object.values(liste()).filter((a) => a.user === m.id && a.status === 'offen');
  if (offen.length >= 10) return 'Du hast schon zehn offene Anträge. Bitte warte die Entscheidungen ab.';
  if (art.nr !== 100 && offen.some((a) => a.art === art.nr && a.gegenstand === gegenstand)) return 'Diesen Antrag hast du schon gestellt, er ist noch offen.';
  const nr = ++state.antraege.nr;
  const jahr = new Date(now).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', year: 'numeric' });
  const a = liste()[nr] = {
    nr, az: `${art.nr}-${String(nr).padStart(4, '0')}/${jahr}`, art: art.nr, user: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }), rolle: teamRole(m) ?? '',
    gegenstand, grund, bis: '', wunschBis: bis, at: now, status: 'offen',
  };
  save();
  await still(melde(m.guild, a), 'Bekanntgabe');
  return a;
}
/** Ausgefüllte PDF wird zum Antrag (faelle.js). felder: [Beschriftung, Wert]. Das Original bleibt beim Antrag. */
export async function antragAusDatei(m, art, felder, original, now = Date.now()) {
  const wert = (anfang) => felder.find(([l]) => l.startsWith(anfang))?.[1] ?? '', dauer = wert('Gewünschte Dauer');
  const r = await stelleAntrag(m, { art, gegenstand: wert('Worum geht es genau?').replace(/\s+/g, ' ').slice(0, 300), grund: `${wert('Wofür brauchst du das')}${dauer ? `\n\nGewünschte Dauer laut Formular: ${dauer}` : ''}`, bis: '', wahr: true }, now);
  if (typeof r !== 'string') { r.original = original; save(); }
  return r;
}
/** was: genehmigt, abgelehnt oder widerrufen. bis: JJJJ-MM-TT, '' (unbefristet) oder undefined (wie gewünscht). */
export async function entscheide(m, nr, was, { grund = '', bis } = {}, now = Date.now()) {
  const a = liste()[nr];
  if (!a || !isTeamOderLeitung(m) || !sieht(m, a)) return 'Diesen Antrag gibt es nicht.';
  if (!['genehmigt', 'abgelehnt', 'widerrufen'].includes(was)) return 'Ungültige Entscheidung.';
  if (a.user === m.id) return `Über den eigenen Antrag darfst du nicht entscheiden (§ ${PARAGRAF.befangen} ${GESETZ.kurz}).`;
  if (!zustaendig(m, artVon(a))) return artVon(a).recht ? 'Rechte im Team-Panel vergeben nur Founder und Discord Manager.' : `Für diesen Antrag bist du nicht zuständig (§ ${PARAGRAF.zustaendig} ${GESETZ.kurz}).`;
  if (a.status !== (was === 'widerrufen' ? 'genehmigt' : 'offen')) return `Der Antrag ist schon entschieden: ${STATUS[a.status]}.`;
  const t = text(grund, was === 'genehmigt' ? 0 : 5, 1500);
  if (t === null) return was === 'genehmigt' ? 'Die Auflagen sind zu lang (höchstens 1500 Zeichen).' : 'Bitte begründe die Entscheidung (5 bis 1500 Zeichen).';
  if (was === 'genehmigt') {
    const ende = bis === undefined ? a.wunschBis : frist(bis, now);
    if (ende === null || (ende && ende <= now)) return 'Das Enddatum muss in der Zukunft liegen.';
    a.bis = ende;
  }
  Object.assign(a, { status: was, von: m.id, vonName: m.displayName, vonAt: now, bescheid: t });
  if (was === 'genehmigt') erteile(a); else nimm(a);
  save();
  await Promise.all([still(erneuere(m.guild, a), 'Karte'), still(stelleZu(m.guild, a), 'Bescheid')]);
  return a;
}
export async function nimmZurueck(m, nr, now = Date.now()) {
  const a = liste()[nr];
  if (!a || a.user !== m.id) return 'Diesen Antrag gibt es nicht.';
  if (a.status !== 'offen') return `Der Antrag ist schon entschieden: ${STATUS[a.status]}.`;
  Object.assign(a, { status: 'zurueck', vonAt: now }); save();
  await still(erneuere(m.guild, a), 'Karte');
  return a;
}

/** Alle 10 Minuten: abgelaufene Genehmigungen beenden, bei Ausscheiden erlöschen lassen, alte Anträge löschen. */
export async function antragTakt(guild, now = Date.now()) {
  const mitglied = new Map();
  for (const a of Object.values(liste())) {
    if (a.status === 'genehmigt' || a.status === 'offen') {
      if (!mitglied.has(a.user)) mitglied.set(a.user, await guild.members.fetch(a.user).then(isTeamOderLeitung, (e) => (e.code === 10007 ? false : null))); // null: gerade nicht feststellbar
      const weg = mitglied.get(a.user) === false;
      if (!weg && !(a.status === 'genehmigt' && a.bis && now > a.bis)) continue;
      const vorher = a.status;
      a.status = vorher === 'offen' ? 'zurueck' : 'abgelaufen'; a.endeAt = now;
      if (weg) a.bescheid = [a.bescheid, 'Erloschen mit dem Ausscheiden aus dem Team.'].filter(Boolean).join('\n');
      nimm(a); save();
      await still(erneuere(guild, a), 'Karte');
    } else if (now - Math.max(a.at, a.vonAt ?? 0, a.endeAt ?? 0) > AUFBEWAHREN) {
      const msg = a.msg && await guild.channels.cache.get(a.kanal)?.messages.fetch(a.msg).catch((e) => (e.code === 10008 ? null : e));
      if (msg instanceof Error || (msg && !(await msg.delete().then(() => true, () => false)))) continue; // Karte mit PDF muss auch weg, sonst beim nächsten Mal
      if (a.original) await rm(new URL(`../data/faelle/${a.original.id}`, import.meta.url), { force: true });
      delete liste()[a.nr]; save();
    }
  }
}
export function startAntraege(guild) {
  const run = () => antragTakt(guild).catch((e) => console.error('[antrag]', e.message));
  run(); setInterval(run, 600_000).unref();
}

// ---------- Knöpfe in #team-anträge ----------
export async function antragKnopf(i, was, nr) {
  const a = liste()[nr];
  if (!a || !darfEntscheiden(i.member, a) || a.status !== 'offen') {
    const grund = !a ? 'Diesen Antrag gibt es nicht mehr.' : a.status !== 'offen' ? `Der Antrag ist schon entschieden: ${STATUS[a.status]}.` : a.user === i.user.id ? 'Über den eigenen Antrag darfst du nicht entscheiden.' : artVon(a).recht ? 'Rechte im Team-Panel vergeben nur Founder und Discord Manager.' : 'Für diesen Antrag bist du nicht zuständig.';
    return i.reply(ephemeral(`${em('info')} ${grund}`));
  }
  const ja = was === 'ja';
  return i.showModal(new ModalBuilder().setCustomId(`antrag:${ja ? 'ja' : 'nein'}:${nr}`).setTitle(`${ja ? 'Genehmigen' : 'Ablehnen'}: Az. ${a.az}`.slice(0, 45)).addLabelComponents(
    (l) => l.setLabel(ja ? 'Auflagen oder Hinweise (freiwillig)' : 'Begründung').setTextInputComponent((x) => x.setCustomId('grund').setStyle(TextInputStyle.Paragraph).setRequired(!ja).setMaxLength(1500)),
  ));
}
export async function antragFormular(i, was, nr) {
  await i.deferReply({ flags: ephemeral('').flags });
  const r = await entscheide(i.member, nr, was === 'ja' ? 'genehmigt' : 'abgelehnt', { grund: i.fields.getTextInputValue('grund') });
  return i.editReply(typeof r === 'string' ? `${em('fehler')} ${r}` : `${em('erfolg')} Az. ${r.az}: ${STATUS[r.status]}.${r.status === 'genehmigt' && !artVon(r).recht ? ' Bitte richte das Recht jetzt ein, der Bot macht das bei dieser Antragsart nicht selbst.' : ''}`);
}

// ---------- Website ----------
/** Rückgabe: [Status, Daten]. Eine PDF kommt als { pdf, name }. team: Liste aller Mitglieder für die Suche. */
export async function antragApi(m, method, path, body, team = []) {
  const druck = path.match(/^\/api\/formulare\/(\d{1,3})\/pdf$/);
  if (druck) return method !== 'GET' ? [405, { error: 'Nicht erlaubt' }] : [...(await formular(Number(druck[1]), isTeamOderLeitung(m)).then((f) => (f ? [200, f] : [404, { error: 'Dieses Formular gibt es nicht.' }])))];
  if (/^\/api\/strafen(\/|$)/.test(path)) return strafenApi(m, method, path, team, isTeamOderLeitung(m), body);
  if (!isTeamOderLeitung(m)) {
    if (path === '/api/gesetzbuch' && method === 'GET') { // Die Regeln für alle darf jedes Mitglied lesen, Anträge nicht
      const buecher = gesetzDaten(false);
      return [200, { team: false, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }), id: m.id, gesetz: { ...GESETZ, folgen: PARAGRAF.m_folgen, anzahl: buecher.flatMap((b) => b.abschnitte.flatMap((s) => s.paragrafen)).length, buecher, stufen: [] }, status: {}, katalog: [], vordrucke: vordrucke(false) }];
    }
    return [403, { error: 'Diese Seite ist nur für Mitglieder des Ayvo Teams.', team: false }];
  }
  if (path === '/api/gesetzbuch' && method === 'GET') {
    return [200, {
      team: true, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }), id: m.id, gesetz: { ...GESETZ, folgen: PARAGRAF.m_folgen, anzahl: ANZAHL, buecher: gesetzDaten(), stufen: STUFEN }, status: STATUS, vordrucke: vordrucke(true),
      katalog: KATALOG.map((g) => ({ name: g.name, vertraulich: g.vertraulich, antraege: g.antraege.map(({ recht, ...a }) => ({ ...a, automatisch: !!recht })) })),
    }];
  }
  if (path === '/api/antraege') {
    if (method === 'GET') {
      return [200, {
        antraege: Object.values(liste()).filter((a) => sieht(m, a)).sort((a, b) => b.nr - a.nr).map((a) => ({ ...zeile(a), entscheiden: a.status === 'offen' && darfEntscheiden(m, a) })),
        team: team.filter((x) => !x.user.bot && isTeamOderLeitung(x)).map((x) => ({ id: x.id, name: x.displayName, tag: x.user.username, avatar: x.displayAvatarURL({ size: 64 }) })),
      }];
    }
    if (method === 'POST') { const r = await stelleAntrag(m, body); return typeof r === 'string' ? [400, { error: r }] : [200, ansicht(m, r)]; }
    return [405, { error: 'Nicht erlaubt' }];
  }
  const p = path.match(/^\/api\/antraege\/(\d{1,7})(?:\/(pdf|original|entscheidung|zurueck))?$/);
  const a = p && liste()[p[1]];
  if (!a || !sieht(m, a)) return [404, { error: 'Diesen Antrag gibt es nicht.' }];
  if (!p[2] && method === 'GET') return [200, ansicht(m, a)];
  if (p[2] === 'pdf' && method === 'GET') return [200, { pdf: await pdf(a), name: dateiname(a) }];
  if (p[2] === 'original') return method === 'GET' && a.original ? [200, { original: a.original }] : [404, { error: 'Zu diesem Antrag gibt es kein Original.' }];
  if (method !== 'POST' || !p[2] || p[2] === 'pdf') return [405, { error: 'Nicht erlaubt' }];
  const r = p[2] === 'zurueck' ? await nimmZurueck(m, a.nr) : await entscheide(m, a.nr, String(body?.was), { grund: body?.grund, bis: typeof body?.bis === 'string' ? body.bis : undefined });
  return typeof r === 'string' ? [400, { error: r }] : [200, ansicht(m, r)];
}
