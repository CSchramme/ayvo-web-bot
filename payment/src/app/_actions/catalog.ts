'use server';
import { z } from 'zod';
import { customers, products, projects } from '@/server';
import { run } from '@/lib/action';
import type { ActionState } from '@/lib/action-state';
import { cents, currency, email, emailOpt, filled, hex, id, must, text, urlOpt } from '@/lib/schema';

const person = { email, name: text(120), phone: text(40), company: text(120) };
export const createCustomer = async (_: ActionState, form: FormData) => run(form, 'customers.write', z.object({ projectId: z.string().min(1, 'Wähl ein Projekt.'), ...person }), async (a, d) => {
  const c = await customers.create(a, filled(d));
  return { message: 'Kunde angelegt', goto: `/customers/${c.id}` };
});
export const updateCustomer = async (_: ActionState, form: FormData) => run(form, 'customers.write', z.object({ id, ...person }), async (a, { id: key, ...d }) => { await customers.update(a, key, d); return { message: 'Kunde gespeichert' }; });
export const eraseCustomer = async (_: ActionState, form: FormData) => run(form, 'customers.write', z.object({ id }), async (a, d) => { await customers.erase(a, d.id); return { message: 'Personendaten gelöscht', goto: '/customers' }; });

const product = { name: must(120, 'Wie heißt das Produkt?'), description: text(500), type: z.enum(['ONE_TIME', 'RECURRING']), amount: z.string(), currency, interval: z.string().optional() };
const productInput = (d: { name: string; description?: string; type: 'ONE_TIME' | 'RECURRING'; amount: string; currency: string; interval?: string }) => ({ name: d.name, description: d.description, type: d.type, amountMinor: cents(d.amount, d.currency), currency: d.currency, ...(d.type === 'RECURRING' ? { interval: d.interval || '1 month' } : {}) });
export const createProduct = async (_: ActionState, form: FormData) => run(form, 'products.write', z.object({ projectId: z.string().min(1, 'Wähl ein Projekt.'), ...product }), async (a, d) => { await products.create(a, { projectId: d.projectId, ...productInput(d) }); return { message: 'Produkt angelegt' }; });
export const updateProduct = async (_: ActionState, form: FormData) => run(form, 'products.write', z.object({ id, ...product }), async (a, d) => { await products.update(a, d.id, productInput(d)); return { message: 'Produkt gespeichert' }; });
export const toggleProduct = async (_: ActionState, form: FormData) => run(form, 'products.write', z.object({ id, active: z.enum(['true', 'false']) }), async (a, d) => { await products.update(a, d.id, { active: d.active === 'true' }); return { message: d.active === 'true' ? 'Produkt ist wieder kaufbar' : 'Produkt pausiert' }; });
export const removeProduct = async (_: ActionState, form: FormData) => run(form, 'products.write', z.object({ id }), async (a, d) => { await products.remove(a, d.id); return { message: 'Produkt gelöscht' }; });

export const createProject = async (_: ActionState, form: FormData) => run(form, 'projects.write', z.object({ name: must(80, 'Wie heißt das Projekt?'), description: text(300), websiteUrl: urlOpt }), async (a, d) => {
  const p = await projects.create(a, filled(d));
  return { message: 'Projekt angelegt', goto: `/projects/${p.id}` };
});
export const updateProject = async (_: ActionState, form: FormData) => run(form, 'projects.write', z.object({ id, name: must(80, 'Wie heißt das Projekt?'), description: text(300), websiteUrl: urlOpt, supportEmail: emailOpt, logoUrl: urlOpt, primaryColor: hex, accentColor: hex }), async (a, { id: key, ...d }) => { await projects.update(a, key, d); return { message: 'Projekt gespeichert' }; });
export const updateCheckout = async (_: ActionState, form: FormData) => run(form, 'projects.write', z.object({ id, successUrl: urlOpt, cancelUrl: urlOpt, allowedMethods: z.array(z.string().max(40)).default([]) }), async (a, { id: key, ...d }) => { await projects.update(a, key, d); return { message: 'Bezahlseite gespeichert' }; });
export const toggleProject = async (_: ActionState, form: FormData) => run(form, 'projects.write', z.object({ id, active: z.enum(['true', 'false']) }), async (a, d) => { await projects.update(a, d.id, { active: d.active === 'true' }); return { message: d.active === 'true' ? 'Projekt ist aktiv' : 'Projekt pausiert' }; });
export const removeProject = async (_: ActionState, form: FormData) => run(form, 'projects.write', z.object({ id }), async (a, d) => { await projects.remove(a, d.id); return { message: 'Projekt gelöscht', goto: '/projects' }; });
