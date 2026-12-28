// Aktivitäts-Check fürs Team: montags um 00:02 Uhr (deutsche Zeit) fragt der Bot in #team-news, wer noch dabei ist.
// Tage, Uhrzeit und Frist stellt die Leitung mit /aktivcheck ein, der Standard steht in config.js (ACTIVITY).
// 3 Tage Zeit für den Knopf. Einmal verpasst: DM. Zweimal in Folge verpasst: alle Team-Rollen weg. Wer sich meldet, fängt wieder bei null an.
// Wer mit /abwesend abgemeldet ist, wird nicht gefragt; wer sich währenddessen abmeldet, fällt aus dem laufenden Check heraus.
import { ActionRowBuilder, ButtonStyle, PermissionFlagsBits } from 'discord.js';
import { ACTIVITY, MANAGER_ID, OWNER_ID } from './config.js';
import { awayNow } from './away.js';
import { parseMeeting } from './extras.js';
import { announceLeave, leaveTeam, teamRolesOf } from './team.js';
import { button, card, em, ephemeral, save, state } from './ui.js';

const DAY = 86_400_000;
const WEEK = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const LATE = 10 * 60_000; // Frist um mehr als das verpasst: der Bot war aus, der Knopf ging also nicht
const store = () => (state.activity ??= { last: null, open: {}, missed: {} });
const berlin = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).split(' '); // ['YYYY-MM-DD', 'HH:MM:SS']
/** Eingestellter Plan: { days: Wochentage, time: 'HH:MM', limit: Frist in Tagen }. */
const plan = () => ({ ...ACTIVITY.plan, ...store().plan });
const daysText = (n) => (n === 1 ? '1 Tag' : `${n} Tage`);
const planText = (p) => `Jeden ${p.days.map((d) => WEEK[d]).join(' und ')} um ${p.time} Uhr, Frist ${daysText(p.limit)}`;
const weekday = (key) => new Date(`${key}T12:00:00Z`).getUTCDay(); // 0 = Sonntag
const ts = (ms, f) => `<t:${Math.floor(ms / 1000)}:${f}>`;
const names = (ids) => ids.slice(0, 100).map((id) => `<@${id}>`).join(' ');

/** Wer sich melden muss: Teammitglieder ohne Inhaber, Founder, Co-Founder und Discord Manager, die der Bot nie entfernt. */
const mustAnswer = (m) => !m.user.bot && ![OWNER_ID, MANAGER_ID].includes(m.id) && teamRolesOf(m).length > 0 &&
  !['founder', 'coFounder', 'manager'].some((k) => m.roles.cache.has(state.roles[k]));

function view(c) {
  const count = `${c.done.length} von ${c.done.length + c.expected.length} haben sich gemeldet`;
  if (c.closing) return card({ sections: [`### ${em('erfolg')} Aktivitäts-Check beendet\n${c.result ?? 'Die Frist ist vorbei.'}`] });
  return card({
    sections: [
      `### ${em('kalender')} Aktivitäts-Check: Bist du noch dabei?\nDrück bis **${ts(c.until, 'F')}** (${ts(c.until, 'R')}) auf den Knopf.`,
      'Einmal verpasst: Du bekommst eine DM. Zweimal hintereinander verpasst: Du verlierst deine Team-Rollen.\nKeine Zeit? Melde dich mit `/abwesend` ab, dann zählt der Check für dich nicht.',
      c.expected.length ? `**Noch offen:** ${names(c.expected)}` : `${em('erfolg')} Alle haben sich gemeldet.`,
    ],
    footer: count,
    rows: [new ActionRowBuilder().addComponents(button(`activity:ok:${c.id}`, 'Ich bin aktiv', 'erfolg', ButtonStyle.Success))],
    mentions: { users: c.expected.slice(0, 100) },
  });
}

const news = (guild) => guild.channels.cache.get(state.channels.teamNews);
const linkOf = (guild, c) => `https://discord.com/channels/${guild.id}/${state.channels.teamNews}/${c.msg}`;
const refresh = async (guild, c) => (await news(guild).messages.fetch(c.msg)).edit(view(c));

/** Neuen Check posten. Scheitert etwas, wirft es, und der nächste Durchlauf versucht es noch einmal. */
async function post(guild, now, day) {
  const s = store();
  const team = [...(await guild.members.list({ limit: 1000 })).values()].filter(mustAnswer); // shortcut: wie syncTeam höchstens 1000 Mitglieder
  const ids = new Set(team.map((m) => m.id));
  for (const id of Object.keys(s.missed)) if (!ids.has(id)) delete s.missed[id]; // nicht mehr im Team
  const { limit } = plan();
  const c = { id: day, at: now, limit, until: now + limit * DAY, expected: [...ids].filter((id) => !awayNow(id, now)), done: [], dm: [], kick: [], fail: [] };
  if (c.expected.length) {
    const channel = news(guild);
    if (!channel) throw new Error('#team-news fehlt, bitte /server update ausführen');
    c.msg = (await channel.send(view(c))).id;
    s.open[c.id] = c;
  }
  s.last = day;
  save();
}

