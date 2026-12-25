'use server';
import { z } from 'zod';
import { AppError, apiKeys, demo, provider, users, webhooks } from '@/server';
import { API_SCOPES, WEBHOOK_EVENTS } from '@/server/permissions';
import { run } from '@/lib/action';
import type { ActionState } from '@/lib/action-state';
import { dayEnd } from '@/lib/range';
import { DELIVERY_STATUS } from '@/lib/format';
import { email, id, must, url } from '@/lib/schema';

const envs = z.enum(['DEMO', 'TEST', 'LIVE']);
const onOff = z.object({ id, active: z.enum(['true', 'false']) });
const KEY_HINT = 'Der Schlüssel wird nur jetzt angezeigt. Kopier ihn und leg ihn in den Umgebungsvariablen deines Servers ab, nie im Browser-Code.';
const HOOK_HINT = 'Das Signaturgeheimnis wird nur jetzt angezeigt. Damit prüft dein Server, ob ein Webhook wirklich von Ayvo Payment kommt.';

export const createKey = async (_: ActionState, form: FormData) => run(form, 'apikeys.write', z.object({ projectId: z.string().min(1, 'Wähl ein Projekt.'), name: must(60, 'Gib dem Schlüssel einen Namen, zum Beispiel „Server Shop“.'), environment: envs, permissions: z.array(z.enum(API_SCOPES)).min(1, 'Wähl mindestens ein Recht.').default([]), expiresAt: z.string().optional() }), async (a, d) => {
  if (!d.permissions.length) throw new AppError('invalid_input', 'Prüf die markierten Felder.', 422, { permissions: 'Wähl mindestens ein Recht.' });
  const expiresAt = dayEnd(d.expiresAt);
  const r = await apiKeys.create(a, { projectId: d.projectId, name: d.name, environment: d.environment, permissions: d.permissions, ...(expiresAt ? { expiresAt } : {}) });
  return { secret: { label: r.key.name, value: r.secret, hint: KEY_HINT } };
});
export const rotateKey = async (_: ActionState, form: FormData) => run(form, 'apikeys.write', z.object({ id }), async (a, d) => { const r = await apiKeys.rotate(a, d.id); return { secret: { label: r.key.name, value: r.secret, hint: KEY_HINT } }; });
export const toggleKey = async (_: ActionState, form: FormData) => run(form, 'apikeys.write', onOff, async (a, d) => { await apiKeys.setActive(a, d.id, d.active === 'true'); return { message: d.active === 'true' ? 'Schlüssel freigegeben' : 'Schlüssel gesperrt' }; });
export const removeKey = async (_: ActionState, form: FormData) => run(form, 'apikeys.write', z.object({ id }), async (a, d) => { await apiKeys.remove(a, d.id); return { message: 'Schlüssel gelöscht' }; });

const hook = { url: url('Wohin sollen wir die Ereignisse schicken?'), events: z.array(z.enum(WEBHOOK_EVENTS)).default([]) };
const needEvents = (list: string[]) => { if (!list.length) throw new AppError('invalid_input', 'Prüf die markierten Felder.', 422, { events: 'Wähl mindestens ein Ereignis.' }); };
export const createWebhook = async (_: ActionState, form: FormData) => run(form, 'webhooks.write', z.object({ projectId: z.string().min(1, 'Wähl ein Projekt.'), environment: envs, ...hook }), async (a, d) => {
  needEvents(d.events);
  const r = await webhooks.create(a, d);
  return { secret: { label: 'Signaturgeheimnis', value: r.secret, hint: HOOK_HINT } };
});
export const updateWebhook = async (_: ActionState, form: FormData) => run(form, 'webhooks.write', z.object({ id, ...hook }), async (a, d) => { needEvents(d.events); await webhooks.update(a, d.id, { url: d.url, events: d.events }); return { message: 'Webhook gespeichert' }; });
export const toggleWebhook = async (_: ActionState, form: FormData) => run(form, 'webhooks.write', onOff, async (a, d) => { await webhooks.update(a, d.id, { active: d.active === 'true' }); return { message: d.active === 'true' ? 'Webhook ist an' : 'Webhook ist aus' }; });
export const rotateWebhook = async (_: ActionState, form: FormData) => run(form, 'webhooks.write', z.object({ id }), async (a, d) => { const r = await webhooks.rotateSecret(a, d.id); return { secret: { label: 'Neues Signaturgeheimnis', value: r.secret, hint: HOOK_HINT } }; });
export const removeWebhook = async (_: ActionState, form: FormData) => run(form, 'webhooks.write', z.object({ id }), async (a, d) => { await webhooks.remove(a, d.id); return { message: 'Webhook gelöscht' }; });
const told = (r: { status: keyof typeof DELIVERY_STATUS; responseStatus: number | null; error: string | null }) => (r.status === 'DELIVERED' ? `Angekommen, Antwort ${r.responseStatus ?? 200}` : `Nicht angekommen: ${r.error ?? (r.responseStatus ? `Antwort ${r.responseStatus}` : DELIVERY_STATUS[r.status].label)}`);
export const testWebhook = async (_: ActionState, form: FormData) => run(form, 'webhooks.write', z.object({ id }), async (a, d) => ({ message: told(await webhooks.sendTest(a, d.id)) }));
export const retryDelivery = async (_: ActionState, form: FormData) => run(form, 'webhooks.write', z.object({ id }), async (a, d) => ({ message: told(await webhooks.retry(a, d.id)) }));

