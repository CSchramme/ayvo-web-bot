import { redirect } from 'next/navigation';
import { AppError, auth } from '@/server';
import { log } from '@/server/log';

export const dynamic = 'force-dynamic';
/** Schickt zu Discord. ?ziel=/settings führt danach auf diese Seite. */
export async function GET(req: Request) {
  let to: string;
  try { to = await auth.startDiscord(new URL(req.url).searchParams.get('ziel') ?? undefined); } catch (e) {
    if (!(e instanceof AppError)) log.error('Anmeldung gestört', { error: e });
    to = `/login?fehler=${e instanceof AppError ? e.code : 'fehler'}`;
  }
  redirect(to);
}
