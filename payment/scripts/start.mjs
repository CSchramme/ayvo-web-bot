// Start im Betrieb: zuerst die Datenbank auf den neuesten Stand bringen, dann den Server starten.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './lib.mjs';

const tools = existsSync(join(root, 'migrate/node_modules')) ? join(root, 'migrate') : root; // im Container liegt Prisma in einem eigenen Ordner
if (!process.env.DATABASE_URL) { try { process.loadEnvFile(join(root, '.env')); } catch { /* keine .env */ } }
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL fehlt. Vorlage: .env.example'); process.exit(1); }
if (process.env.SKIP_MIGRATE !== '1') {
  let ok = false;
  for (let k = 0; k < 10 && !ok; k++) { // die Datenbank kann beim gemeinsamen Start noch hochfahren
    ok = spawnSync(process.execPath, [join(tools, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], { cwd: tools, stdio: 'inherit', env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' } }).status === 0;
    if (!ok) await new Promise((r) => setTimeout(r, 3000));
  }
  if (!ok) { console.error('Die Datenbank ließ sich nicht migrieren, der Server startet nicht.'); process.exit(1); }
}
const server = [join(root, 'server.js'), join(root, '.next/standalone/server.js')].find(existsSync);
if (!server) { console.error('Kein Build gefunden. Zuerst: npm run build'); process.exit(1); }
const child = spawn(process.execPath, [server], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production', PORT: process.env.PORT || '3000', HOSTNAME: process.env.BIND || '0.0.0.0' } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
child.on('exit', (code) => process.exit(code ?? 0));
