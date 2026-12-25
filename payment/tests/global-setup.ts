// Eigene PostgreSQL nur für die Tests: eigener Ordner im Temp-Verzeichnis, eigener freier Port, danach alles weg.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import type { TestProject } from 'vitest/node';

const freePort = () => new Promise<number>((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)); }); });
export default async function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), 'ayvo-payment-test-')), port = await freePort();
  const pg = new EmbeddedPostgres({ databaseDir: join(dir, 'db'), user: 'postgres', password: 'postgres', port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8', '--locale=C'], postgresFlags: ['-c', 'fsync=off', '-c', 'full_page_writes=off', '-c', 'max_connections=200'], onLog: () => {}, onError: () => {} });
  await pg.initialise(); await pg.start(); await pg.createDatabase('vorlage');
  const base = `postgresql://postgres:postgres@127.0.0.1:${port}`;
  // Dieselben SQL-Dateien wie "prisma migrate deploy", nur ohne den langsamen Start der CLI
  const c = pg.getPgClient('vorlage', '127.0.0.1');
  await c.connect();
  for (const d of readdirSync('prisma/migrations', { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name).sort()) await c.query(readFileSync(join('prisma/migrations', d, 'migration.sql'), 'utf8'));
  await c.end();
  project.provide('dbBase', base);
  return async () => { await pg.stop(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows gibt Dateien manchmal später frei */ } };
}
declare module 'vitest' { interface ProvidedContext { dbBase: string } }
