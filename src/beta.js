// Beta-Bewerbung: Panel in #beta-bewerbung mit Button und kurzem Formular. Die Anfrage landet in #team-beta-anfragen,
// Lead Developer oder die Leitung (Rollen verwalten) nehmen an (Rolle Beta-Tester), setzen auf die Warteliste oder lehnen ab,
// in Discord oder im Team-Panel unter „Beta“. Begrenzte Plätze: Sind alle belegt, kommt man auf die Warteliste. Die Person bekommt jedes Mal eine DM.
import { randomInt } from 'node:crypto';
import { ActionRowBuilder, ButtonStyle, ModalBuilder, PermissionFlagsBits, TextInputStyle, escapeMarkdown } from 'discord.js';
import { APPLY_COOLDOWN_DAYS } from './config.js';
import { signedNda } from './nda.js';
import { button, card, em, ephemeral, save, state, webUrl } from './ui.js';

// userId -> { at, status: 'offen'|'warteliste'|'angenommen'|'abgelehnt', name, setup, why, time, msg, waitAt, decidedAt, by, reason }
state.betaApps ??= {};
state.betaSlots ??= 0; // Plätze in der Beta, 0 = unbegrenzt
const STATUS = { offen: 'Offen', warteliste: 'Warteliste', ausgelost: 'Ausgelost', angenommen: 'Angenommen', abgelehnt: 'Abgelehnt' };

export const canDecideBeta = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles) || m.roles.cache.has(state.roles.devLead);

export const betaPanel = () => card({
  sections: [
    `## ${em('beta')} Beta-Tester werden\nTeste neue Ayvo-Versionen, bevor sie für alle erscheinen, und hilf mit deinem Feedback, sie besser zu machen.`,
    '**Was du mitbringst**\n- Home Assistant läuft bei dir\n- Lust, Neues auszuprobieren und Fehler zu melden\n' +
    '- Feedback in #beta-feedback, immer mit Angabe der Version\n\n' +
    `Bewirb dich mit dem Button. Das Team meldet sich per Direktnachricht. Die Plätze sind begrenzt, ist alles voll, kommst du auf die Warteliste. Nach einer Absage kannst du dich nach ${APPLY_COOLDOWN_DAYS} Tagen erneut bewerben.`,
  ],
  rows: [new ActionRowBuilder().addComponents(button('beta:apply', 'Bewerben', 'beta', ButtonStyle.Primary))],
});

/** Platz auf der Warteliste (1 = als Nächstes dran) oder 0. */
export function waitPos(userId) {
  const list = Object.entries(state.betaApps).filter(([, b]) => b.status === 'warteliste').sort(([, a], [, b]) => (a.waitAt ?? a.at) - (b.waitAt ?? b.at));
  return list.findIndex(([id]) => id === userId) + 1;
}

/** Stand der eigenen Bewerbung in einem Satz (Bewerben-Knopf und Beta-Portal), oder null. */
export function betaStatusText(userId) {
  const b = state.betaApps[userId];
  if (b?.status === 'offen') return 'Deine Beta-Bewerbung liegt beim Team. Du bekommst eine Direktnachricht, sobald entschieden ist.';
  if (b?.status === 'ausgelost') return `Du wurdest für die Beta ausgelost. Zum Freischalten musst du noch die Geheimhaltungsvereinbarung bestätigen: ${webUrl('/nda') ?? 'siehe Direktnachricht'}`;
  if (b?.status === 'warteliste') return `Du stehst auf der Warteliste für die Beta, auf Platz ${waitPos(userId)}. Sobald ein Platz frei wird, meldet sich das Team per Direktnachricht.`;
  const next = b?.status === 'abgelehnt' ? b.decidedAt + APPLY_COOLDOWN_DAYS * 86_400_000 : 0;
  if (next > Date.now()) return `Deine Beta-Bewerbung wurde diesmal abgelehnt. Ab ${new Date(next).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })} kannst du dich in #beta-bewerbung erneut bewerben.`;
  return null;
}