/** Eine Person hat die Frist verpasst: erst DM, beim zweiten Mal in Folge raus aus dem Team. */
async function missed(guild, c, id) {
  const s = store();
  const member = await guild.members.fetch({ user: id, force: true }).catch((e) => { if (e.code === 10007) return null; throw e; });
  c.expected.shift(); // Abhaken und Zählen landen zusammen in state: ein Absturz danach zählt niemanden doppelt
  if (!member || !mustAnswer(member)) { delete s.missed[id]; return save(); }
  const n = (s.missed[id] ?? 0) + 1;
  if (n < ACTIVITY.misses) {
    s.missed[id] = n;
    save();
    const next = Object.values(s.open).find((o) => !o.closing && o.expected.includes(id));
    const ok = await member.send(card({ sections: [
      `### ${em('warnung')} Du hast den Aktivitäts-Check verpasst\nBeim Check vom ${ts(c.at, 'D')} kam innerhalb der Frist (${daysText(c.limit)}) nichts von dir. ` +
      '**Verpasst du auch den nächsten, verlierst du deine Team-Rollen.**\n' +
      (next ? `Der nächste läuft schon bis **${ts(next.until, 'F')}**: [hier melden](${linkOf(guild, next)})` : `Der nächste kommt in <#${state.channels.teamNews}>.`) +
      '\nKeine Zeit? Melde dich auf dem Server mit `/abwesend` ab.',
    ] })).then(() => true, () => false);
    c.dm.push([id, ok]);
    return;
  }
  save();
  const res = await leaveTeam(guild.members.me, member).catch((e) => e.message);
  if (typeof res === 'string') { c.fail.push([id, res]); return; } // Zähler bleibt, beim nächsten Verpassen versucht der Bot es wieder
  delete s.missed[id];
  c.kick.push(id);
  save();
  await announceLeave(guild, member, res.names, guild.members.me.displayName, 'Zweimal nicht auf den Aktivitäts-Check gemeldet').catch(console.error);
  await member.send(card({ sections: [
    `### ${em('info')} Du bist nicht mehr im Ayvo Team\nDu hast dich bei zwei Aktivitäts-Checks hintereinander nicht gemeldet, deshalb hat der Bot deine Team-Rollen entfernt. ` +
    'Auf dem Server bleibst du Mitglied. War das ein Versehen, melde dich bitte bei der Leitung.',
  ] })).catch(() => {});
}

/** Frist vorbei: Knopf weg, dann alle Offenen durchgehen. Der Stand liegt in state, nach einem Neustart geht es an derselben Stelle weiter. */
async function finish(guild, c) {
  const s = store();
  if (!c.closing) {
    c.result = `${c.done.length} von ${c.done.length + c.expected.length} haben sich gemeldet.`;
    c.closing = true;
    save();
    const gone = await refresh(guild, c).then(() => false, (e) => { if (e.code === 10008) return true; console.error('[aktivcheck]', e.message); return false; });
    if (gone) { // Nachricht gelöscht: niemand konnte sich melden, also zählt der Check nicht
      delete s.open[c.id];
      save();
      return;
    }
  }
  while (c.expected.length) await missed(guild, c, c.expected[0]);
  delete s.open[c.id];
  save();
  const lines = [
    c.dm.length && `**Zum ersten Mal verpasst, DM geschickt:** ${c.dm.map(([id, ok]) => `<@${id}>${ok ? '' : ' (DM kam nicht an, bitte selbst ansprechen)'}`).join(', ')}`,
    c.kick.length && `**Zum zweiten Mal verpasst, aus dem Team entfernt:** ${names(c.kick)}`,
    c.fail.length && `**Sollte entfernt werden, ging aber nicht:** ${c.fail.map(([id, why]) => `<@${id}> (${why})`).join(', ')}`,
  ].filter(Boolean);
  await guild.channels.cache.get(state.channels.leadChat)?.send(card({
    sections: [`### ${em('kalender')} Aktivitäts-Check vom ${ts(c.at, 'D')}\n${c.result}${lines.length ? `\n\n${lines.join('\n')}` : ''}`],
  })).catch(console.error);
}

/** Nach Start oder Änderung: Ein Termin, der heute schon vorbei ist, wird nicht nachgeholt. */
function skipPast(now) {
  const s = store();
  const [day, time] = berlin(now);
  s.last = s.open[day] || time >= plan().time ? day : '-';
  save();
}

