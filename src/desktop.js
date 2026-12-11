// Desktop-Apps für Windows (Installer und Update-Skript in desktop/). Login über Discord wie im Panel, danach ein
// App-Schlüssel statt Browser-Cookie. Das Skript fragt bei jedem Windows-Start hier nach, welche Apps die Person hat:
// neue Apps, geänderte Rechte und ein neues Skript kommen so ohne neue .exe an.
import { randomBytes } from 'node:crypto';
import { canMod } from './automod.js';
import { canDev } from './devboard.js';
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

/** Laufwerk und Apps einer Person. urls: { team, dev, drive } (drive = Adresse, unter der /dav läuft). */
export function desktopApps(m, urls) {
  const d = new URL(urls.drive);
  const unc = `\\\\${d.hostname}${d.protocol === 'https:' ? '@SSL' : ''}${d.port ? `@${d.port}` : ''}\\dav`;
  return {
    drive: canDrive(m) ? { unc, host: d.hostname } : null,
    // url mit https: öffnet als App-Fenster, sonst im Explorer
    apps: [
      { id: 'team', name: 'AYVO Team', url: urls.team },
      canDrive(m) && { id: 'drive', name: 'AYVO Drive', url: unc },
      canDev(m) && { id: 'dev', name: 'AYVO Developers', url: urls.dev },
      canMod(m) && { id: 'cases', name: 'AYVO Akten', url: `${urls.team}/panel/akten` },
    ].filter(Boolean),
  };
}
