// Lokale Entwicklungsdatenbank ohne Docker: node scripts/dev-db.mjs (läuft, bis man abbricht).
// Legt .env mit Zufallswerten an, wenn es sie noch nicht gibt.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { migrate, portOpen, root } from './lib.mjs';

const port = 54329;
const url = `postgresql://postgres:postgres@127.0.0.1:${port}/ayvo_payment`;
const envFile = join(root, '.env');
if (!existsSync(envFile)) {
  writeFileSync(envFile, [
    '# Nur für die Entwicklung, von scripts/dev-db.mjs erzeugt',
    `DATABASE_URL=${url}`,
    'APP_URL=http://localhost:3200',
    `ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`,
    '# Aus dem Discord Developer Portal, Redirect: http://localhost:3200/auth/callback',
    'DISCORD_CLIENT_ID=', 'DISCORD_CLIENT_SECRET=', 'OWNER_DISCORD_IDS=',
    'ALLOW_INSECURE_WEBHOOKS=1',
    '',
  ].join('\n'), { mode: 0o600 });
  console.log('.env angelegt. Für die Anmeldung fehlen darin noch die Discord-Werte.');
}
if (await portOpen(port)) {
  console.log(`Auf Port ${port} läuft schon eine Datenbank.`);
  migrate(url);
  process.exit(0);
}
const dir = join(root, '.devdb');
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8', '--locale=C'], onLog: () => {}, onError: (e) => console.error(String(e)) });
const fresh = !existsSync(join(dir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase('ayvo_payment');
migrate(url);
console.log(`Datenbank bereit auf Port ${port}. Beenden mit Strg+C.`);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await pg.stop(); process.exit(0); });
setInterval(() => {}, 1 << 30);
