import { env } from '../env';
import { AppError } from '../errors';
import { log } from '../log';

// Anmeldung mit Discord (OAuth2, nur "identify"). Das Zugriffstoken wird einmal benutzt und nicht gespeichert.
export const discordReady = () => !!(env().DISCORD_CLIENT_ID && env().DISCORD_CLIENT_SECRET);
const callback = () => `${env().APP_URL}/auth/callback`;
const ID = /^\d{17,20}$/;
export function discordId(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!ID.test(s)) throw new AppError('validation_error', 'Das ist keine Discord-ID.', 400, { discordId: 'Eine Discord-ID hat 17 bis 20 Ziffern' });
  return s;
}
function app() {
  const { DISCORD_CLIENT_ID: id, DISCORD_CLIENT_SECRET: secret } = env();
  if (!id || !secret) throw new AppError('login_disabled', 'DISCORD_CLIENT_ID und DISCORD_CLIENT_SECRET fehlen in der .env.', 503);
  return { id, secret };
}
export const authorizeUrl = (state: string) => `${env().DISCORD_URL}/oauth2/authorize?${new URLSearchParams({ client_id: app().id, response_type: 'code', redirect_uri: callback(), scope: 'identify', state })}`;

/** Tauscht den Code gegen die Person. Fehler nennen nie Code, Token oder Geheimnis. */
export async function fetchDiscordUser(code: string): Promise<{ id: string; name: string }> {
  const { id, secret } = app(), base = `${env().DISCORD_URL}/api`;
  const down = () => new AppError('discord_unavailable', 'Discord antwortet gerade nicht.', 502);
  const ask = async (path: string, init: RequestInit) => {
    let r: Response;
    try { r = await fetch(base + path, { ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000) }); } catch { throw down(); }
    if (!r.ok) { log.warn('Discord lehnt die Anmeldung ab', { path, status: r.status }); throw r.status >= 500 || r.status === 429 ? down() : new AppError('discord_rejected', 'Discord hat die Anmeldung abgelehnt.', 400); }
    return (await r.json().catch(() => { throw down(); })) as Record<string, unknown>;
  };
  const token = await ask('/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'authorization_code', code, redirect_uri: callback() }) });
  if (typeof token.access_token !== 'string') throw down();
  const me = await ask('/users/@me', { headers: { authorization: `Bearer ${token.access_token}` } });
  if (typeof me.id !== 'string' || !ID.test(me.id) || me.bot) throw new AppError('discord_rejected', 'Discord hat die Anmeldung abgelehnt.', 400);
  return { id: me.id, name: String(me.global_name || me.username || 'Owner').slice(0, 100) };
}
