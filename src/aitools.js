// Werkzeuge für Ayvo AI (nur Team): Websuche, Seite lesen, Rechnen, Uhrzeit, Discord-Zahlen.
// Anbieterunabhängig: Das Modell schreibt <tool>{"name":...,"args":{...}}</tool>, der Server führt es aus und gibt das Ergebnis zurück.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ayvoChat } from './aihub.js';

const MAX_STEPS = 5;
const UA = 'Mozilla/5.0 (compatible; AyvoAI/1.0)';
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)} …` : s);

export const TOOL_PROMPT = `

Du hast Werkzeuge. Brauchst du eines, antworte NUR mit genau einem Aufruf und sonst nichts:
<tool>{"name":"NAME","args":{...}}</tool>
Du bekommst das Ergebnis als nächste Nachricht und kannst weitere Aufrufe machen (höchstens ${MAX_STEPS}). Antwortest du ohne Aufruf, ist das deine endgültige Antwort an die Person.
Werkzeuge:
- websuche {"query":"..."}: sucht im Web (Titel, Link, Auszug). Nutze sie für alles Aktuelle oder Unsichere.
- lies_seite {"url":"https://..."}: lädt eine Webseite als Text.
- rechne {"ausdruck":"(12+3)*4/5"}: rechnet genau.
- uhrzeit {}: aktuelles Datum und Uhrzeit (Berlin).
- discord_zahlen {}: Mitglieder, Online, Sprachkanal, Boosts und offene Tickets des Ayvo-Servers.
Erfinde keine Suchergebnisse. Nenne bei Antworten aus dem Web am Ende die Quellen als Links.`;

// ---------- Schutz: nur öffentliche Adressen laden ----------
const priv = (ip) => {
  if (isIP(ip) === 6) { const v = ip.toLowerCase(); return v === '::1' || v === '::' || /^(fc|fd|fe[89ab])/.test(v) || (v.startsWith('::ffff:') && priv(v.slice(7))); }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
};
async function publicUrl(u) {
  const x = new URL(u);
  if (!/^https?:$/.test(x.protocol)) throw new Error('Nur http- und https-Adressen.');
  if (x.username || x.password) throw new Error('Adressen mit Zugangsdaten sind nicht erlaubt.');
  const ips = isIP(x.hostname.replace(/^\[|\]$/g, '')) ? [x.hostname.replace(/^\[|\]$/g, '')] : (await lookup(x.hostname, { all: true })).map((r) => r.address);
  if (!ips.length || ips.some(priv)) throw new Error('Diese Adresse ist nicht erreichbar.');
  return x;
}
/** Lädt eine Seite, folgt höchstens 3 Weiterleitungen (jede wird neu geprüft), liest höchstens 1 MB. */
async function get(u, extra = {}) {
  let url = u;
  for (let i = 0; i < 4; i++) {
    const x = await publicUrl(url);
    const r = await fetch(x, { redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': UA, 'Accept-Language': 'de,en;q=0.8', ...extra } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), x).href; continue; }
    if (!r.ok) throw new Error(`Die Seite antwortet mit ${r.status}.`);
    const reader = r.body.getReader(); const parts = []; let size = 0;
    while (size < 1_000_000) { const { done, value } = await reader.read(); if (done) break; parts.push(value); size += value.length; }
    reader.cancel().catch(() => {});
    return { url, type: r.headers.get('content-type') ?? '', text: Buffer.concat(parts).toString('utf8') };
  }
  throw new Error('Zu viele Weiterleitungen.');
}
const strip = (h) => h.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

// ---------- Werkzeuge ----------
async function search(q) {
  if (process.env.BRAVE_API_KEY) {
    const r = await fetch(`https://api.search.brave.com/res/v1/web/search?${new URLSearchParams({ q, count: '6', search_lang: 'de' })}`, { headers: { 'X-Subscription-Token': process.env.BRAVE_API_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`Die Suche antwortet mit ${r.status}.`);
    const j = await r.json();
    return (j.web?.results ?? []).slice(0, 6).map((x) => `${x.title}\n${x.url}\n${strip(x.description ?? '')}`).join('\n\n') || 'Keine Treffer.';
  }
  // ohne Schlüssel: die einfache Ergebnisseite von DuckDuckGo
  const { text } = await get(`https://html.duckduckgo.com/html/?${new URLSearchParams({ q })}`);
  const out = [...text.matchAll(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)].slice(0, 6).map((m) => {
    const href = decodeURIComponent((/uddg=([^&]+)/.exec(m[1]) ?? [])[1] ?? m[1]);
    return `${strip(m[2])}\n${href}\n${strip(m[3])}`;
  });
  if (!out.length) throw new Error('Keine Treffer oder die Suche ist gerade blockiert. Für eine zuverlässige Suche BRAVE_API_KEY in der .env setzen.');
  return out.join('\n\n');
}
const calc = (s) => {
  const e = String(s).replace(/,/g, '.').replace(/\^/g, '**').replace(/×/g, '*').replace(/÷/g, '/');
  if (!/^[\d\s+\-*/().%e]+$/i.test(e) || e.length > 200) throw new Error('Nur Zahlen und + - * / ^ % ( ) erlaubt.');
  const v = Function(`"use strict"; return (${e});`)(); // nur Ziffern und Rechenzeichen, siehe Prüfung oben
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('Das Ergebnis ist keine Zahl.');
  return String(Math.round(v * 1e10) / 1e10);
};
const TOOLS = {
  websuche: { label: (a) => `Websuche: ${clip(String(a.query ?? ''), 60)}`, run: (a, ctx) => search(String(a.query ?? '').slice(0, 300)) },
  lies_seite: { label: (a) => `Liest ${clip(String(a.url ?? ''), 60)}`, run: async (a) => { const p = await get(String(a.url ?? '')); return clip(/html|text/.test(p.type) || !p.type ? strip(p.text) : 'Das ist keine Textseite.', 6000); } },
  rechne: { label: (a) => `Rechnet ${clip(String(a.ausdruck ?? ''), 40)}`, run: async (a) => calc(a.ausdruck) },
  uhrzeit: { label: () => 'Prüft die Uhrzeit', run: async () => new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'full', timeStyle: 'medium' }) },
  discord_zahlen: { label: () => 'Fragt Discord-Zahlen ab', run: async (a, ctx) => JSON.stringify(await ctx.stats()) },
};

