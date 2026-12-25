import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

// Verteilt die Adressen (payment., api.payment., hooks.payment., docs.payment.) und setzt die Content-Security-Policy mit Nonce.
// Sind API_URL, HOOKS_URL oder DOCS_URL nicht gesetzt, läuft alles unter einer Adresse.
const host = (v: string | undefined) => { try { return v ? new URL(v).host.toLowerCase() : null; } catch { return null; } };

function policy(nonce: string, https: boolean) {
  const dev = process.env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'", // style-Attribute (Projektfarben, Diagramme) lassen sich nicht mit Nonce versehen
    "img-src 'self' data: blob: https:", // Projektlogos liegen bei den Projekten
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws: wss:' : ''}`,
    "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "frame-src 'none'",
    "form-action 'self' https://*.mollie.com", // ohne JavaScript leitet das Formular der Bezahlseite zu Mollie weiter
    ...(https && !dev ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
const gone = () => Response.json({ success: false, error: { code: 'not_found', message: 'Hier gibt es nichts.' } }, { status: 404, headers: { 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" } });

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname, me = (req.headers.get('host') ?? '').toLowerCase();
  const app = host(process.env.APP_URL), apiHost = host(process.env.API_URL), hooksHost = host(process.env.HOOKS_URL), docsHost = host(process.env.DOCS_URL);
  if (me !== app) {
    if (me === apiHost && me === hooksHost) { if (!path.startsWith('/api/') && !path.startsWith('/hooks/')) return gone(); }
    else if (me === apiHost) { if (!path.startsWith('/api/')) return gone(); }
    else if (me === hooksHost) { if (!path.startsWith('/hooks/') && path !== '/api/health') return gone(); }
  }
  if (path.startsWith('/api/') || path.startsWith('/hooks/')) return NextResponse.next();

  const nonce = randomBytes(18).toString('base64'), csp = policy(nonce, !!process.env.APP_URL?.startsWith('https:'));
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);
  let res: NextResponse;
  if (me === docsHost && me !== app && !path.startsWith('/docs')) {
    if (path === '/') { const u = req.nextUrl.clone(); u.pathname = '/docs'; res = NextResponse.rewrite(u, { request: { headers } }); }
    else if (/\.[a-z0-9]{2,5}$/i.test(path)) res = NextResponse.next({ request: { headers } });
    else return NextResponse.redirect(new URL(path + req.nextUrl.search, process.env.APP_URL));
  } else res = NextResponse.next({ request: { headers } });
  res.headers.set('content-security-policy', csp);
  return res;
}
export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
