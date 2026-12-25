// Gemeinsames für die Hilfsskripte. Keine Abhängigkeit vom Anwendungscode.
import { spawnSync } from 'node:child_process';
import { createConnection } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function portOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const s = createConnection({ port, host, timeout: 1500 });
    s.once('connect', () => { s.destroy(); resolve(true); });
    for (const e of ['error', 'timeout']) s.once(e, () => { s.destroy(); resolve(false); });
  });
}
export function migrate(databaseUrl, stdio = 'inherit') {
  const r = spawnSync(process.execPath, [join(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], { cwd: root, stdio, env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' } });
  if (r.status !== 0) throw new Error(`Migration fehlgeschlagen ${r.stdout ?? ''} ${r.stderr ?? ''}`);
}