// Zahlungsanbieter
export const saveProviderKey = async (_: ActionState, form: FormData) => run(form, 'provider.manage', z.object({ key: z.string().regex(/^(test|live)_[A-Za-z0-9]{10,}$/, 'Ein Mollie-Schlüssel beginnt mit test_ oder live_.') }), async (a, d) => {
  const s = await provider.saveKey(a, d.key);
  const which = d.key.startsWith('live_') ? s.live : s.test;
  if (which.error) throw new AppError('provider_error', which.error, 422, { key: which.error });
  return { message: d.key.startsWith('live_') ? 'Live-Schlüssel gespeichert. Echte Zahlungen brauchen noch die Freigabe.' : `Testschlüssel geprüft und gespeichert${s.mode === 'TEST' ? '. Der Testmodus ist aktiv.' : ''}` };
});
export const removeProviderKey = async (_: ActionState, form: FormData) => run(form, 'provider.manage', z.object({ which: z.enum(['TEST', 'LIVE']) }), async (a, d) => { const s = await provider.removeKey(a, d.which); return { message: `Schlüssel entfernt. Aktiv ist jetzt ${s.mode}.` }; });
export const checkProvider = async (_: ActionState, form: FormData) => run(form, 'provider.manage', z.object({}), async (a) => { const s = await provider.check(a); if (!s.healthy) throw new AppError('provider_error', s.error ?? 'Mollie antwortet nicht.', 502); return { message: s.mode === 'DEMO' && !s.test.configured && !s.live.configured ? 'Demo läuft, kein Schlüssel hinterlegt' : 'Verbindung zu Mollie steht' }; });
export const setMode = async (_: ActionState, form: FormData) => run(form, 'provider.manage', z.object({ mode: envs, password: z.string().optional(), confirm: z.string().optional() }), async (a, d) => {
  if (d.mode === 'LIVE') {
    if (!a.permissions.includes('provider.live')) throw new AppError('forbidden', 'Echte Zahlungen kann nur ein Owner freigeben.', 403);
    if (d.confirm !== 'LIVE') throw new AppError('invalid_input', 'Prüf die markierten Felder.', 422, { confirm: 'Tippe LIVE in Großbuchstaben.' });
    if (!d.password) throw new AppError('invalid_input', 'Prüf die markierten Felder.', 422, { password: 'Gib dein Passwort ein.' });
  }
  const s = await provider.setMode(a, { mode: d.mode, ...(d.mode === 'LIVE' ? { password: String(form.get('password')), confirm: d.confirm } : {}) });
  return { message: s.mode === 'LIVE' ? 'Live ist an. Ab jetzt fließt echtes Geld.' : s.mode === 'TEST' ? 'Testmodus ist an' : 'Demo-Modus ist an' };
});

// Personen
const role = z.enum(['owner', 'admin', 'developer', 'support']);
export const createUser = async (_: ActionState, form: FormData) => run(form, 'users.manage', z.object({ name: must(80, 'Wie heißt die Person?'), email, role, password: z.string().min(12, 'Mindestens 12 Zeichen.'), projectIds: z.array(z.string()).default([]) }), async (a, d) => { await users.create(a, { ...d, password: String(form.get('password')) }); return { message: 'Person angelegt' }; });
export const updateUser = async (_: ActionState, form: FormData) => run(form, 'users.manage', z.object({ id, name: must(80, 'Wie heißt die Person?'), role: role.optional(), projectIds: z.array(z.string()).default([]) }), async (a, { id: key, ...d }) => { await users.update(a, key, d); return { message: 'Person gespeichert' }; });
export const toggleUser = async (_: ActionState, form: FormData) => run(form, 'users.manage', onOff, async (a, d) => { await users.update(a, d.id, { active: d.active === 'true' }); return { message: d.active === 'true' ? 'Zugang freigegeben' : 'Zugang gesperrt' }; });
export const removeUser = async (_: ActionState, form: FormData) => run(form, 'users.manage', z.object({ id }), async (a, d) => { await users.remove(a, d.id); return { message: 'Person entfernt' }; });

// Demo-Daten
export const seedDemo = async (_: ActionState, form: FormData) => run(form, 'demo.manage', z.object({}), async (a) => { await demo.seed(a); return { message: 'Beispieldaten geladen' }; });
export const resetDemo = async (_: ActionState, form: FormData) => run(form, 'demo.manage', z.object({}), async (a) => { await demo.reset(a); return { message: 'Demo-Daten zurückgesetzt' }; });
