// KI-Hub: eine eigene, OpenAI-kompatible Schnittstelle (api.<domain>/v1/chat/completions), hinter der beliebig viele Anbieter hängen:
// OpenAI (ChatGPT), Anthropic (Claude), Google (Gemini) und alles, was das OpenAI-Format spricht (zum Beispiel Nexlo, chat.nexlolabs.eu).
// Anbieter und Modellnamen pflegt das Management in der Verwaltung. Clients bekommen eigene Hub-Schlüssel (nur als Hash gespeichert), mit Monatslimit.
// Schlüssel der Anbieter liegen verschlüsselt in state.json. Nur Text: keine Bilder, keine Werkzeuge. stream:true wird als ein einzelner Block geliefert.
import { createHash, randomBytes } from 'node:crypto';
import { limited, seal, unseal } from './mail.js';
import { save, state } from './ui.js';

state.aiHub ??= {};
const H = state.aiHub;
H.providers ??= {}; H.keys ??= {};
const secret = process.env.SHOP_SECRET || process.env.VAULT_SECRET || process.env.MAIL_SECRET;
const KEY = secret ? createHash('sha256').update(secret).digest() : null;
const sha = (s) => createHash('sha256').update(s).digest('hex');

/** Vorlagen für „Anbieter hinzufügen“. up = Modellname beim Anbieter, id = Name, den Clients benutzen. Die Namen kann das Management ändern. */
export const PRESETS = {
  openai: { name: 'OpenAI (ChatGPT)', type: 'openai', baseUrl: 'https://api.openai.com/v1', models: [{ id: 'gpt-4o-mini', up: 'gpt-4o-mini' }, { id: 'gpt-4.1-mini', up: 'gpt-4.1-mini' }, { id: 'gpt-4o', up: 'gpt-4o' }] },
  nexlo: { name: 'Nexlo (Gry)', type: 'openai', baseUrl: 'https://chat.nexlolabs.eu/v1', models: [{ id: 'gry-flash', up: 'gry-flash' }] },
  anthropic: { name: 'Anthropic (Claude)', type: 'anthropic', baseUrl: 'https://api.anthropic.com', models: [{ id: 'claude-sonnet-5-5', up: 'claude-sonnet-5-5' }, { id: 'claude-haiku-5-5', up: 'claude-haiku-5-5' }] },
  gemini: { name: 'Google (Gemini)', type: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com', models: [{ id: 'gemini-2.5-flash', up: 'gemini-2.5-flash' }, { id: 'gemini-2.5-pro', up: 'gemini-2.5-pro' }] },
};
if (!Object.keys(H.providers).length) { for (const [id, p] of Object.entries(PRESETS)) H.providers[id] = { ...p, key: '', enabled: false }; save(); }

const month = () => new Date().toISOString().slice(0, 7);
const text = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p) => p?.type === 'text').map((p) => p.text).join('\n') : String(c ?? ''));
const fail = (status, message, code = 'hub_error') => Object.assign(new Error(message), { status, code });

