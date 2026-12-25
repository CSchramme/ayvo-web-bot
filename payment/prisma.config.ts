import { defineConfig } from 'prisma/config';

// Lokal kommt DATABASE_URL aus .env, im Container aus der Umgebung. "prisma generate" braucht keine Datenbank.
try { process.loadEnvFile(); } catch { /* keine .env */ }

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
