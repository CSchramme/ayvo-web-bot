import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect } from 'vitest';
import type { Actor, Env, RoleKey } from '@/server/contract';
import { apiKeys, auth, projects, users } from '@/server';
import { API_SCOPES } from '@/server/permissions';
import { request } from './request';

export const PASSWORD = 'Korrekt-Pferd-Batterie-9';
export async function setupOwner(demoData = false): Promise<Actor> {
  await auth.setup({ setupToken: process.env.SETUP_TOKEN!, name: 'Olga Owner', email: 'owner@example.com', password: PASSWORD, demoData });
  return (await auth.current())!;
}
/** Legt eine Person an und meldet sie an */
export async function person(owner: Actor, role: RoleKey, projectIds: string[] = []): Promise<Actor> {
  const mail = `${role}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  await users.create(owner, { name: `Test ${role}`, email: mail, role, password: PASSWORD, projectIds });
  request.cookies.clear();
  expect(await auth.login({ email: mail, password: PASSWORD })).toEqual({ ok: true });
  return (await auth.current())!;
}
export const project = (a: Actor, name = 'Testprojekt') => projects.create(a, { name });
export const keyFor = async (a: Actor, projectId: string, environment: Env, permissions: string[] = [...API_SCOPES]) => (await apiKeys.create(a, { projectId, name: 'Test', environment, permissions })).secret;

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
export async function call(h: Handler, i: { key?: string; method?: string; path?: string; body?: unknown; params?: Record<string, string>; headers?: Record<string, string> }) {
  const method = i.method ?? (i.body !== undefined ? 'POST' : 'GET');
  const res = await h(new Request(`http://localhost:3200/api/v1${i.path ?? '/x'}`, { method, headers: { 'x-forwarded-for': '198.51.100.4', ...(i.key ? { authorization: `Bearer ${i.key}` } : {}), ...(i.body !== undefined ? { 'content-type': 'application/json' } : {}), ...i.headers }, ...(i.body !== undefined ? { body: JSON.stringify(i.body) } : {}) }), { params: Promise.resolve(i.params ?? {}) });
  return { status: res.status, headers: res.headers, json: (await res.json()) as any };
}
/** Empfänger für ausgehende Webhooks */
export async function receiver() {
  const got: { headers: Record<string, string | string[] | undefined>; body: string }[] = [], state = { status: 200 };
  const s = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { got.push({ headers: req.headers, body: b }); res.writeHead(state.status, state.status === 302 ? { location: 'http://127.0.0.1:1/' } : {}); res.end('ok'); }); });
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return { got, state, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/hook`, stop: () => new Promise((ok) => { s.closeAllConnections(); s.close(ok); }) };
}
export const codeOf = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { code?: string }).code ?? String(e); } };
