'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { auth } from '@/server';
import { failure, run } from '@/lib/action';
import type { ActionState } from '@/lib/action-state';

/** Zweiter Schritt nach Discord, wenn die Zwei-Faktor-Anmeldung an ist */
export async function finishTotp(_: ActionState, form: FormData): Promise<ActionState> {
  let to = '/';
  try { ({ to } = await auth.finishTotp(String(form.get('totp') ?? '').replace(/\s/g, ''))); } catch (error) { return failure(error); }
  redirect(to);
}

// Eigenes Konto
export const startTotp = async (_: ActionState, form: FormData) => run(form, undefined, z.object({}), async (a) => ({ info: { ...(await auth.startTotp(a)) } }));
export const enableTotp = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ code: z.string().transform((v) => v.replace(/\s/g, '')).pipe(z.string().regex(/^\d{6}$/, 'Der Code hat sechs Ziffern.')) }), async (a, d) => {
  await auth.enableTotp(a, d.code);
  return { message: 'Zwei-Faktor-Anmeldung ist an' };
});
export const disableTotp = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ code: z.string().min(1, 'Gib den Code aus deiner App ein.') }), async (a, d) => {
  await auth.disableTotp(a, d.code.replace(/\s/g, ''));
  return { message: 'Zwei-Faktor-Anmeldung ist aus' };
});