/** Grund, warum jemand sich gerade nicht bewerben kann, oder null. */
function blocked(member) {
  if (member.roles.cache.has(state.roles.beta)) return 'Du bist schon Beta-Tester.';
  return betaStatusText(member.id);
}

/** Belegte Plätze: alle mit der Rolle Beta-Tester. */
async function testerCount(guild) {
  // shortcut: lädt höchstens 1000 Mitglieder in den Speicher (wie allMembers in web.js), bei größeren Servern weiterblättern.
  await guild.members.list({ limit: 1000 }).catch(() => null);
  return guild.roles.cache.get(state.roles.beta)?.members.size ?? 0;
}

/** Annehmen ('accept'), auf die Warteliste ('wait') oder ablehnen ('decline'). Sind alle Plätze belegt, wird aus Annehmen die Warteliste.
 *  Gibt einen Fehlertext zurück oder { status, sent } (sent: ob die DM ankam). */
export async function decideBeta(guild, userId, action, reason, by) {
  const b = state.betaApps[userId];
  if (!b || !['offen', 'warteliste', 'ausgelost'].includes(b.status)) return 'Darüber ist schon entschieden.';
  if (!['accept', 'wait', 'decline'].includes(action)) return 'Unbekannte Aktion.';
  if (b.status === 'ausgelost' && action !== 'decline') return 'Die Person muss erst die Geheimhaltungsvereinbarung bestätigen. Dann wird sie von selbst freigeschaltet.';
  reason = String(reason ?? '').trim().slice(0, 500);
  const member = await guild.members.fetch(userId).catch(() => null);
  if (action !== 'decline' && !member) return 'Die Person ist nicht mehr auf dem Server.';
  if (action === 'accept' && state.betaSlots > 0 && (await testerCount(guild)) >= state.betaSlots) {
    if (b.status === 'warteliste') return `Alle ${state.betaSlots} Plätze sind belegt. Erst einen Platz frei machen oder mehr Plätze einstellen.`;
    action = 'wait';
  }
  if (action === 'wait' && b.status === 'warteliste') return 'Die Person steht schon auf der Warteliste.';
  if (action === 'accept') await member.roles.add(state.roles.beta, `Beta-Bewerbung angenommen von ${by.username}`);
  const status = { accept: 'angenommen', wait: 'warteliste', decline: 'abgelehnt' }[action];
  Object.assign(b, { status, by: by.id, reason }, action === 'wait' ? { waitAt: Date.now() } : { decidedAt: Date.now() });
  save();
  const why = reason ? `\n\n**Hinweis vom Team:** ${reason}` : '';
  const portal = process.env.BETA_URL?.trim() || webUrl('/beta');
  const dm = {
    accept: `${em('erfolg')} Willkommen im Beta-Team von Ayvo! So geht es weiter:\n- In #beta-infos stehen die Beta-Versionen und wie du sie installierst\n` +
      `- Fehler und Ideen meldest du ${portal ? `im Beta-Portal: ${portal}` : 'in #beta-feedback'}, immer mit Angabe der Version${why}`,
    wait: `${em('info')} Danke für deine Beta-Bewerbung bei Ayvo! Gerade sind alle Plätze in der Beta belegt. Du stehst auf der Warteliste, auf Platz ${waitPos(userId)}. ` +
      `Sobald ein Platz frei wird, bekommst du hier Bescheid. Du musst nichts weiter tun.${why}`,
    decline: `${em('info')} Danke für deine Beta-Bewerbung bei Ayvo. Diesmal hat es leider nicht gepasst. Du kannst dich in ${APPLY_COOLDOWN_DAYS} Tagen in #beta-bewerbung erneut bewerben.${why}`,
  }[action];
  const sent = await member?.send(dm).then(() => true).catch(() => false);
  return { status, sent: !!sent };
}

const ndaLink = () => webUrl('/nda');

/** Lostopf: offene Bewerbungen und die Warteliste. Zieht count Personen zufällig (kryptografisch), setzt sie auf „ausgelost“ und schreibt ihnen.
 *  Freigeschaltet werden sie erst, wenn sie die Geheimhaltungsvereinbarung bestätigt haben. Gibt einen Fehlertext oder { drawn, pool } zurück. */
