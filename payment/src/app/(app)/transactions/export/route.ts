import { auth, payments, toAppError } from '@/server';
import { unstable_rethrow } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { viewEnv } from '@/lib/env';
import { dayKey } from '@/lib/format';
import { statusFilter } from '@/lib/options';
import { listQuery } from '@/lib/query';

export async function GET(request: NextRequest) {
  try {
    const actor = await auth.require('payments.read');
    const s = Object.fromEntries([...request.nextUrl.searchParams].map(([k, v]) => [k, v.slice(0, 200)]));
    const env = await viewEnv();
    const csv = await payments.csv(actor, env, { ...listQuery(s), status: statusFilter(s.status), ...(s.methode ? { method: s.methode } : {}) });
    return new Response(csv.startsWith('\ufeff') ? csv : `\ufeff${csv}`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="ayvo-payment-${env.toLowerCase()}-${dayKey(new Date())}.csv"`, 'Cache-Control': 'no-store' } });
  } catch (error) {
    unstable_rethrow(error);
    const e = toAppError(error);
    return new Response(e.message, { status: e.status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}