// ---------- Umsetzung in die Formate der Anbieter ----------
export function toAnthropic(body, up) {
  const system = body.messages.filter((m) => m.role === 'system').map((m) => text(m.content)).join('\n');
  return {
    model: up, max_tokens: body.max_tokens ?? body.max_completion_tokens ?? 1024, ...(body.temperature != null ? { temperature: Math.min(1, body.temperature) } : {}), ...(system ? { system } : {}),
    messages: body.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: text(m.content) })),
  };
}
export function toGemini(body) {
  const system = body.messages.filter((m) => m.role === 'system').map((m) => text(m.content)).join('\n');
  return {
    contents: body.messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: text(m.content) }] })),
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    generationConfig: { ...(body.temperature != null ? { temperature: body.temperature } : {}), ...(body.max_tokens ?? body.max_completion_tokens ? { maxOutputTokens: body.max_tokens ?? body.max_completion_tokens } : {}) },
  };
}
const reply = (alias, content, finish, inT, outT) => ({
  id: `chatcmpl-${randomBytes(9).toString('hex')}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: alias,
  choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }],
  usage: { prompt_tokens: inT, completion_tokens: outT, total_tokens: inT + outT },
});
export const fromAnthropic = (alias, j) => reply(alias, (j.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join(''), { max_tokens: 'length' }[j.stop_reason] ?? 'stop', j.usage?.input_tokens ?? 0, j.usage?.output_tokens ?? 0);
export const fromGemini = (alias, j) => {
  const c = j.candidates?.[0];
  return reply(alias, (c?.content?.parts ?? []).map((p) => p.text ?? '').join(''), c?.finishReason === 'MAX_TOKENS' ? 'length' : 'stop', j.usageMetadata?.promptTokenCount ?? 0, j.usageMetadata?.candidatesTokenCount ?? 0);
};

async function call(url, headers, payload) {
  let res, raw;
  const signal = AbortSignal.timeout(120_000);
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload), signal });
    raw = await res.text();
  } catch {
    throw fail(504, signal.aborted ? 'Der Anbieter hat nicht rechtzeitig geantwortet.' : 'Der Anbieter ist nicht erreichbar.', 'upstream_unreachable');
  }
  let j;
  try { j = JSON.parse(raw); } catch { j = null; }
  if (!res.ok) throw fail(res.status === 401 || res.status === 403 ? 502 : res.status, `Anbieter meldet Fehler ${res.status}${j?.error?.message ? `: ${String(j.error.message).slice(0, 200)}` : ''}`, 'upstream_error');
  if (!j) throw fail(502, 'Der Anbieter hat keine lesbare Antwort geschickt.', 'upstream_bad');
  return j;
}

/** Findet den Anbieter zum Modellnamen. */
export function findModel(alias) {
  for (const [id, p] of Object.entries(H.providers)) { if (!p.enabled) continue; const m = p.models.find((x) => x.id === alias); if (m) return { id, p, m }; }
  return null;
}
const keyOf = (p) => { try { return p.key ? unseal(p.key, KEY) : ''; } catch { return ''; } };

/** Eine Anfrage im OpenAI-Format an den passenden Anbieter. Gibt die Antwort im OpenAI-Format zurück. */
export async function complete(body) {
  const alias = String(body?.model ?? '');
  if (!alias || !Array.isArray(body?.messages) || !body.messages.length || body.messages.length > 200 || body.messages.some((m) => !m || typeof m.role !== 'string')) {
    throw fail(400, 'model und 1 bis 200 Nachrichten mit Rolle sind erforderlich.', 'invalid_request');
  }
  if (body.stream != null && typeof body.stream !== 'boolean') throw fail(400, 'stream muss ein boolescher Wert sein.', 'invalid_request');
  const hit = findModel(alias);
  if (!hit) throw fail(404, `Das Modell „${alias}“ gibt es nicht oder der Anbieter ist aus.`, 'model_not_found');
  return completeWithProvider(body, hit.p, hit.m);
}

async function completeWithProvider(body, p, m) {
  const alias = m.id, key = keyOf(p);
  if (!key) throw fail(503, 'Für diesen Anbieter ist kein Schlüssel hinterlegt.', 'no_provider_key');
  const base = p.baseUrl.replace(/\/$/, '');
  if (p.type === 'anthropic') return fromAnthropic(alias, await call(`${base}/v1/messages`, { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, toAnthropic(body, m.up)));
  if (p.type === 'gemini') return fromGemini(alias, await call(`${base}/v1beta/models/${encodeURIComponent(m.up)}:generateContent`, { 'x-goog-api-key': key }, toGemini(body)));
  const { stream, ...rest } = body; // eslint-disable-line no-unused-vars
  const j = await call(`${base}/chat/completions`, { Authorization: `Bearer ${key}` }, { ...rest, model: m.up });
  if (!Array.isArray(j.choices) || !j.choices[0]?.message) {
    throw fail(502, 'Der Anbieter hat keine Chat-Antwort geliefert.', 'upstream_bad');
  }
  return { ...j, model: alias };
}

// ---------- Schlüssel der Clients ----------
/** Prüft den Hub-Schlüssel aus dem Header und zählt mit. Wirft bei Fehlern. Gibt den Eintrag zurück. */
export function authorize(header) {
  const tok = String(header ?? '').replace(/^Bearer\s+/i, '').trim();
  const rec = tok && H.keys[sha(tok)];
  if (!rec || rec.revoked) throw fail(401, 'Ungültiger oder gesperrter Schlüssel.', 'invalid_api_key');
  if (limited(`hub:${sha(tok).slice(0, 16)}`, 60, 60_000)) throw fail(429, 'Zu viele Anfragen, bitte langsamer.', 'rate_limit');
  if (rec.month !== month()) Object.assign(rec, { month: month(), tokens: 0 });
  if (rec.limit && rec.tokens >= rec.limit) throw fail(429, 'Das Monatslimit dieses Schlüssels ist erreicht.', 'quota_exceeded');
  return rec;
}
export function record(rec, alias, usage) {
  const total = usage?.total_tokens;
  const n = typeof total === 'number' && Number.isFinite(total) && total >= 0 ? total : 0;
  rec.tokens = (rec.tokens ?? 0) + n; rec.requests = (rec.requests ?? 0) + 1; rec.lastUsed = Date.now();
  const u = (H.usage ??= {}); u[`${month()}:${alias}`] = (u[`${month()}:${alias}`] ?? 0) + n;
  save();
}
export const modelList = () => ({ object: 'list', data: Object.values(H.providers).filter((p) => p.enabled).flatMap((p) => p.models.map((m) => ({ id: m.id, object: 'model', owned_by: p.name }))) });

/** SSE-Antwort aus einer fertigen Antwort (ein Block), für Clients, die stream:true erwarten. */
export function asStream(r) {
  const c = (delta, finish) => `data: ${JSON.stringify({ id: r.id, object: 'chat.completion.chunk', created: r.created, model: r.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  return c({ role: 'assistant', content: r.choices[0].message.content }, null) + c({}, r.choices[0].finish_reason) + 'data: [DONE]\n\n';
}

// ---------- Verwaltung ----------
const SLUG = /^[a-z0-9-]{2,30}$/, ALIAS = /^[\w.:-]{1,60}$/;
const okUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname)); } catch { return false; } };
const view = () => ({
  providers: Object.entries(H.providers).map(([id, p]) => ({ id, name: p.name, type: p.type, baseUrl: p.baseUrl, enabled: p.enabled, hasKey: !!p.key, models: p.models })),
  keys: Object.entries(H.keys).map(([id, k]) => ({ id: id.slice(0, 12), name: k.name, prefix: k.prefix, at: k.at, lastUsed: k.lastUsed ?? null, requests: k.requests ?? 0, tokens: k.month === month() ? k.tokens ?? 0 : 0, limit: k.limit ?? 0, revoked: !!k.revoked })).sort((a, b) => b.at - a.at),
  usage: Object.fromEntries(Object.entries(H.usage ?? {}).filter(([k]) => k.startsWith(month()))), presets: Object.fromEntries(Object.entries(PRESETS).map(([k, p]) => [k, { name: p.name, type: p.type, baseUrl: p.baseUrl, models: p.models }])),
});
const parseModels = (list) => {
  const out = [], seen = new Set();
  for (const m of Array.isArray(list) ? list : []) {
    const id = String(m?.id ?? '').trim(), up = String(m?.up ?? m?.id ?? '').trim();
    if (!ALIAS.test(id) || !ALIAS.test(up)) return null;
    if (!seen.has(id)) { seen.add(id); out.push({ id, up }); }
  }
  return out;
};

