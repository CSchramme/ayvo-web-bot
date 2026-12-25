import { lookup as dnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { env } from '../env';
import { AppError } from '../errors';

// Schutz vor Anfragen ins eigene Netz (SSRF). IPv4: Sperrliste aller besonderen Bereiche. IPv6: nur öffentliche Adressen, ohne Übergangsbereiche, in denen eine IPv4 steckt.
const v4 = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.31.196.0', 24], ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4], ['168.63.129.16', 32]] as const) v4.addSubnet(net, bits, 'ipv4');
const v6ok = new BlockList(); v6ok.addSubnet('2000::', 3, 'ipv6');
const v6no = new BlockList();
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['2620:4f:8000::', 48], ['3fff::', 20]] as const) v6no.addSubnet(net, bits, 'ipv6');

export function isPublicIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').split('%')[0]!;
  const kind = isIP(clean);
  if (kind === 4) return !v4.check(clean, 'ipv4');
  if (kind === 6) return v6ok.check(clean, 'ipv6') && !v6no.check(clean, 'ipv6'); // ::ffff:0:0/96, 64:ff9b::/96, fc00::/7, fe80::/10 und ::1 liegen außerhalb von 2000::/3
  return false;
}
const isLoopback = (ip: string) => ip === '::1' || /^127\./.test(ip);
const blocked = (why: string) => new AppError('webhook_url_blocked', why, 400, { url: why });

export type Resolver = (host: string) => Promise<{ address: string; family: number }[]>;
const resolve: Resolver = (host) => dnsLookup(host, { all: true, verbatim: true });

/** Prüft Adresse und DNS. Gibt die geprüfte IP zurück, zu der dann auch wirklich verbunden wird. */
export async function checkUrl(raw: string, resolver: Resolver = resolve): Promise<{ url: URL; address: string; family: number }> {
  let url: URL;
  try { url = new URL(raw); } catch { throw blocked('Die Adresse ist ungültig.'); }
  const insecure = env().ALLOW_INSECURE_WEBHOOKS && env().NODE_ENV !== 'production';
  if (url.protocol !== 'https:' && !(insecure && url.protocol === 'http:')) throw blocked('Die Adresse muss mit https beginnen.');
  if (url.username || url.password) throw blocked('Zugangsdaten gehören nicht in die Adresse.');
  if (url.href.length > 2000) throw blocked('Die Adresse ist zu lang.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let list: { address: string; family: number }[];
  if (isIP(host)) list = [{ address: host, family: isIP(host) }];
  else {
    try { list = await resolver(host); } catch { throw blocked('Zu dieser Adresse gibt es keinen DNS-Eintrag.'); }
  }
  // Eine einzige interne Adresse genügt zur Ablehnung, sonst ließe sich per DNS zwischen beiden wechseln.
  if (!list.length || !list.every((a) => isPublicIp(a.address) || (insecure && isLoopback(a.address)))) throw blocked('Diese Adresse zeigt in ein internes Netz und ist nicht erlaubt.');
  return { url, address: list[0]!.address, family: list[0]!.family };
}

/** POST an eine fremde Adresse: verbindet nur zur geprüften IP, folgt keiner Weiterleitung, liest höchstens wenig. */
export async function safePost(raw: string, body: string, headers: Record<string, string>, timeoutMs = 10_000, resolver?: Resolver): Promise<{ status: number; ms: number }> {
  const { url, address, family } = await checkUrl(raw, resolver);
  const started = performance.now();
  return new Promise((ok, no) => {
    const mod = url.protocol === 'https:' ? https : http;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const req = mod.request({
      host: address, family, port: url.port || (url.protocol === 'https:' ? 443 : 80), path: `${url.pathname}${url.search}`, method: 'POST', agent: false,
      headers: { ...headers, host: url.host, 'content-length': Buffer.byteLength(body), connection: 'close' },
      ...(url.protocol === 'https:' ? { servername: isIP(host) ? '' : host, minVersion: 'TLSv1.2' as const } : {}),
    }, (res) => {
      const status = res.statusCode ?? 0;
      let size = 0;
      const done = () => { clearTimeout(timer); ok({ status, ms: Math.round(performance.now() - started) }); };
      res.on('data', (c: Buffer) => { size += c.length; if (size > 64 * 1024) res.destroy(); });
      res.on('close', done); res.on('error', done);
    });
    const timer = setTimeout(() => req.destroy(new Error('Zeitüberschreitung')), timeoutMs);
    req.on('error', (e) => { clearTimeout(timer); no(e); });
    req.end(body);
  });
}
