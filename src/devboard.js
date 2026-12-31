// Entwickler-Dashboard im Team-Panel (/panel/entwicklung): Aufgaben, Status und wer woran arbeitet.
// Sehen: Entwicklung (Lead Developer, Developer, Dev Trainee) und alle mit "Rollen verwalten" (Founder, Discord Manager, Management).
// Anlegen für andere, zuweisen, löschen: Lead Developer und "Rollen verwalten". Developer tragen ein, woran sie selbst gerade arbeiten
// (Panel oder /woran), übernehmen Aufgaben und setzen den Status ihrer Aufgaben.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } from 'discord.js';
import { card, em, ephemeral, save, state, webUrl } from './ui.js';
import { granted } from './access.js';
import { TASK_AREAS } from './config.js';
import { REPORT_STATUS, betaReportUpdate, betaReportsForDev } from './betaportal.js';

state.tasks ??= {}; // Nummer -> { title, text, status, assignees: [id], by, byName, createdAt, updatedAt, priority, due, area, checks: [{ text, done }] }
state.taskCount ??= 0;
export const TASK_STATUS = ['open', 'doing', 'review', 'done'];
export const PRIORITIES = ['critical', 'high', 'medium', 'low'];
// Prüft die Zusatzfelder einer Aufgabe; Rückgabe Fehlertext oder null. Schreibt nur Felder, die im body stehen.
function applyExtras(t, body) {
  if (body.priority !== undefined) { if (!PRIORITIES.includes(body.priority)) return 'Unbekannte Priorität'; t.priority = body.priority; }
  if (body.due !== undefined) {
    const due = body.due ? String(body.due) : null;
    if (due && (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due)))) return 'Ungültiges Datum';
    t.due = due;
  }
  if (body.area !== undefined) t.area = String(body.area ?? '').trim().slice(0, 30);
  if (body.checks !== undefined) {
    if (!Array.isArray(body.checks) || body.checks.length > 50) return 'Höchstens 50 Unterpunkte';
    t.checks = body.checks.map((c) => ({ text: String(c?.text ?? '').trim().slice(0, 200), done: c?.done === true })).filter((c) => c.text);
  }
  return null;
}
const DEV = ['devLead', 'developer', 'devTrial'];
const has = (m, k) => !!state.roles[k] && m.roles.cache.has(state.roles[k]);
export const isDevLead = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles) || has(m, 'devLead');
export const canDev = (m) => isDevLead(m) || DEV.some((k) => has(m, k)) || granted(m, 'dev');

