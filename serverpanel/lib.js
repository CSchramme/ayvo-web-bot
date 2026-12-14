// Reine Hilfen der Server-Verwaltung (ohne Netzwerk), damit test.js sie prüfen kann.
import { createHmac, timingSafeEqual } from 'node:crypto';

/** Sitzung als "<id>.<ablauf>.<signatur>" (HMAC-SHA256 mit SESSION_SECRET). */
export const sign = (secret, id, ttlMs, now = Date.now()) => {
  const body = `${id}.${now + ttlMs}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
};
export const verify = (secret, token, now = Date.now()) => {
  const [id, exp, sig] = String(token ?? '').split('.');
  if (!id || !exp || !sig) return null;
  const want = createHmac('sha256', secret).update(`${id}.${exp}`).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b) && Number(exp) > now ? id : null;
};

/** Docker-Logs ohne TTY sind gemultiplext: je Block 8 Byte Kopf (Strom, 3 x 0, Länge) und dann der Text. */
export const demux = (buf) => {
  let out = '', i = 0;
  while (i + 8 <= buf.length && buf[i] <= 2 && buf[i + 1] === 0 && buf[i + 2] === 0 && buf[i + 3] === 0) {
    const len = buf.readUInt32BE(i + 4);
    out += buf.subarray(i + 8, i + 8 + len).toString('utf8');
    i += 8 + len;
  }
  return i === 0 ? buf.toString('utf8') : out; // mit TTY: Klartext
};

/** Nur Container aus services.json sind steuerbar; alles andere auf dem Server bleibt unberührt. */
export const findService = (services, name) => services.find((s) => s.container === name) ?? null;
export const ACTIONS = ['start', 'stop', 'restart'];
