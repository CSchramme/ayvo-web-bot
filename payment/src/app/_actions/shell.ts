'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { auth, notifications, search } from '@/server';
import { failure, run } from '@/lib/action';
import type { ActionState } from '@/lib/action-state';
import { VIEW_COOKIE, viewEnv } from '@/lib/env';
import { safePath } from '@/lib/format';

const year = { path: '/', maxAge: 31_536_000, sameSite: 'lax' as const, httpOnly: true, secure: process.env.NODE_ENV === 'production' && process.env.APP_URL?.startsWith('https://') };

export const setTheme = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ theme: z.enum(['light', 'dark']) }), async (_a, d) => { (await cookies()).set('ayvo_theme', d.theme, year); });
export const setViewEnv = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ env: z.enum(['DEMO', 'TEST', 'LIVE']) }), async (_a, d) => { (await cookies()).set(VIEW_COOKIE, d.env, year); });
export const markRead = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ id: z.string().optional() }), async (a, d) => { await notifications.markRead(a, d.id || undefined); });

export async function logout(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await auth.requireAction(String(form.get('csrf') ?? ''));
    await auth.logout();
  } catch (error) { return failure(error); }
  redirect('/login');
}
export type Hit = { type: string; id: string; title: string; subtitle: string; href: string };
export async function searchAll(csrf: string, text: string): Promise<{ hits: Hit[]; error?: string }> {
  try {
    const actor = await auth.requireAction(String(csrf));
    const q = z.string().trim().max(120).parse(text);
    if (q.length < 2) return { hits: [] };
    const hits = await search.all(actor, await viewEnv(), q);
    return { hits: hits.filter((h) => safePath(h.href)) };
  } catch (error) { return { hits: [], error: failure(error).message }; }
}
