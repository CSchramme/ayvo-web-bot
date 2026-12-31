// Strafen aussprechen und aufheben: Timeout, Kick, Bann, Nachrichten löschen. Jede mit Paragraph und Grund, auf Discord als eigener Befehl und auf der Gesetz-Seite unter Strafen.
// Verwarnungen und Team-Verwarnungen liegen in automod.js, laufen auf der Website aber durch dieselbe Stelle (strafe).
import { ActionRowBuilder, escapeMarkdown, MessageFlags, PermissionFlagsBits as P } from 'discord.js';
import { istLeitung, minutes, teamStrafe, warn } from './automod.js';
import { contactEmail } from './legal.js';
import { isTeam } from './teamdata.js';
import { verweis, vorschrift, vorschriften } from './teamgesetz.js';
import { card, em, ephemeral, gesetzUrl, linkKnopf, save, state } from './ui.js';

state.massnahmen ??= {}; // Personen-ID -> [{ case, art, at, bis, grund, paragraf, by, byName, aufgehoben }]
export const DAUER = [[10, '10 Minuten'], [60, '1 Stunde'], [360, '6 Stunden'], [1440, '1 Tag'], [4320, '3 Tage'], [10080, '7 Tage'], [40320, '28 Tage']];
export const ART = { verwarnung: 'Verwarnung', timeout: 'Timeout', kick: 'Kick', bann: 'Bann', team: 'Team-Verwarnung' };
const RECHT = { verwarnung: P.ModerateMembers, timeout: P.ModerateMembers, kick: P.KickMembers, bann: P.BanMembers };
const chef = (m) => m.id === m.guild.ownerId || m.permissions.has(P.Administrator);
/** Welche Strafen diese Person aussprechen darf. Es gelten dieselben Discord-Rechte wie bei einem Klick auf Discord. */
export const darfStrafen = (m) => Object.keys(ART).filter((a) => (a === 'team' ? istLeitung(m) : chef(m) || m.permissions.has(RECHT[a])));
const grundText = (s) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length >= 3 && t.length <= 300 ? t : null; };
const offen = (x, now = Date.now()) => !x.aufgehoben && (x.art === 'bann' || (x.art === 'timeout' && x.bis > now));

const link = (label, path, emoji) => (gesetzUrl('/') ? [new ActionRowBuilder().addComponents(linkKnopf(label, gesetzUrl(path), emoji))] : []);
const dm = (user, payload) => user.send(payload).then(() => true, () => false); // DMs geschlossen
const log = (guild, sections) => guild.channels.cache.get(state.channels.modLog)?.send(card({ sections })).catch((e) => console.error('[strafe] Protokoll:', e.message));

