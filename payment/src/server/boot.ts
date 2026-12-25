import { db } from './db';
import { env } from './env';
import { startJobs } from './jobs';
import { log } from './log';
import { syncRoles } from './roles';
import { provider } from './services/provider';
import { systemEvent } from './support';

/** Start: Umgebung prüfen, Rollen angleichen, Modus bestimmen, Aufgaben starten. Fehlende Mollie-Zugangsdaten sind kein Fehler. */
export async function boot() {
  let e;
  try { e = env(); } catch (x) {
    if (process.env.NODE_ENV !== 'production') throw x;
    console.error((x as Error).message); // nennt nur Namen und Regeln, keine Werte
    process.exit(1); // sonst liefe der Container weiter und antwortete nur mit 500
  }
  for (let k = 0; ; k++) {
    try { await db.$queryRaw`SELECT 1`; break; } catch (x) {
      if (k >= 15) { log.error('Datenbank nicht erreichbar', { error: x }); break; }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  try {
    await db.$transaction((tx) => syncRoles(tx));
    const s = await provider.state();
    await systemEvent('info', `Ayvo Payment gestartet, Modus ${s.mode}`);
    if (!e.DISCORD_CLIENT_ID || !e.DISCORD_CLIENT_SECRET) log.warn('Anmeldung aus: DISCORD_CLIENT_ID und DISCORD_CLIENT_SECRET fehlen');
    else if (!e.OWNER_DISCORD_IDS.length && !(await db.user.count({ where: { discordId: { not: null } } }))) log.warn('Niemand kann sich anmelden: OWNER_DISCORD_IDS fehlt');
  } catch (x) { log.error('Start unvollständig, die Datenbank fehlt oder ist nicht migriert', { error: x }); }
  startJobs();
}