export async function drawBeta(guild, count, by) {
  let n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > 500) return 'Anzahl: eine ganze Zahl von 1 bis 500.';
  if (!ndaLink()) return 'Die Website ist nicht eingerichtet (PUBLIC_URL, DISCORD_CLIENT_SECRET). Ohne sie können die Gewinner die Vereinbarung nicht bestätigen.';
  if (state.betaSlots > 0) {
    const reserved = Object.values(state.betaApps).filter((b) => b.status === 'ausgelost').length;
    const free = state.betaSlots - (await testerCount(guild)) - reserved;
    if (free <= 0) return `Alle ${state.betaSlots} Plätze sind belegt oder schon an Ausgeloste vergeben.`;
    n = Math.min(n, free);
  }
  const pool = [];
  for (const [id, b] of Object.entries(state.betaApps)) {
    if (!['offen', 'warteliste'].includes(b.status)) continue;
    const m = await guild.members.fetch(id).catch(() => null);
    if (m && !m.roles.cache.has(state.roles.beta)) pool.push(m);
  }
  if (!pool.length) return 'Im Lostopf ist niemand: keine offenen Bewerbungen oder Warteliste (oder alle schon Tester).';
  for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const drawn = [];
  for (const m of pool.slice(0, n)) {
    Object.assign(state.betaApps[m.id], { status: 'ausgelost', drawnAt: Date.now(), by: by.id });
    save();
    const sent = await m.send(`${em('erfolg')} Du wurdest für die Ayvo-Beta ausgelost! Bevor wir dich freischalten, bestätige bitte die Geheimhaltungsvereinbarung, damit nichts vorab nach außen gelangt:\n${ndaLink()}\nDas dauert zwei Minuten. Danach bekommst du Bescheid und kannst loslegen.`).then(() => true).catch(() => false);
    await refreshCard(guild, m.id);
    drawn.push({ id: m.id, name: m.displayName, sent });
  }
  return { drawn, pool: pool.length };
}

/** Erinnerung an eine ausgeloste Person, die noch nicht bestätigt hat. */
export async function remindNda(guild, userId) {
  const b = state.betaApps[userId];
  if (b?.status !== 'ausgelost') return 'Die Person ist nicht ausgelost.';
  if (signedNda(userId)) return 'Die Person hat die Vereinbarung schon bestätigt.';
  const m = await guild.members.fetch(userId).catch(() => null);
  const sent = await m?.send(`${em('info')} Erinnerung: Du wurdest für die Ayvo-Beta ausgelost. Bitte bestätige noch die Geheimhaltungsvereinbarung, dann schalten wir dich frei: ${ndaLink()}`).then(() => true).catch(() => false);
  return sent ? null : 'Die Direktnachricht kam nicht an (DMs geschlossen).';
}

/** Nach der Bestätigung der Vereinbarung: Rolle Beta-Tester vergeben, Bewerbung auf „angenommen“, Bescheid per Nachricht. */
export async function ndaSigned(guild, userId) {
  const b = state.betaApps[userId];
  if (b?.status !== 'ausgelost') return;
  const m = await guild.members.fetch(userId).catch(() => null);
  if (!m) return;
  await m.roles.add(state.roles.beta, 'Beta-Auslosung: Geheimhaltungsvereinbarung bestätigt').catch(console.error);
  Object.assign(b, { status: 'angenommen', decidedAt: Date.now() });
  save();
  const zugang = webUrl('/zugang');
  await m.send(`${em('erfolg')} Danke, deine Geheimhaltungsvereinbarung ist gespeichert. Du bist jetzt Beta-Tester bei Ayvo!${zugang ? `\nDeinen Demo-Zugangscode holst du hier: ${zugang}` : ''}\nBitte gib nichts weiter, was du in der Beta siehst.`).catch(() => {});
  await refreshCard(guild, userId);
}