/** Rückgabe: Fehlertext oder { name, text, kase }. x: { person (ID), art, par, grund, minuten, loeschen (Tage), beweis, kanal } */
export async function strafe(m, x) {
  const art = String(x.art ?? ''), guild = m.guild;
  if (!Object.hasOwn(ART, art)) return 'Diese Maßnahme gibt es nicht.';
  if (!darfStrafen(m).includes(art)) return art === 'team' ? 'Team-Verwarnungen gibt nur die Leitung.' : `Dir fehlt auf Discord das Recht für „${ART[art]}“.`;
  if (!/^\d{17,20}$/.test(String(x.person ?? ''))) return 'Bitte wähl eine Person aus.';
  const ziel = await guild.members.fetch(x.person).catch(() => null), user = ziel?.user ?? (art === 'bann' ? await guild.client.users.fetch(x.person).catch(() => null) : null);
  if (!user) return 'Diese Person ist nicht auf dem Server.';
  if (user.bot || user.id === m.id || user.id === guild.ownerId) return 'Bei dieser Person geht das nicht.';
  if (ziel && !chef(m) && ziel.roles.highest.position >= m.roles.highest.position) return `${ziel.displayName} steht in der Hierarchie nicht unter dir.`;
  const imTeam = !!ziel && isTeam(ziel);
  if (art === 'team' && !imTeam) return `${ziel?.displayName ?? user.username} ist nicht im Team.`;
  if (imTeam && ['kick', 'bann'].includes(art) && !istLeitung(m)) return 'Jemanden aus dem Team kickt oder bannt nur die Leitung.';
  const paragraf = vorschrift(x.par, imTeam); if (!paragraf) return `Bitte wähl den Paragraphen aus der Liste.${imTeam ? '' : ' Für Mitglieder ohne Team-Rolle gelten nur die Regeln für alle.'}`;
  const grund = grundText(x.grund); if (!grund) return 'Bitte nenn den Grund (3 bis 300 Zeichen).';
  const name = ziel?.displayName ?? user.username, beweis = String(x.beweis ?? '').trim().slice(0, 1000);
  if (art === 'verwarnung') {
    const r = await warn(ziel, grund, m.displayName, m.id, 0, { ...(beweis ? { content: beweis } : {}), ...(x.kanal ? { channel: x.kanal } : {}) }, x.par);
    return { name, kase: state.caseSeq, text: `${name} verwarnt (${r.count}. gültige Verwarnung)${r.timeout ? `, dazu Timeout ${minutes(r.timeout)}` : ''}.` };
  }
  if (art === 'team') return { name, text: await teamStrafe(m, ziel, x.par, grund) };
  const min = Number(x.minuten);
  if (art === 'timeout' && !DAUER.some(([n]) => n === min)) return 'Bitte wähl die Dauer aus.';
  if (art === 'timeout' ? !ziel.moderatable : art === 'kick' ? !ziel.kickable : ziel && !ziel.bannable) return `${name} steht über dem Bot, das lässt Discord nicht zu.`;
  const kase = ++state.caseSeq, now = Date.now(), bis = art === 'timeout' ? now + min * 60_000 : null, audit = `Akte ${kase}, ${paragraf}: ${grund} (${m.user.username})`.slice(0, 500);
  // Erst die Nachricht: Nach Kick und Bann teilen sich Bot und Person keinen Server mehr
  const was = { timeout: `Du bist für **${minutes(min)}** stummgeschaltet.`, kick: 'Du wurdest vom Server entfernt. Du kannst mit einer Einladung zurückkommen.', bann: 'Du bist vom Server gebannt.' }[art];
  const nachricht = card({ sections: [`### ${em('urteil')} ${ART[art]} auf dem Ayvo-Server\n${em('paragraf')} **Verstoß gegen:** ${verweis(paragraf)}\n**Grund:** ${escapeMarkdown(grund)}\n\n${was}`],
    footer: art === 'timeout' ? 'Du hältst das für falsch? Reich einen Einspruch ein (Formular 1).' : `Du hältst das für falsch? Schreib an ${contactEmail()} und nenn die Aktennummer ${kase}.`, rows: art === 'timeout' ? link('Einspruch einlegen', '/einreichen', 'einspruch') : [] });
  let erreicht = art === 'timeout' ? null : await dm(user, nachricht);
  try {
    if (art === 'timeout') await ziel.timeout(min * 60_000, audit);
    else if (art === 'kick') await ziel.kick(audit);
    else await guild.members.ban(user.id, { reason: audit, deleteMessageSeconds: Math.min(7, Math.max(0, Math.round(Number(x.loeschen) || 0))) * 86_400 });
  } catch (e) { console.error('[strafe]', e.message); return `Discord hat das abgelehnt: ${e.message}`; }
  erreicht ??= await dm(user, nachricht);
  (state.massnahmen[user.id] ??= []).push({ case: kase, art, at: now, bis, grund, paragraf, by: m.id, byName: m.displayName, name, tag: user.username, ...(beweis ? { beweis } : {}) });
  save();
  await log(guild, [`### ${em('polizei')} Akte #${kase} · ${ART[art]}${bis ? ` ${minutes(min)}` : ''}\n<@${user.id}> (@${user.username}) · ${escapeMarkdown(grund)}\n${em('paragraf')} **Verstoß gegen:** ${verweis(paragraf)}\nvon ${escapeMarkdown(m.displayName)}${beweis ? `\n>>> ${beweis.slice(0, 500)}` : ''}`]);
  return { name, kase, text: `${name}: ${ART[art]}${bis ? ` für ${minutes(min)}` : ''}, ${paragraf}, Akte ${kase}.${erreicht ? '' : ' Die Person hat Direktnachrichten zu und wurde nicht benachrichtigt.'}` };
}

