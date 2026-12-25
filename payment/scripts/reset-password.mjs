// Passwort zurücksetzen ohne E-Mail-Versand: node scripts/reset-password.mjs person@example.com
// Gibt einen Link aus, der eine Stunde und nur einmal gilt. Nur für Personen mit Zugriff auf den Server.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import pg from 'pg';
import { root } from './lib.mjs';

if (!process.env.DATABASE_URL) { try { process.loadEnvFile(join(root, '.env')); } catch { /* keine .env */ } }
const email = process.argv[2]?.trim().toLowerCase();
if (!email || !process.env.DATABASE_URL) { console.error(email ? 'DATABASE_URL fehlt.' : 'Aufruf: node scripts/reset-password.mjs person@example.com'); process.exit(1); }
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' });
await c.connect();
try {
  const { rows: [user] } = await c.query('SELECT "id" FROM "User" WHERE "email" = $1 AND "active" AND "deletedAt" IS NULL', [email]);
  if (!user) { console.error('Dieses Konto gibt es nicht.'); process.exitCode = 1; } else {
    const token = randomBytes(32).toString('base64url');
    await c.query('BEGIN');
    await c.query('DELETE FROM "PasswordReset" WHERE "userId" = $1', [user.id]);
    await c.query(`INSERT INTO "PasswordReset" ("id", "tokenHash", "userId", "expiresAt") VALUES ($1, $2, $3, now() + interval '1 hour')`, [randomUUID(), createHash('sha256').update(token).digest('hex'), user.id]);
    await c.query(`INSERT INTO "AuditLog" ("id", "userId", "action", "details") VALUES ($1, $2, 'password.reset_link_cli', '{}')`, [randomUUID(), user.id]);
    await c.query('COMMIT');
    console.log(`${new URL('/passwort-neu', process.env.APP_URL || 'http://localhost:3200').href}?token=${token}`);
  }
} finally { await c.end(); }
