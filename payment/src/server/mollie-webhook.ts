import type { Environment } from '@/generated/prisma/client';
import { log } from './log';
import { hit } from './ratelimit';
import { ipFrom } from './request';
import { MIN } from './time';
import { handleMollieWebhook } from './services/core';

/** Mollie schickt nur "id=tr_…". Ohne Unterschrift, deshalb zählt allein die Rückfrage bei Mollie. */
export async function mollieHook(req: Request, hint?: Environment): Promise<Response> {
  const done = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (!(await hit(`hook:${ipFrom(req.headers)}`, 300, MIN)).ok) return done(429);
  const raw = Number(req.headers.get('content-length') ?? 0) > 4096 ? '' : (await req.text()).slice(0, 4096), id = new URLSearchParams(raw).get('id');
  if (!id || !/^tr_[A-Za-z0-9]{4,60}$/.test(id)) return done(400);
  try {
    if ((await handleMollieWebhook(id, hint)) === 'unknown') log.warn('Mollie-Webhook zu unbekannter Zahlung', { id });
    return done(200); // auch bei unbekannten Nummern, damit niemand Nummern erraten kann
  } catch (e) { log.error('Mollie-Webhook nicht verarbeitet, Mollie versucht es erneut', { id, error: e }); return done(503); }
}