/** Timeout oder Bann aufheben. Rückgabe: Fehlertext oder { name, text }. */
export async function hebeAuf(m, id, art, warum) {
  if (!['timeout', 'bann'].includes(art)) return 'Aufheben lassen sich nur Timeout und Bann.';
  if (!darfStrafen(m).includes(art)) return `Dir fehlt auf Discord das Recht für „${ART[art]}“.`;
  if (!/^\d{17,20}$/.test(String(id ?? ''))) return 'Bitte wähl eine Person aus.';
  if (id === m.id) return 'In eigener Sache geht das nicht.';
  const grund = grundText(warum); if (!grund) return 'Bitte nenn den Grund (3 bis 300 Zeichen).';
  const guild = m.guild, audit = `Aufgehoben von ${m.user.username}: ${grund}`.slice(0, 500), eintrag = (state.massnahmen[id] ?? []).findLast((x) => x.art === art && offen(x));
  let name = eintrag?.name ?? id;
  if (art === 'timeout') {
    const ziel = await guild.members.fetch(id).catch(() => null); if (!ziel) return 'Diese Person ist nicht auf dem Server.';
    name = ziel.displayName;
    if (!ziel.isCommunicationDisabled()) return `${name} hat gerade keinen Timeout.`;
    if (!chef(m) && ziel.roles.highest.position >= m.roles.highest.position) return `${name} steht in der Hierarchie nicht unter dir.`;
    try { await ziel.timeout(null, audit); } catch (e) { return `Discord hat das abgelehnt: ${e.message}`; }
    await dm(ziel.user, card({ sections: [`### ${em('erfolg')} Dein Timeout ist aufgehoben\n**Grund:** ${escapeMarkdown(grund)}`] }));
  } else {
    const ban = await guild.bans.fetch(id).catch(() => null); if (!ban) return 'Diese Person ist nicht gebannt.';
    name = ban.user.username;
    try { await guild.bans.remove(id, audit); } catch (e) { return `Discord hat das abgelehnt: ${e.message}`; }
  }
  if (eintrag) { eintrag.aufgehoben = { at: Date.now(), byName: m.displayName, grund }; save(); }
  await log(guild, [`### ${em('erfolg')} ${ART[art]} aufgehoben${eintrag ? ` · Akte #${eintrag.case}` : ''}\n<@${id}> · ${escapeMarkdown(grund)}\nvon ${escapeMarkdown(m.displayName)}`]);
  return { name, text: `${ART[art]} von ${name} aufgehoben.` };
}

/** Einträge einer Person für Strafen-Seite und Register. mitWer: mit Namen der Moderation. */
export const massnahmenVon = (id, mitWer, now = Date.now()) => (state.massnahmen[id] ?? []).map((x) => ({ art: ART[x.art], schluessel: x.art, akte: x.case, at: x.at, bis: x.bis, aktiv: offen(x, now), paragraf: x.paragraf, grund: x.grund, aufgehoben: x.aufgehoben ? { at: x.aufgehoben.at, grund: x.aufgehoben.grund } : null, ...(mitWer ? { von: x.byName, beweis: x.beweis ?? '' } : {}) })).reverse();

// ---------- Befehle: /timeout, /kick, /bann, /timeout-aufheben, /entbannen, /nachrichten-löschen ----------
export const STRAF_BEFEHLE = ['timeout', 'kick', 'bann', 'timeout-aufheben', 'entbannen', 'nachrichten-löschen'];
export async function strafCommand(i) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const o = i.options, sag = (r) => i.editReply({ content: typeof r === 'string' ? `${em('fehler')} ${r}` : `${em('erfolg')} ${r.text}`, allowedMentions: { parse: [] } });
  if (i.commandName === 'entbannen') return sag(await hebeAuf(i.member, o.getString('person').match(/\d{17,20}/)?.[0], 'bann', o.getString('grund')));
  if (i.commandName === 'timeout-aufheben') return sag(await hebeAuf(i.member, o.getUser('person').id, 'timeout', o.getString('grund')));
  if (i.commandName === 'nachrichten-löschen') return sag(await raeume(i));
  return sag(await strafe(i.member, { art: i.commandName, person: o.getUser('person').id, par: o.getString('paragraf'), grund: o.getString('grund'), minuten: o.getInteger('dauer'), loeschen: o.getInteger('nachrichten'), beweis: o.getString('beweis') }));
}
async function raeume(i) {
  const anzahl = i.options.getInteger('anzahl'), person = i.options.getUser('person'), par = i.options.getString('paragraf'), paragraf = vorschrift(par, true), grund = grundText(i.options.getString('grund'));
  if (!chef(i.member) && !i.channel.permissionsFor(i.member).has(P.ManageMessages)) return 'Dir fehlt hier das Recht „Nachrichten verwalten“.';
  if (!paragraf) return 'Bitte wähl den Paragraphen aus der Liste.';
  if (!grund) return 'Bitte nenn den Grund (3 bis 300 Zeichen).';
  const alle = [...(await i.channel.messages.fetch({ limit: 100 })).values()].filter((x) => !x.pinned && (!person || x.author.id === person.id) && Date.now() - x.createdTimestamp < 14 * 86_400_000).slice(0, anzahl);
  if (!alle.length) return 'Hier gibt es keine passenden Nachrichten aus den letzten 14 Tagen.';
  let weg; try { weg = (await i.channel.bulkDelete(alle, true)).size; } catch (e) { return `Discord hat das abgelehnt: ${e.message}`; }
  await log(i.guild, [`### ${em('polizei')} ${weg} ${weg === 1 ? 'Nachricht' : 'Nachrichten'} gelöscht\n<#${i.channelId}>${person ? `, nur von <@${person.id}>` : ''} · ${escapeMarkdown(grund)}\n${em('paragraf')} **Grundlage:** ${verweis(paragraf)}\nvon ${escapeMarkdown(i.member.displayName)}`]);
  return { text: `${weg} ${weg === 1 ? 'Nachricht' : 'Nachrichten'} gelöscht.` };
}
/** Gebannte Personen als Auswahl, für alles andere die Paragraphen (automod.js). */
export async function bannAutocomplete(i) {
  const q = String(i.options.getFocused()).toLowerCase(), alle = await i.guild.bans.fetch({ limit: 1000 }).catch(() => null);
  await i.respond([...(alle?.values() ?? [])].filter((b) => `${b.user.username} ${b.user.id}`.toLowerCase().includes(q)).slice(0, 25).map((b) => ({ name: `${b.user.username} (${b.user.id})`, value: b.user.id })));
}

// ---------- Website ----------
/** GET: was darf ich, wen und welche Paragraphen. POST: aussprechen oder aufheben. Rückgabe: [Status, Daten]. */
export async function strafeApi(m, method, path, body, members) {
  const darf = darfStrafen(m);
  if (!isTeam(m) && !istLeitung(m) || !darf.length) return [403, { error: 'Strafen sprechen nur Moderation und Leitung aus.' }];
  if (method === 'GET') return [200, { arten: darf.map((a) => ({ key: a, name: ART[a] })), dauer: DAUER.map(([min, name]) => ({ min, name })), alle: vorschriften('', false, 200), team: vorschriften('', true, 200),
    personen: members.filter((x) => !x.user.bot && x.id !== m.id).map((x) => ({ id: x.id, name: x.displayName, tag: x.user.username, avatar: x.displayAvatarURL({ size: 64 }), team: isTeam(x) })) }];
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  const r = path.endsWith('/aufheben') ? await hebeAuf(m, String(body?.person ?? ''), body?.art, body?.grund) : await strafe(m, { ...body, kanal: undefined });
  return typeof r === 'string' ? [400, { error: r }] : [200, r];
}
