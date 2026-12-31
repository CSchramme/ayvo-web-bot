// Strafen auf der Gesetz-Seite: Strafenkatalog, eigene Verwarnungen und das Strafregister fürs Team.
// Verwarnungen vom Server stehen in state.warnings (automod.js), Team-Verwarnungen in der Team-Akte (teamakte.js). Timeout, Kick und Bann in massnahmen.js.
import { canMod, istLeitung, minutes } from './automod.js';
import { WARN_DAYS, WARN_STEPS } from './config.js';
import { darfStrafen, massnahmenVon, strafeApi } from './massnahmen.js';
import { MAX_WARN, teamAkte } from './teamakte.js';
import { state } from './ui.js';

const DAY = 86_400_000;
/** Ohne mitWer erfährt die Person wie in der Direktnachricht nicht, von wem die Verwarnung kam. */
const vomServer = (id, mitWer, now) => (state.warnings?.[id] ?? []).map((w) => ({ at: w.at, bis: w.at + WARN_DAYS * DAY, aktiv: now - w.at < WARN_DAYS * DAY, paragraf: w.paragraf ?? null, grund: w.reason, ...(mitWer ? { von: w.byName } : {}) })).reverse();
/** Der Eintrag beginnt mit dem Paragraphen („§ 21 Titel: Grund“). Ältere ohne Paragraph bleiben, wie sie sind. */
const imTeam = (id, mitWer) => teamAkte(id).warn.map((w) => { const t = String(w.grund).match(/^(§ \d+ [^:]+): ([\s\S]+)$/); return { at: w.at, paragraf: t?.[1] ?? null, grund: t?.[2] ?? w.grund, ...(mitWer ? { von: w.vonName } : {}) }; }).reverse();

/** Rückgabe: [Status, Daten]. members: alle Mitglieder für das Register, team: gehört die Person zum Team? */
export async function strafenApi(m, method, path, members, team, body = null, now = Date.now()) {
  if (['/api/strafen/aussprechen', '/api/strafen/aufheben'].includes(path)) return strafeApi(m, method, path, body, members);
  if (method !== 'GET') return [405, { error: 'Nicht erlaubt' }];
  const register = team && (canMod(m) || istLeitung(m)), leitung = team && istLeitung(m);
  if (path === '/api/strafen') {
    return [200, {
      strafen: team && darfStrafen(m).length > 0, massnahmen: massnahmenVon(m.id, false, now), tage: WARN_DAYS, stufen: WARN_STEPS.map(([ab, min]) => ({ ab, dauer: minutes(min) })), maxTeam: team ? MAX_WARN : null, register, leitung,
      server: vomServer(m.id, false, now), team: team ? imTeam(m.id, false) : [],
    }];
  }
  if (path !== '/api/strafen/register') return [404, { error: 'Diese Seite gibt es nicht.' }];
  if (!register) return [403, { error: 'Das Strafregister sehen nur Moderation und Leitung.' }];
  const wer = new Map(members.map((x) => [x.id, x]));
  const ids = new Set([...Object.keys(state.warnings ?? {}).filter((id) => state.warnings[id].length), ...Object.keys(state.massnahmen), ...(leitung ? Object.keys(state.teamAkte).filter((id) => teamAkte(id).warn.length) : [])]);
  return [200, { personen: [...ids].map((id) => {
    const x = wer.get(id), server = vomServer(id, true, now), massnahmen = massnahmenVon(id, true, now), alt = state.massnahmen[id]?.at(-1), t = leitung ? imTeam(id, true) : [];
    return { id, name: x?.displayName ?? alt?.name ?? 'Nicht mehr auf dem Server', tag: x?.user.username ?? alt?.tag ?? id, massnahmen, avatar: x?.displayAvatarURL({ size: 64 }) ?? null, aktiv: server.filter((w) => w.aktiv).length, server, team: t, raus: leitung && !!teamAkte(id).raus, zuletzt: Math.max(massnahmen[0]?.at ?? 0, server[0]?.at ?? 0, t[0]?.at ?? 0) };
  }).sort((a, b) => b.zuletzt - a.zuletzt) }];
}