export async function betaButton(i, action, userId) {
  if (action === 'apply') {
    const why = blocked(i.member);
    if (why) return i.reply(ephemeral(`${em('info')} ${why}`));
    return i.showModal(new ModalBuilder().setCustomId('beta:submit').setTitle('Beta-Tester werden').addLabelComponents(
      (l) => l.setLabel('Dein Setup').setDescription('Seit wann Home Assistant, welche Geräte (Handy, Tablet, Wanddisplay), Android oder iOS')
        .setTextInputComponent((x) => x.setCustomId('setup').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(500)),
      (l) => l.setLabel('Warum möchtest du testen?')
        .setTextInputComponent((x) => x.setCustomId('why').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(500)),
      (l) => l.setLabel('Wie oft kannst du testen?').setDescription('z.B. jeden Tag kurz, am Wochenende')
        .setTextInputComponent((x) => x.setCustomId('time').setStyle(TextInputStyle.Short).setMaxLength(100)),
    ));
  }
  // Annehmen oder Ablehnen in #team-beta-anfragen
  if (!canDecideBeta(i.member)) return i.reply(ephemeral(`${em('schloss')} Über Beta-Bewerbungen entscheiden Lead Developer und die Leitung.`));
  const r = await decideBeta(i.guild, userId, action, '', i.user);
  if (typeof r === 'string') return i.reply(ephemeral(`${em('info')} ${r}`));
  await i.update(view(userId, i.message.components[0].toJSON().components[0].content));
  const done = { angenommen: 'Angenommen, Rolle Beta-Tester vergeben.', warteliste: `Alle Plätze belegt, darum auf die Warteliste gesetzt (Platz ${waitPos(userId)}).`, abgelehnt: 'Abgelehnt.' }[r.status];
  return i.followUp(ephemeral(`${em('erfolg')} ${done}${r.sent ? '' : ' Die Direktnachricht kam nicht an (DMs geschlossen).'}`));
}

/** Karte in #team-beta-anfragen: oben die Angaben, unten Buttons (offen, Warteliste) oder die Entscheidung. */
function view(userId, head) {
  const b = state.betaApps[userId];
  const note = b.reason ? `\nGrund: ${escapeMarkdown(b.reason)}` : '';
  const buttons = new ActionRowBuilder().addComponents(
    button(`beta:accept:${userId}`, 'Annehmen', 'erfolg', ButtonStyle.Success),
    button(`beta:decline:${userId}`, 'Ablehnen', 'fehler', ButtonStyle.Danger));
  if (b.status === 'offen') return card({ sections: [head], rows: [buttons] });
  if (b.status === 'ausgelost') return card({ sections: [head, `${em('info')} **Ausgelost** <t:${Math.floor(b.drawnAt / 1000)}:R> · ${signedNda(userId) ? 'Geheimhaltungsvereinbarung bestätigt' : 'wartet auf die Geheimhaltungsvereinbarung'}\nDiscord-ID: \`${userId}\``], rows: [new ActionRowBuilder().addComponents(button(`beta:decline:${userId}`, 'Zurückziehen', 'fehler', ButtonStyle.Danger))] });
  if (b.status === 'warteliste') return card({ sections: [head, `${em('info')} **Warteliste** seit <t:${Math.floor(b.waitAt / 1000)}:R>, gesetzt von <@${b.by}>${note}`], rows: [buttons] });
  return card({ sections: [head, `${em(b.status === 'angenommen' ? 'erfolg' : 'fehler')} **${STATUS[b.status]}** von <@${b.by}> <t:${Math.floor(b.decidedAt / 1000)}:R>${note}`] });
}

/** Nach einer Entscheidung im Panel die Karte in #team-beta-anfragen nachziehen (nur Bewerbungen, die sich ihre Karte gemerkt haben). */
async function refreshCard(guild, userId) {
  const b = state.betaApps[userId];
  const msg = b?.msg && (await guild.channels.cache.get(state.channels.betaRequests)?.messages.fetch(b.msg).catch(() => null));
  if (msg) await msg.edit(view(userId, msg.components[0].toJSON().components[0].content)).catch(console.error);
}

