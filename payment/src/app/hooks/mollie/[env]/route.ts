import { mollieHook } from '@/server/mollie-webhook';

export async function POST(req: Request, { params }: { params: Promise<{ env: string }> }) {
  const { env } = await params;
  return env === 'test' ? mollieHook(req, 'TEST') : env === 'live' ? mollieHook(req, 'LIVE') : new Response(null, { status: 404 });
}
