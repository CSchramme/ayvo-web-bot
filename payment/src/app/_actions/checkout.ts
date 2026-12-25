'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { checkout } from '@/server';
import { failure, parse } from '@/lib/action';
import type { ActionState } from '@/lib/action-state';
import { safeUrl } from '@/lib/format';
import { emailOpt, text } from '@/lib/schema';

const token = z.string().regex(/^[A-Za-z0-9_-]{16,100}$/);
const method = z.string({ error: 'Wähl eine Zahlungsmethode.' }).min(1, 'Wähl eine Zahlungsmethode.').max(40);

/** Nur Demo. Der Server prüft selbst, dass die Zahlung wirklich eine Demo-Zahlung ist. */
export async function simulateCheckout(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const p = parse(z.object({ token, method, outcome: z.enum(['paid', 'failed', 'canceled', 'pending', 'paid_later', 'expired']), email: emailOpt, name: text(120) }), form);
    if (!p.ok) return p.state;
    if (p.data.name && !p.data.email) return { ok: false, at: Date.now(), fields: { email: 'Zum Namen gehört eine E-Mail-Adresse.' } };
    await checkout.simulate(p.data.token, { method: p.data.method, outcome: p.data.outcome, ...(p.data.email ? { customer: { email: p.data.email, ...(p.data.name ? { name: p.data.name } : {}) } } : {}) });
    revalidatePath(`/checkout/${p.data.token}`);
    return { ok: true, at: Date.now() };
  } catch (error) { return failure(error); }
}
export async function startCheckout(_: ActionState, form: FormData): Promise<ActionState> {
  let target: string | null = null;
  try {
    const p = parse(z.object({ token, method: method.optional() }), form);
    if (!p.ok) return p.state;
    target = safeUrl((await checkout.start(p.data.token, p.data.method ? { method: p.data.method } : {})).redirectUrl);
  } catch (error) { return failure(error); }
  if (!target) return { ok: false, at: Date.now(), message: 'Der Zahlungsanbieter hat keine gültige Adresse geliefert. Versuch es gleich noch einmal.' };
  redirect(target);
}
export async function cancelCheckout(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const p = parse(z.object({ token }), form);
    if (!p.ok) return p.state;
    await checkout.cancel(p.data.token);
    revalidatePath(`/checkout/${p.data.token}`);
    return { ok: true, at: Date.now() };
  } catch (error) { return failure(error); }
}
