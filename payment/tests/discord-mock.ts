// Nachgebautes Discord: Der Code ist die Discord-ID, das Token auch.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
export const discord = { fail: null as null | (() => number), seen: [] as string[] };
const s = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  const json = (code: number, o: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  discord.seen.push(`${req.method} ${req.url} ${b}`);
  if (discord.fail) return json(discord.fail(), {});
  if (req.url === '/api/oauth2/token') { const q = new URLSearchParams(b); return q.get('client_secret') === process.env.DISCORD_CLIENT_SECRET && q.get('redirect_uri') === `${process.env.APP_URL}/auth/callback` ? json(200, { access_token: q.get('code') }) : json(401, {}); }
  const id = (req.headers.authorization ?? '').replace('Bearer ', '');
  json(id ? 200 : 401, { id, username: 'nutzer', global_name: id === process.env.OWNER_DISCORD_IDS ? 'Olga Owner' : null });
}); });
await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); s.unref();
export const discordUrl = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
