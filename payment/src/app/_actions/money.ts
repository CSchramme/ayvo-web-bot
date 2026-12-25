'use server';
import { z } from 'zod';
import { AppError, payments, refunds, subscriptions } from '@/server';
import { run } from '@/lib/action';
import type { ActionState } from '@/lib/action-state';
import { money } from '@/lib/money';
import { cents, currency, emailOpt, filled, id, text, urlOpt } from '@/lib/schema';

const need = (field: string, message: string) => new AppError('invalid_input', 'Prüf die markierten Felder.', 422, { [field]: message });

export const createPayment = async (_: ActionState, form: FormData) => run(form, 'payments.write', z.object({
  projectId: z.string().min(1, 'Wähl ein Projekt.'), kind: z.enum(['product', 'free']), productId: z.string().optional(), amount: z.string().optional(), currency: currency.optional(),
  description: text(200), orderId: text(100), email: emailOpt, name: text(120), returnUrl: urlOpt,
}), async (a, d) => {
  const free = d.kind === 'free';
  if (!free && !d.productId) throw need('productId', 'Wähl ein Produkt.');
  if (free && !d.description) throw need('description', 'Wofür ist die Zahlung? Das steht auf der Bezahlseite.');
  if (d.name && !d.email) throw need('email', 'Zum Namen gehört eine E-Mail-Adresse.');
  const p = await payments.create(a, filled({
    projectId: d.projectId, productId: free ? undefined : d.productId, amountMinor: free ? cents(d.amount ?? '', d.currency ?? 'EUR') : undefined, currency: free ? d.currency ?? 'EUR' : undefined,
    description: d.description, orderId: d.orderId, returnUrl: d.returnUrl, customer: d.email ? filled({ email: d.email, name: d.name }) : undefined,
  }));
  return { message: 'Zahlung angelegt', goto: `/transactions/${p.id}` };
});
export const cancelPayment = async (_: ActionState, form: FormData) => run(form, 'payments.write', z.object({ id }), async (a, d) => { await payments.cancel(a, d.id); return { message: 'Zahlung abgebrochen' }; });
export const refreshPayment = async (_: ActionState, form: FormData) => run(form, 'payments.read', z.object({ id }), async (a, d) => { await payments.refresh(a, d.id); return { message: 'Status aktualisiert' }; });

export const refundPayment = async (_: ActionState, form: FormData) => run(form, 'refunds.create', z.object({ paymentId: id, idempotencyKey: z.uuid(), currency: z.string().length(3), max: z.coerce.number().int(), mode: z.enum(['full', 'part']), amount: z.string().optional(), reason: text(300) }), async (a, d) => {
  const amountMinor = d.mode === 'part' ? cents(d.amount ?? '', d.currency) : undefined;
  if (amountMinor && amountMinor > d.max) throw need('amount', `Höchstens ${money(d.max, d.currency)} sind noch erstattbar.`);
  const r = await refunds.create(a, { paymentId: d.paymentId, amountMinor, reason: d.reason || undefined, idempotencyKey: d.idempotencyKey });
  return { message: r.status === 'PENDING' ? `${money(r.amountMinor, r.currency)} werden erstattet` : `${money(r.amountMinor, r.currency)} erstattet` };
});

export const createSubscription = async (_: ActionState, form: FormData) => run(form, 'subscriptions.write', z.object({
  projectId: z.string().min(1, 'Wähl ein Projekt.'), customerId: z.string({ error: 'Wähl eine Person.' }).min(1, 'Wähl eine Person.'), kind: z.enum(['product', 'free']), productId: z.string().optional(), amount: z.string().optional(), currency: currency.optional(), description: text(200), interval: z.string().optional(),
}), async (a, d) => {
  const free = d.kind === 'free';
  if (!free && !d.productId) throw need('productId', 'Wähl ein Produkt.');
  if (free && !d.description) throw need('description', 'Wofür ist das Abo?');
  const r = await subscriptions.create(a, filled({
    projectId: d.projectId, customerId: d.customerId, productId: free ? undefined : d.productId, amountMinor: free ? cents(d.amount ?? '', d.currency ?? 'EUR') : undefined, currency: free ? d.currency ?? 'EUR' : undefined, description: free ? d.description : undefined, interval: free ? d.interval : undefined,
  }));
  return { message: 'Abo angelegt', goto: `/subscriptions/${r.subscription.id}` };
});
export const cancelSubscription = async (_: ActionState, form: FormData) => run(form, 'subscriptions.write', z.object({ id }), async (a, d) => { await subscriptions.cancel(a, d.id); return { message: 'Abo gekündigt' }; });
export const simulateRenewal = async (_: ActionState, form: FormData) => run(form, 'subscriptions.write', z.object({ id, outcome: z.enum(['paid', 'failed']) }), async (a, d) => {
  await subscriptions.simulateRenewal(a, d.id, d.outcome);
  return { message: d.outcome === 'paid' ? 'Abbuchung simuliert: bezahlt' : 'Abbuchung simuliert: fehlgeschlagen' };
});