/** Chat mit Werkzeugen. Gibt { text, model, tokens, steps } zurück. Fehler eines Werkzeugs gehen als Text ans Modell zurück. */
export async function chatWithTools(body, ctx, budget = Infinity) {
  const msgs = [...body.messages]; let tokens = 0; const steps = [];
  for (let i = 0; i <= MAX_STEPS; i++) {
    const left = budget - tokens; // Limit der Person: kein weiterer Schritt, wenn nichts mehr übrig ist
    if (i > 0 && left < 400) return { text: 'Dein Token-Limit reicht für weitere Schritte nicht mehr. Hier ist der bisherige Stand der Recherche.', model: body.model, tokens, steps };
    const r = await ayvoChat({ ...body, messages: msgs }, TOOL_PROMPT, Number.isFinite(left) ? Math.max(64, Math.min(2000, left)) : 0);
    tokens += r.tokens;
    const m = /<tool>\s*(\{[\s\S]*?\})\s*<\/tool>/.exec(r.text);
    if (!m || i === MAX_STEPS) return { text: r.text.replace(/<tool>[\s\S]*?<\/tool>/g, '').trim() || 'Ich konnte dazu keine Antwort finden.', model: r.model, tokens, steps };
    let call; try { call = JSON.parse(m[1]); } catch { call = {}; }
    const tool = TOOLS[call.name], args = call.args && typeof call.args === 'object' ? call.args : {};
    let result;
    if (!tool) result = `Unbekanntes Werkzeug. Es gibt: ${Object.keys(TOOLS).join(', ')}.`;
    else { try { result = clip(await tool.run(args, ctx), 7000); steps.push({ label: tool.label(args), ok: true }); } catch (err) { result = `Fehler: ${err.message}`; steps.push({ label: tool.label(args), ok: false }); } }
    msgs.push({ role: 'assistant', content: m[0] }, { role: 'user', content: `[Ergebnis von ${call.name}]\n${result}` });
  }
}
export const _test = { priv, calc, strip, publicUrl };
