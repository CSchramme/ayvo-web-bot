import { redirect } from 'next/navigation';
import { AppError, auth } from '@/server';
import { log } from '@/server/log';

export const dynamic = 'force-dynamic';
/** Rückkehr von Discord */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  let to: string;
  try { ({ to } = await auth.finishDiscord({ code: q.get('code'), state: q.get('state') })); } catch (e) {
    if (!(e instanceof AppError)) log.error('Anmeldung gestört', { error: e });
    to = `/login?fehler=${e instanceof AppError ? e.code : 'fehler'}`;
  }
  redirect(to);
}
