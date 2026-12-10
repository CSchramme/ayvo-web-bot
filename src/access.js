// Zusätzliche Rechte fürs Team-Panel, pro Person vergeben (Bereich Rechte im Panel, nur Founder und Discord Manager).
// Ergänzt die Rechte aus Discord-Rollen, nimmt nie etwas weg.
import { save, state } from './ui.js';

state.panelAccess ??= {}; // userId -> ['apps', ...]
state.botChannels ??= {}; // userId -> [channelId, ...] für „Als Bot schreiben“

export const AREAS = {
  support: 'Tickets',
  apps: 'Bewerbungen und Bewerbungs-Tickets',
  giveaways: 'Giveaways',
  automod: 'AutoMod ansehen, Verwarnungen entfernen',
  updates: 'Updates veröffentlichen',
  dev: 'Entwicklung',
  botmsg: 'Als Bot schreiben (nur in ausgewählten Kanälen)',
};

export const granted = (m, area) => !!state.panelAccess[m.id]?.includes(area);
export const anyGrant = (m) => !!state.panelAccess[m.id]?.length;

/** Kanäle, in die jemand mit „Als Bot schreiben“ schreiben darf. */
export const botChannelsOf = (id) => (state.panelAccess[id]?.includes('botmsg') && state.botChannels[id]) || [];

/** Rechte einer Person setzen (leere Liste entfernt sie). Unbekannte Bereiche werden ignoriert. channels: für „Als Bot schreiben“. */
export function setAccess(userId, areas, channels = []) {
  const list = [...new Set(areas)].filter((a) => AREAS[a]);
  if (list.length) state.panelAccess[userId] = list; else delete state.panelAccess[userId];
  const ch = [...new Set(channels)].filter((c) => /^\d{17,20}$/.test(c));
  if (list.includes('botmsg') && ch.length) state.botChannels[userId] = ch; else delete state.botChannels[userId];
  save();
  return list;
}
