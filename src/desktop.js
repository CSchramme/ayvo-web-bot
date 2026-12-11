// Desktop-App AYVO für Windows (desktop/). Login über Discord wie im Panel, danach ein App-Schlüssel statt Browser-Cookie.
// Die App holt damit bei jedem Start eine Panel-Sitzung, das Laufwerk für den Drive und die Benachrichtigungen.
import { randomBytes } from 'node:crypto';
import { canDriveAdmin } from './drive.js';
import { isTeam } from './teamdata.js';

export const canDrive = (m) => isTeam(m) || canDriveAdmin(m);

// Einmal-Code nach dem Discord-Login: geht an 127.0.0.1 und wird gegen den Schlüssel getauscht (der Schlüssel landet so nie im Browserverlauf)
const codes = new Map();
export function desktopCode(id, now = Date.now()) {
  for (const [k, v] of codes) if (v.exp < now) codes.delete(k);
  const code = randomBytes(24).toString('base64url');
  codes.set(code, { id, exp: now + 120_000 });
  return code;
}
export function takeCode(code, now = Date.now()) {
  const v = codes.get(String(code));
  codes.delete(String(code));
  return v && v.exp > now ? v.id : null;
}

/** Laufwerk für den Drive im Explorer (WebDAV unter <url>/dav), null ohne Drive-Recht. */
export function driveOf(m, url) {
  if (!canDrive(m)) return null;
  const d = new URL(url);
  return { unc: `\\\\${d.hostname}${d.protocol === 'https:' ? '@SSL' : ''}${d.port ? `@${d.port}` : ''}\\dav`, host: d.hostname };
}
