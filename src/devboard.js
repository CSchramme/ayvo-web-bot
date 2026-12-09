// Entwickler-Dashboard im Team-Panel (/panel/entwicklung): Aufgaben, Status und wer woran arbeitet.
// Sehen: Entwicklung (Lead Developer, Developer, Dev Trainee) und alle mit "Rollen verwalten" (Founder, Discord Manager, Management).
// Anlegen, zuweisen, löschen: Lead Developer und "Rollen verwalten". Developer übernehmen Aufgaben selbst und setzen den Status ihrer Aufgaben.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } from 'discord.js';
import { card, em, save, state, webUrl } from './ui.js';

state.tasks ??= {}; // Nummer -> { title, text, status, assignees: [id], by, byName, createdAt, updatedAt }
state.taskCount ??= 0;
export const TASK_STATUS = ['open', 'doing', 'review', 'done'];
const DEV = ['devLead', 'developer', 'devTrial'];
const has = (m, k) => !!state.roles[k] && m.roles.cache.has(state.roles[k]);
export const isDevLead = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles) || has(m, 'devLead');
export const canDev = (m) => isDevLead(m) || DEV.some((k) => has(m, k));

async function developers(guild) {
  const all = await guild.members.list({ limit: 1000 }).catch(() => guild.members.cache);
  return [...all.values()].filter((m) => !m.user.bot && DEV.some((k) => has(m, k)))
    .map((m) => ({ id: m.id, name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const view = async (guild, me) => ({
  tasks: Object.entries(state.tasks).map(([id, t]) => ({ id: Number(id), ...t })).sort((a, b) => b.updatedAt - a.updatedAt),
  devs: await developers(guild), lead: isDevLead(me), me: me.id,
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

/** /api/dev: GET Übersicht, POST { action: create | update | delete }. Rückgabe [status, body]. */
export async function devApi(method, body, guild, me) {
  if (!canDev(me)) return [403, { error: 'Das Entwickler-Dashboard ist nur für die Entwicklung und die Leitung.' }];
  if (method === 'GET') return [200, await view(guild, me)];
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  const lead = isDevLead(me);
  const devIds = new Set((await developers(guild)).map((d) => d.id));
  const cleanAssignees = (list) => [...new Set((Array.isArray(list) ? list : []).map(String))].filter((id) => devIds.has(id)).slice(0, 10);
  const { action } = body;

  if (action === 'create') {
    if (!lead) return [403, { error: 'Aufgaben legen Lead Developer, Founder, Discord Manager und Management an.' }];
    const title = String(body.title ?? '').trim().replace(/\s+/g, ' ');
    const text = String(body.text ?? '').trim();
    if (!title || title.length > 100) return [400, { error: 'Bitte einen Titel angeben (höchstens 100 Zeichen).' }];
    if (text.length > 1000) return [400, { error: 'Beschreibung: höchstens 1000 Zeichen.' }];
    const n = ++state.taskCount;
    const now = Date.now();
    const assignees = cleanAssignees(body.assignees);
    state.tasks[n] = { title, text, status: assignees.length ? 'doing' : 'open', assignees, by: me.id, byName: me.displayName, createdAt: now, updatedAt: now };
    save();
    await announce(guild, n, body.ping === true);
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
    t.assignees = cleanAssignees(body.assignees);
  } else if (body.status !== undefined) {
    if (!TASK_STATUS.includes(body.status)) return [400, { error: 'Unbekannter Status' }];
    if (!lead && !mine) return [403, { error: 'Den Status ändern nur die Zuständigen und die Leitung.' }];
    t.status = body.status;
  } else return [400, { error: 'Nichts zu ändern' }];
  t.updatedAt = Date.now();
  save();
  return [200, await view(guild, me)];
}
