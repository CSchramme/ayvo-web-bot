import { databaseCheck } from '@/server/services/system';

export const dynamic = 'force-dynamic';
/** Öffentlich, deshalb nur der Zustand */
export async function GET() {
  const ok = (await databaseCheck()).state !== 'down';
  return Response.json({ status: ok ? 'ok' : 'down' }, { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