/** Nächster Termin als Zeitpunkt. */
function nextAt(now) {
  const p = plan();
  for (let n = 0; n <= 7; n++) {
    const day = new Date(Date.parse(`${berlin(now)[0]}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10); // über Mittag, damit die Zeitumstellung keinen Tag schluckt
    const at = parseMeeting(day.split('-').reverse().join('.'), p.time, new Date(now));
    if (at > now && day !== store().last && p.days.includes(weekday(day))) return at;
  }
  return null;
}

/** "Mo, Do", "montag und freitag" -> [1, 5], sonst null. */
export function parseDays(text) {
  const words = String(text).toLowerCase().split(/[^a-zäöü]+/).filter((w) => w && w !== 'und');
  const days = words.map((w) => (w.length < 2 ? -1 : WEEK.findIndex((d) => d.toLowerCase().startsWith(w.replace(/s$/, '')))));
  return days.length && !days.includes(-1) ? [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : null; // Montag zuerst
}

/** /aktivcheck [tage] [uhrzeit] [frist]: ansehen und ändern. Laufende Checks behalten ihre Frist. */
export async function activityCommand(i, now = Date.now()) {
  if (!i.member.permissions.has(PermissionFlagsBits.ManageRoles)) return i.reply(ephemeral(`${em('schloss')} Den Aktivitäts-Check stellt nur die Leitung ein.`));
  const [days, time, limit] = [i.options.getString('tage'), i.options.getString('uhrzeit'), i.options.getInteger('frist')];
  const p = plan();
  if (days) {
    p.days = parseDays(days);
    if (!p.days) return i.reply(ephemeral(`${em('fehler')} Tage nicht lesbar. Beispiel: tage:Montag oder tage:Mo, Do`));
  }
  if (time) {
    const at = parseMeeting('01.01.2027', time);
    if (!at) return i.reply(ephemeral(`${em('fehler')} Uhrzeit nicht lesbar. Beispiel: uhrzeit:00:02`));
    p.time = berlin(at)[1].slice(0, 5);
  }
  if (limit) p.limit = limit;
  const changed = !!(days || time || limit);
  if (changed) { store().plan = p; skipPast(now); }
  const next = nextAt(now);
  return i.reply(ephemeral(`${em(changed ? 'erfolg' : 'kalender')} **Aktivitäts-Check${changed ? ' gespeichert' : ''}:** ${planText(p)}.` +
    (next ? `\nNächster Check: ${ts(next, 'F')}` : '') + (changed ? '' : '\nÄndern mit `tage:`, `uhrzeit:` und `frist:`.')));
}

let busy = false;
/** Alle 30 Sekunden: Abgemeldete herausnehmen, abgelaufene Checks auswerten, an Check-Tagen den neuen posten. */
export async function activityTick(guild, now = Date.now()) {
  if (busy) return;
  busy = true;
  try {
    const s = store();
    const [day, time] = berlin(now);
    const p = plan();
    if (!s.last) skipPast(now); // erster Start: ist die Uhrzeit heute schon vorbei, geht es erst am nächsten Check-Tag los
    for (const c of Object.values(s.open)) {
      if (!c.closing) {
        const stay = c.expected.filter((id) => !awayNow(id, now));
        const late = now - c.until > LATE;
        if (late) c.until = now + DAY; // Bot war zur Frist aus: ein Tag Aufschub statt ungerechter Rauswürfe
        if (late || stay.length < c.expected.length) {
          c.expected = stay;
          save();
          await refresh(guild, c).catch((e) => console.error('[aktivcheck]', e.message));
        }
      }
      if (c.closing || now >= c.until) await finish(guild, c);
    }
    if (day !== s.last && p.days.includes(weekday(day)) && time >= p.time) await post(guild, now, day);
  } finally { busy = false; }
}

/** Knopf „Ich bin aktiv“. Zählt für alle laufenden Checks, falls sie sich bei mehreren Check-Tagen überschneiden. */
export async function activityButton(i, id) {
  const s = store();
  const c = s.open[id];
  if (!c || c.closing) return i.reply(ephemeral(`${em('info')} Dieser Check ist schon vorbei.`));
  const mine = Object.values(s.open).filter((o) => !o.closing && o.expected.includes(i.user.id));
  if (!mine.length) {
    return i.reply(ephemeral(c.done.includes(i.user.id) ? `${em('erfolg')} Du hast dich schon gemeldet, alles gut.`
      : `${em('info')} Bei diesem Check musst du nichts tun. Er gilt nur für Teammitglieder, die gerade gefragt sind.`));
  }
  for (const o of mine) { o.expected = o.expected.filter((x) => x !== i.user.id); o.done.push(i.user.id); }
  delete s.missed[i.user.id];
  save();
  await i.update(view(c));
  for (const o of mine) if (o !== c) await refresh(i.guild, o).catch((e) => console.error('[aktivcheck]', e.message));
  return i.followUp(ephemeral(`${em('erfolg')} Danke, du bist als aktiv eingetragen.`));
}

export function startActivity(guild) {
  const run = () => activityTick(guild).catch((e) => console.error('[aktivcheck]', e.message));
  run();
  setInterval(run, 30_000).unref();
}
