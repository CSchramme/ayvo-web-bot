import { db } from './db';
import { AppError } from './errors';

/** Zähler in der Datenbank, damit er auch bei mehreren Prozessen und nach einem Neustart gilt. */
export async function hit(key: string, limit: number, windowMs: number): Promise<{ ok: boolean; remaining: number; resetAt: Date }> {
  const reset = new Date(Date.now() + windowMs);
  const [row] = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, 1, ${reset})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= (now() AT TIME ZONE 'UTC') THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= (now() AT TIME ZONE 'UTC') THEN ${reset} ELSE "RateLimit"."resetAt" END
    RETURNING "count", "resetAt"`;
  return { ok: row!.count <= limit, remaining: Math.max(0, limit - row!.count), resetAt: row!.resetAt };
}
export async function limit(key: string, max: number, windowMs: number) {
  const r = await hit(key, max, windowMs);
  if (!r.ok) throw new AppError('rate_limited', `Zu viele Versuche. Bitte warte ${Math.max(1, Math.ceil((r.resetAt.getTime() - Date.now()) / 60000))} Minuten.`, 429);
}
