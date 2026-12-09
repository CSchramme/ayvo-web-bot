// Zusätzliche Rechte fürs Team-Panel, pro Person vergeben (Bereich Rechte im Panel, nur Founder und Discord Manager).
// Ergänzt die Rechte aus Discord-Rollen, nimmt nie etwas weg.
import { save, state } from './ui.js';

state.panelAccess ??= {}; // userId -> ['apps', ...]

export const AREAS = {
  support: 'Tickets',
  apps: 'Bewerbungen und Bewerbungs-Tickets',
  giveaways: 'Giveaways',
  automod: 'AutoMod ansehen, Verwarnungen entfernen',
  updates: 'Updates veröffentlichen',
  dev: 'Entwicklung',
};

export const granted = (m, area) => !!state.panelAccess[m.id]?.includes(area);
export const anyGrant = (m) => !!state.panelAccess[m.id]?.length;

/** Rechte einer Person setzen (leere Liste entfernt sie). Unbekannte Bereiche werden ignoriert. */
export function setAccess(userId, areas) {
  const list = [...new Set(areas)].filter((a) => AREAS[a]);
  if (list.length) state.panelAccess[userId] = list; else delete state.panelAccess[userId];
  save();
  return list;
}
