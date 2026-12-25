// Nachgebaute Mollie-API im selben Prozess. Kein Test spricht mit dem echten Mollie.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

type Row = Record<string, any>;
export class MollieMock {
  payments = new Map<string, Row>(); refunds = new Map<string, Row[]>(); customers = new Map<string, Row>(); subs = new Map<string, Row>(); idem = new Map<string, Row>();
  calls: { method: string; path: string; key: string; body: Row }[] = [];
  validKeys = new Set<string>(); fail: null | ((method: string, path: string) => number | 'hang-up' | null) = null; hideMandates = false; /** Antworten, die nicht ganz zum SDK passen */ oddLinks = false;
  private n = 0; private server!: Server; url = '';
  async start() {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c)); req.on('end', () => {
        const u = new URL(req.url!, 'http://x'), path = u.pathname.replace(/^\/v2/, ''), key = (req.headers.authorization ?? '').replace('Bearer ', ''), body = raw ? JSON.parse(raw) : {}, method = req.method!;
        this.calls.push({ method, path, key, body });
        const send = (status: number, b?: Row) => { res.writeHead(status, { 'content-type': status >= 400 ? 'application/hal+json' : 'application/hal+json' }); res.end(b ? JSON.stringify(b) : undefined); };
        const error = (status: number, detail: string) => send(status, { status, title: 'Fehler', detail, _links: { documentation: { href: 'https://docs.mollie.com', type: 'text/html' } } });
        const f = this.fail?.(method, path);
        if (f === 'hang-up') { this.handle(method, path, key, body, String(req.headers['idempotency-key'] ?? '')); req.socket.destroy(); return; } // gewirkt, aber keine Antwort
        if (f) return error(f, 'Störung');
        if (!this.validKeys.has(key)) return error(401, 'Missing authentication, or failed to authenticate');
        const r = this.handle(method, path, key, body, String(req.headers['idempotency-key'] ?? ''));
        return r ? send(r.status, r.body) : error(404, 'No resource exists with token');
      });
    });
    await new Promise<void>((ok) => this.server.listen(0, '127.0.0.1', ok));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  stop() { return new Promise((ok) => { this.server.closeAllConnections(); this.server.close(ok); }); }
  private id(p: string) { return `${p}_${(++this.n).toString().padStart(4, '0')}Mock`; }
  link = (href: string, type = 'application/hal+json') => ({ href, type });
  private view(p: Row): Row {
    const list = (this.refunds.get(p.id) ?? []).filter((r) => r.status !== 'failed'), sum = list.reduce((t, r) => t + Math.round(Number(r.amount.value) * 100), 0);
    return { ...p, key: undefined, amountRefunded: { currency: p.amount.currency, value: (sum / 100).toFixed(2) }, _links: { self: this.link(`${this.url}/v2/payments/${p.id}`), dashboard: this.link('https://my.mollie.com', 'text/html'), documentation: this.link('https://docs.mollie.com', 'text/html'), ...(p.status === 'open' ? { checkout: this.link(`https://www.mollie.com/checkout/${p.id}`, 'text/html') } : {}) } };
  }
  addPayment(key: string, body: Row, extra: Row = {}): Row {
    const p = { resource: 'payment', id: this.id('tr'), mode: key.startsWith('live_') ? 'live' : 'test', status: 'open', isCancelable: false, sequenceType: 'oneoff', profileId: 'pfl_1', method: null, metadata: null, createdAt: new Date().toISOString(), key, ...body, ...extra };
    this.payments.set(p.id, p); return p;
  }
  private handle(method: string, path: string, key: string, body: Row, idem: string): { status: number; body?: Row } | null {
    const once = (make: () => Row) => { const k = `${key}:${path}:${idem}`; const old = this.idem.get(k); if (old) return { status: 201, body: old }; const b = make(); this.idem.set(k, b); return { status: 201, body: b }; };
    const mine = (id: string) => { const p = this.payments.get(id); return p?.key === key ? p : null; };
    let m: RegExpExecArray | null;
    if (path === '/methods') return { status: 200, body: { count: 3, _embedded: { methods: ['creditcard', 'paypal', 'ideal'].map((id) => ({ resource: 'method', id, description: { creditcard: 'Karte', paypal: 'PayPal', ideal: 'iDEAL' }[id], minimumAmount: { currency: 'EUR', value: '0.01' }, maximumAmount: null, image: { size1x: 'https://x/1', size2x: 'https://x/2', svg: 'https://x/3' }, status: 'activated', _links: { self: this.link('https://x') } })) }, _links: { self: this.link('https://x'), documentation: this.link('https://x', 'text/html') } } };
    if (path === '/payments' && method === 'POST') return once(() => this.view(this.addPayment(key, body, { method: typeof body.method === 'string' ? body.method : null })));
    if ((m = /^\/payments\/(\w+)$/.exec(path))) { const p = mine(m[1]!); if (!p) return null; if (method === 'DELETE') p.status = 'canceled'; return { status: 200, body: this.view(p) }; }
    if ((m = /^\/payments\/(\w+)\/refunds$/.exec(path))) {
      const p = mine(m[1]!); if (!p) return null;
      const view = (r: Row) => ({ ...r, _links: { self: this.link('https://x'), ...(this.oddLinks ? {} : { payment: this.link('https://x') }), documentation: this.link('https://x', 'text/html') } });
      if (method === 'GET') { const l = this.refunds.get(p.id) ?? []; return { status: 200, body: { count: l.length, _embedded: { refunds: l.map(view) }, _links: { self: this.link('https://x'), previous: null, next: null, documentation: this.link('https://x', 'text/html') } } }; }
      return once(() => { const r = { resource: 'refund', id: this.id('re'), mode: p.mode, description: '', paymentId: p.id, status: 'pending', createdAt: new Date().toISOString(), metadata: null, ...body }; this.refunds.set(p.id, [...(this.refunds.get(p.id) ?? []), r]); return view(r); });
    }
    if (path === '/customers') return once(() => { const c = { resource: 'customer', id: this.id('cst'), mode: 'test', locale: null, name: null, metadata: null, createdAt: new Date().toISOString(), ...body, _links: { self: this.link('https://x'), dashboard: this.link('https://x', 'text/html'), documentation: this.link('https://x', 'text/html') } }; this.customers.set(c.id, c); return c; });
    if (/^\/customers\/\w+\/mandates$/.test(path)) return { status: 200, body: { count: 1, _embedded: { mandates: this.hideMandates ? [] : [{ resource: 'mandate', id: 'mdt_1', mode: 'test', status: 'valid', method: 'creditcard', details: {}, signatureDate: null, mandateReference: null, createdAt: new Date().toISOString(), customerId: 'cst', _links: { self: this.link('https://x'), customer: this.link('https://x') } }] }, _links: { self: this.link('https://x'), previous: null, next: null, documentation: this.link('https://x', 'text/html') } } };
    if ((m = /^\/customers\/(\w+)\/subscriptions$/.exec(path)) && method === 'POST') { const customerId = m[1]; return once(() => { const s = { resource: 'subscription', id: this.id('sub'), mode: 'test', status: 'active', times: null, timesRemaining: null, method: null, metadata: null, customerId, createdAt: new Date().toISOString(), nextPaymentDate: body.startDate, ...body, _links: { self: this.link('https://x'), customer: this.link('https://x'), documentation: this.link('https://x', 'text/html') } }; this.subs.set(s.id, s); return s; }); }
    if ((m = /^\/customers\/\w+\/subscriptions\/(\w+)$/.exec(path))) { const s = this.subs.get(m[1]!); if (!s) return null; if (method === 'DELETE') s.status = 'canceled'; return { status: 200, body: s }; }
    return null;
  }
}
export const TEST_KEY = `test_${'a'.repeat(26)}wxyz`, TEST_KEY_2 = `test_${'b'.repeat(26)}wxy2`, LIVE_KEY = `live_${'c'.repeat(26)}live`, LIVE_KEY_2 = `live_${'d'.repeat(26)}liv2`;
