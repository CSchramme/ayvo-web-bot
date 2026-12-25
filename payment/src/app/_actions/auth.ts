'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { auth } from '@/server';
import { failure, parse, run } from '@/lib/action';
import type { ActionState } from '@/lib/action-state';

const email = z.string().trim().toLowerCase().pipe(z.email('Gib eine gültige E-Mail-Adresse ein.')).pipe(z.string().max(200, 'Die Adresse ist zu lang.'));
const password = z.string().min(12, 'Mindestens 12 Zeichen.').max(200, 'Höchstens 200 Zeichen.');
/** Passwörter nicht beschneiden: Rohwert statt des getrimmten Feldes */
const raw = (form: FormData, key: string) => String(form.get(key) ?? '');

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const p = parse(z.object({ email, password: z.string().min(1, 'Gib dein Passwort ein.'), totp: z.string().optional() }), form);
    if (!p.ok) return p.state;
    const code = p.data.totp?.replace(/\s/g, '');
    const result = await auth.login({ email: p.data.email, password: raw(form, 'password'), ...(code ? { totp: code } : {}) });
    if (!result.ok) return { ok: false, at: Date.now(), info: { totp: '1' }, ...(p.data.totp !== undefined ? { fields: { totp: 'Gib den Code aus deiner App ein.' } } : {}) };
  } catch (error) {
    const f = failure(error);
    return form.has('totp') ? { ...f, info: { totp: '1' } } : f;
  }
  redirect('/');
}
export async function setup(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const p = parse(z.object({ setupToken: z.string().min(1, 'Trag das Einrichtungscode ein.'), name: z.string().min(2, 'Wie heißt du?').max(80, 'Höchstens 80 Zeichen.'), email, password, demoData: z.string().optional() }), form);
    if (!p.ok) return p.state;
    await auth.setup({ setupToken: p.data.setupToken, name: p.data.name, email: p.data.email, password: raw(form, 'password'), demoData: p.data.demoData === 'on' });
    if (!(await auth.current())) await auth.login({ email: p.data.email, password: raw(form, 'password') });
  } catch (error) { return failure(error); }
  redirect('/');
}
export async function requestReset(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const p = parse(z.object({ email }), form);
    if (!p.ok) return p.state;
    await auth.requestPasswordReset(p.data.email);
    return { ok: true, at: Date.now(), message: 'Falls es ein Konto mit dieser Adresse gibt, ist eine E-Mail mit einem Link unterwegs. Schau auch im Spam-Ordner nach.' };
  } catch (error) { return failure(error); }
}
export async function resetPassword(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const p = parse(z.object({ token: z.string().min(10, 'Der Link ist unvollständig.').max(300), password, repeat: z.string() }), form);
    if (!p.ok) return p.state;
    if (raw(form, 'password') !== raw(form, 'repeat')) return { ok: false, at: Date.now(), fields: { repeat: 'Die Passwörter stimmen nicht überein.' } };
    await auth.resetPassword({ token: p.data.token, password: raw(form, 'password') });
    return { ok: true, at: Date.now(), message: 'Passwort geändert. Melde dich jetzt damit an.', goto: '/login' };
  } catch (error) { return failure(error); }
}

// Eigenes Konto
export const changePassword = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ current: z.string().min(1, 'Gib dein jetziges Passwort ein.'), next: password, repeat: z.string() }).refine((d) => d.next === d.repeat, { path: ['repeat'], message: 'Die Passwörter stimmen nicht überein.' }), async (a) => {
  await auth.changePassword(a, { current: raw(form, 'current'), next: raw(form, 'next') });
  return { message: 'Passwort geändert' };
});
export const startTotp = async (_: ActionState, form: FormData) => run(form, undefined, z.object({}), async (a) => ({ info: { ...(await auth.startTotp(a)) } }));
export const enableTotp = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ code: z.string().transform((v) => v.replace(/\s/g, '')).pipe(z.string().regex(/^\d{6}$/, 'Der Code hat sechs Ziffern.')) }), async (a, d) => {
  await auth.enableTotp(a, d.code);
  return { message: 'Zwei-Faktor-Anmeldung ist an' };
});
export const disableTotp = async (_: ActionState, form: FormData) => run(form, undefined, z.object({ password: z.string().min(1, 'Gib dein Passwort ein.') }), async (a) => {
  await auth.disableTotp(a, raw(form, 'password'));
  return { message: 'Zwei-Faktor-Anmeldung ist aus' };
});