async function developers(guild) {
  const all = await guild.members.list({ limit: 1000 }).catch(() => guild.members.cache);
  return [...all.values()].filter((m) => !m.user.bot && DEV.some((k) => has(m, k)))
    .map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }), role: DEV.find((k) => has(m, k)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const view = async (guild, me) => ({
  tasks: Object.entries(state.tasks).map(([id, t]) => ({ id: Number(id), priority: 'medium', due: null, area: '', checks: [], ...t })).sort((a, b) => b.updatedAt - a.updatedAt),
  devs: await developers(guild), lead: isDevLead(me), me: me.id, name: me.displayName, areas: TASK_AREAS,
  beta: { reports: betaReportsForDev(), statuses: REPORT_STATUS },
  // Fürs Dashboard: letztes veröffentlichtes Update und anstehende Discord-Events (z.B. /besprechung)
  // Neueste Version: interne Team-Updates (nur #team-news) zählen nicht
  latest: state.changelogs?.find((c) => !(c.channels ?? []).every((n) => n.includes('team-news'))) ?? null,
  events: [...(await guild.scheduledEvents?.fetch().catch(() => null) ?? new Map()).values()]
    .map((e) => ({ name: e.name, start: e.scheduledStartTimestamp, url: e.url })).sort((a, b) => a.start - b.start).slice(0, 30),
});

async function announce(guild, n, ping) {
  const t = state.tasks[n];
  const channel = guild.channels.cache.get(state.channels.teamNews);
  if (!channel) return;
  const link = webUrl('/panel/entwicklung');
  const roles = ping ? DEV.map((k) => state.roles[k]).filter(Boolean) : [];
  await channel.send({
    ...card({
      sections: [`### ${em('einstellungen')} Neue Entwickler-Aufgabe #${n}\n**${t.title}**${t.text ? `\n${t.text}` : ''}\n\n` +
        (t.assignees.length ? `Zuständig: ${t.assignees.map((id) => `<@${id}>`).join(' ')}` : 'Noch niemand zuständig. Wer Zeit hat, übernimmt sie im Team-Panel.') +
        (roles.length ? `\n${roles.map((id) => `<@&${id}>`).join(' ')}` : '')],
      footer: `Angelegt von ${t.byName}`,
      rows: link ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Im Dashboard öffnen').setURL(link))] : [],
      mentions: { users: t.assignees, roles },
    }),
  }).catch(console.error);
}

/** Aufgabe ohne Panel anlegen (z.B. aus einem angenommenen Vorschlag). Rückgabe: Nummer. */
export function addTask({ title, text = '', priority = 'medium', area = '', checks = [], by = null, byName }) {
  const n = ++state.taskCount;
  const now = Date.now();
  state.tasks[n] = {
    title: String(title).replace(/\s+/g, ' ').trim().slice(0, 100), text: String(text).trim().slice(0, 1000), status: 'open', assignees: [], by, byName,
    createdAt: now, updatedAt: now, priority: PRIORITIES.includes(priority) ? priority : 'medium', due: null, area: String(area ?? '').trim().slice(0, 30), checks: (checks ?? []).slice(0, 50),
  };
  save();
  return n;
}

/** /api/dev: GET Übersicht, POST { action: create | update | delete }. Rückgabe [status, body]. */
export async function devApi(method, body, guild, me) {
  if (!canDev(me)) return [403, { error: 'Das Entwickler-Dashboard ist nur für die Entwicklung und die Leitung.' }];
  if (method === 'GET') return [200, await view(guild, me)];
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  const lead = isDevLead(me);
  const devIds = new Set((await developers(guild)).map((d) => d.id));
  const cleanAssignees = (list) => [...new Set((Array.isArray(list) ? list : []).map(String))].filter((id) => devIds.has(id)).slice(0, 10);
  const { action } = body;
  if (action === 'beta') { // Beta-Feedback bearbeiten: Entwicklung
    const err = betaReportUpdate(body, me);
    return err ? [400, { error: err }] : [200, await view(guild, me)];
  }

  if (action === 'create') {
    // Ohne Leitung (oder mit self): "Ich arbeite gerade an ...", nur für sich selbst und ohne Post in #team-news
    const self = !lead || body.self === true;
    if (self && !devIds.has(me.id)) return [403, { error: 'Eintragen, woran du arbeitest, können nur Entwickler.' }];
    const title = String(body.title ?? '').trim().replace(/\s+/g, ' ');
    const text = String(body.text ?? '').trim();
    if (!title || title.length > 100) return [400, { error: 'Bitte einen Titel angeben (höchstens 100 Zeichen).' }];
    if (text.length > 1000) return [400, { error: 'Beschreibung: höchstens 1000 Zeichen.' }];
    const n = ++state.taskCount;
    const now = Date.now();
    const assignees = self ? [me.id] : cleanAssignees(body.assignees);
    const task = { title, text, status: assignees.length ? 'doing' : 'open', assignees, assignedAt: Object.fromEntries(assignees.map((id) => [id, now])), by: me.id, byName: me.displayName, createdAt: now, updatedAt: now, priority: 'medium', due: null, area: '', checks: [] };
    const bad = applyExtras(task, body);
    if (bad) { state.taskCount--; return [400, { error: bad }]; }
    state.tasks[n] = task;
    save();
    if (!self) await announce(guild, n, body.ping === true);
    return [200, await view(guild, me)];
  }

  const t = state.tasks[body.id];
  if (!t) return [404, { error: 'Diese Aufgabe gibt es nicht mehr.' }];
  if (action === 'delete') {
    if (!lead) return [403, { error: 'Löschen dürfen nur Lead Developer und die Leitung.' }];
    delete state.tasks[body.id];
    save();
    return [200, await view(guild, me)];
  }
  if (action !== 'update') return [400, { error: 'Unbekannte Aktion' }];
  const mine = t.assignees.includes(me.id);
  if (body.take === true && devIds.has(me.id) && !mine) {
    t.assignees.push(me.id);
    if (t.status === 'open') t.status = 'doing';
  } else if (body.take === false && mine) {
    t.assignees = t.assignees.filter((id) => id !== me.id);
    if (!t.assignees.length && t.status === 'doing') t.status = 'open';
  } else if (body.assignees !== undefined) {
    if (!lead) return [403, { error: 'Zuweisen dürfen nur Lead Developer und die Leitung. Du kannst Aufgaben selbst übernehmen.' }];
    const before = t.assignees;
    t.assignees = cleanAssignees(body.assignees);
    t.assignedAt ??= {}; // wann wem zugewiesen: für Benachrichtigungen der Desktop-App
    for (const id of t.assignees) if (!before.includes(id)) t.assignedAt[id] = Date.now();
  } else if (body.action2 === 'edit' || body.edit === true) {
    // Bearbeiten: Titel, Beschreibung, Priorität, Fälligkeit, Bereich, Unterpunkte (Zuständige und Leitung)
    if (!lead && !mine) return [403, { error: 'Bearbeiten dürfen nur die Zuständigen und die Leitung.' }];
    if (body.title !== undefined) {
      const title = String(body.title ?? '').trim().replace(/\s+/g, ' ');
      if (!title || title.length > 100) return [400, { error: 'Bitte einen Titel angeben (höchstens 100 Zeichen).' }];
      t.title = title;
    }
    if (body.text !== undefined) {
      if (String(body.text).length > 1000) return [400, { error: 'Beschreibung: höchstens 1000 Zeichen.' }];
      t.text = String(body.text).trim();
    }
    const bad = applyExtras(t, body);
    if (bad) return [400, { error: bad }];
  } else if (body.check !== undefined) {
    // Unterpunkt abhaken: alle in der Entwicklung, damit jeder Fortschritt melden kann
    const c = t.checks?.[Number(body.check)];
    if (!c) return [404, { error: 'Unterpunkt nicht gefunden.' }];
    if (!lead && !mine && !devIds.has(me.id)) return [403, { error: 'Nur die Entwicklung.' }];
    c.done = !c.done;
  } else if (body.status !== undefined) {
    if (!TASK_STATUS.includes(body.status)) return [400, { error: 'Unbekannter Status' }];
    if (!lead && !mine) return [403, { error: 'Den Status ändern nur die Zuständigen und die Leitung.' }];
    t.status = body.status;
  } else return [400, { error: 'Nichts zu ändern' }];
  t.updatedAt = Date.now();
  save();
  return [200, await view(guild, me)];
}

/** /woran: mit "was" eintragen, woran du gerade arbeitest; ohne zeigt es, wer woran arbeitet. */
export async function woranCommand(i) {
  if (!canDev(i.member)) return i.reply(ephemeral(`${em('schloss')} Nur für die Entwicklung und die Leitung.`));
  const was = i.options.getString('was');
  if (was) {
    const [code, body] = await devApi('POST', { action: 'create', title: was, self: true }, i.guild, i.member);
    if (code !== 200) return i.reply(ephemeral(`${em('fehler')} ${body.error}`));
    return i.reply(ephemeral(`${em('erfolg')} Eingetragen: Du arbeitest an **${was.trim()}** (#${state.taskCount}). Status und Erledigt im Entwickler-Dashboard.`));
  }
  const { devs, tasks } = await view(i.guild, i.member);
  const lines = devs.map((d) => {
    const mine = tasks.filter((t) => t.status !== 'done' && t.assignees.includes(d.id));
    return `**${d.name}:** ${mine.length ? mine.map((t) => `#${t.id} ${t.title}${t.status === 'review' ? ' (zum Prüfen)' : ''}`).join(', ') : 'gerade nichts'}`;
  });
  const open = tasks.filter((t) => t.status === 'open' && !t.assignees.length).length;
  const link = webUrl('/panel/entwicklung');
  return i.reply(ephemeral(`### ${em('einstellungen')} Wer arbeitet woran?\n${lines.join('\n') || 'Noch niemand mit einer Entwickler-Rolle.'}` +
    (open ? `\n\n${open} offene Aufgabe${open === 1 ? '' : 'n'} ohne Zuständige.` : '') + (link ? `\nDashboard: ${link}` : '')));
}
