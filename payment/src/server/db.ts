import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '@/generated/prisma/client';
import { env } from './env';

export type Tx = Prisma.TransactionClient;
const g = globalThis as unknown as { __ayvoDb?: PrismaClient };

function client(): PrismaClient {
  // global gemerkt, damit das Neuladen in der Entwicklung keine Verbindungen anhäuft
  return (g.__ayvoDb ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: env().DATABASE_URL, options: '-c timezone=UTC', max: 15, connectionTimeoutMillis: 8000 }), transactionOptions: { maxWait: 8000, timeout: 20000 } }));
}
/** Verbindet sich erst beim ersten Zugriff, damit der Build ohne Datenbank läuft. */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_t, key) { const c = client(); const v = Reflect.get(c, key, c); return typeof v === 'function' ? v.bind(c) : v; },
});
export async function closeDb() { await g.__ayvoDb?.$disconnect(); g.__ayvoDb = undefined; }

/** Verletzung einer Eindeutigkeit (zwei gleiche Anfragen gleichzeitig) */
export const isUnique = (e: unknown) => (e as { code?: string })?.code === 'P2002';

/** Sperre für die Dauer der Transaktion */
export async function lock(tx: Tx, name: string) { await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${name}, 0))`; }
export async function lockPayment(tx: Tx, id: string) { await tx.$executeRaw`SELECT 1 FROM "Payment" WHERE "id" = ${id} FOR UPDATE`; }