/** Verwaltung des Hubs. path: '', 'provider', 'provider/delete', 'key', 'key/revoke', 'test'. Rechte prüft web.js. Gibt [Status, Antwort] zurück. */
export async function hubAdmin(method, path, body) {
  if (!KEY) return [503, { error: 'Es fehlt ein Schlüssel zum Verschlüsseln (SHOP_SECRET, VAULT_SECRET oder MAIL_SECRET in der .env).' }];
  if (method === 'GET') return [200, view()];
  if (method !== 'POST') return [405, { error: 'Methode nicht erlaubt.' }];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [400, { error: 'JSON-Objekt erwartet.' }];
  if (path === 'provider') {
    const id = String(body.id ?? '').trim(), old = H.providers[id];
    if (!SLUG.test(id)) return [400, { error: 'Kennung: 2 bis 30 Zeichen, nur kleine Buchstaben, Zahlen und Bindestrich.' }];
    if (!['openai', 'anthropic', 'gemini'].includes(body.type)) return [400, { error: 'Unbekannter Typ.' }];
    if (!okUrl(body.baseUrl)) return [400, { error: 'Die Adresse muss mit https:// beginnen.' }];
    const models = parseModels(body.models);
    if (!models?.length) return [400, { error: 'Mindestens ein Modell, Namen nur mit Buchstaben, Zahlen und . _ : -' }];
    for (const [oid, p] of Object.entries(H.providers)) if (oid !== id && p.models.some((m) => models.some((x) => x.id === m.id))) return [409, { error: 'Ein Modellname gibt es schon bei einem anderen Anbieter.' }];
    const key = String(body.key ?? '').trim();
    H.providers[id] = { name: String(body.name ?? id).trim().slice(0, 60) || id, type: body.type, baseUrl: String(body.baseUrl).trim().replace(/\/$/, ''), models, enabled: body.enabled !== false, key: key ? seal(key, KEY) : old?.key ?? '' };
    save();
    return [200, view()];
  }
  if (path === 'provider/delete') { delete H.providers[String(body.id)]; save(); return [200, view()]; }
  if (path === 'key') {
    const name = String(body.name ?? '').trim().slice(0, 60);
    if (!name) return [400, { error: 'Bitte einen Namen angeben, damit du den Zugang wiedererkennst.' }];
    const limit = Math.max(0, Math.floor(Number(body.limit) || 0));
    const tok = `ayhub_${randomBytes(24).toString('hex')}`;
    H.keys[sha(tok)] = { name, at: Date.now(), prefix: tok.slice(0, 12), limit, month: month(), tokens: 0, requests: 0 };
    save();
    return [200, { ...view(), created: tok }];
  }
  if (path === 'key/revoke') {
    const id = String(body.id ?? '');
    const hit = /^[a-f0-9]{12}$/.test(id) && Object.entries(H.keys).find(([h]) => h.startsWith(id));
    if (!hit) return [404, { error: 'Zugang nicht gefunden.' }];
    hit[1].revoked = true;
    save();
    return [200, view()];
  }
  if (path === 'test') {
    const id = String(body.id ?? '');
    if (!Object.hasOwn(H.providers, id)) return [404, { error: 'Anbieter nicht gefunden.' }];
    const p = H.providers[id], m = p.models[0];
    const t0 = Date.now();
    try {
      const r = await completeWithProvider({ messages: [{ role: 'user', content: 'Antworte nur mit dem Wort ok.' }], max_tokens: 16 }, p, m);
      return [200, { ok: true, ms: Date.now() - t0, text: text(r.choices[0].message.content).slice(0, 80), model: m.id }];
    } catch (err) { return [200, { ok: false, error: err.message }]; }
  }
  return [404, { error: 'Nicht gefunden.' }];
}