export async function submitBeta(i) {
  const why = blocked(i.member);
  if (why) return i.reply(ephemeral(`${em('info')} ${why}`));
  const channel = i.guild.channels.cache.get(state.channels.betaRequests);
  if (!channel) return i.reply(ephemeral(`${em('info')} Beta-Bewerbungen sind gerade nicht möglich. Bitte versuche es später.`));
  const raw = (k) => i.fields.getTextInputValue(k).trim();
  const f = (k) => escapeMarkdown(raw(k));
  state.betaApps[i.user.id] = { at: Date.now(), status: 'offen', name: i.member.displayName, setup: raw('setup'), why: raw('why'), time: raw('time') };
  save();
  const head = `### ${em('beta')} Beta-Bewerbung von <@${i.user.id}>\n` +
    `Auf dem Server seit <t:${Math.floor(i.member.joinedTimestamp / 1000)}:D> · Discord-ID: \`${i.user.id}\`\n\n` +
    `**Setup**\n${f('setup')}\n\n**Warum testen**\n${f('why')}\n\n**Zeit**\n${f('time')}`;
  const msg = await channel.send(view(i.user.id, head));
  state.betaApps[i.user.id].msg = msg.id;
  save();
  return i.reply(ephemeral(`${em('erfolg')} Danke! Deine Bewerbung ist beim Team. Du bekommst eine Direktnachricht, sobald entschieden ist.`));
}

/** Team-Panel, Reiter „Beta“: GET Übersicht, POST { slots } oder { userId, action, reason }. Prüft die Rechte selbst. */
export async function betaTeamApi(method, body, guild, me) {
  let result = null;
  if (!canDecideBeta(me)) return [403, { error: 'Den Bereich Beta sehen nur Lead Developer und die Leitung.' }];
  if (method === 'POST') {
    if (body.slots !== undefined) {
      const n = Number(body.slots);
      if (!Number.isInteger(n) || n < 0 || n > 10_000) return [400, { error: 'Plätze: eine ganze Zahl ab 0 (0 = unbegrenzt).' }];
      state.betaSlots = n;
      save();
    } else if (body.action === 'draw') {
      result = await drawBeta(guild, body.count, me.user);
      if (typeof result === 'string') return [409, { error: result }];
    } else {
      const userId = String(body.userId ?? '');
      if (!/^\d{17,20}$/.test(userId)) return [400, { error: 'Ungültige Angaben.' }];
      if (body.action === 'remind') { const err = await remindNda(guild, userId); if (err) return [409, { error: err }]; result = { reminded: true }; }
      else result = await decideBeta(guild, userId, String(body.action), body.reason, me.user);
      if (typeof result === 'string') return [409, { error: result }];
      await refreshCard(guild, userId);
    }
  } else if (method !== 'GET') return [405, { error: 'Nicht erlaubt' }];
  const testers = await testerCount(guild);
  const name = (id) => guild.members.cache.get(id)?.displayName;
  const apps = Object.entries(state.betaApps).map(([id, b]) => ({
    id, status: b.status, at: b.at, name: name(id) ?? b.name ?? `ID ${id}`, avatar: guild.members.cache.get(id)?.displayAvatarURL({ size: 64 }) ?? null,
    setup: b.setup ?? null, why: b.why ?? null, time: b.time ?? null, reason: b.reason ?? '', byName: b.by ? name(b.by) ?? 'Team' : null,
    decidedAt: b.status === 'warteliste' ? b.waitAt : b.decidedAt ?? null, pos: b.status === 'warteliste' ? waitPos(id) : 0,
    nda: signedNda(id)?.at ?? null,
    url: b.msg ? `https://discord.com/channels/${guild.id}/${state.channels.betaRequests}/${b.msg}` : null,
  })).sort((a, b) => (a.pos || 1e9) - (b.pos || 1e9) || b.at - a.at);
  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, apps.filter((a) => a.status === k).length]));
  const reserved = apps.filter((a) => a.status === 'ausgelost').length;
  return [200, { slots: state.betaSlots, testers, reserved, pool: counts.offen + counts.warteliste, free: state.betaSlots ? Math.max(0, state.betaSlots - testers - reserved) : null, counts, labels: STATUS, apps, result }];
}
