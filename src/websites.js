// websites.<domain>: ein Panel für alle Ayvo-Websites (Shop, Website, Marketplace, Partner, Status, Hinweise). Anmeldung mit Discord, Zugriff pro Person und Bereich.
// Alles dürfen nur Founder, Co-Founder, Discord Manager und Management (wie beim Tresor). Andere bekommen einzelne Bereiche, auch ohne Rolle im Team.
// Die Rechte werden hier bei jeder Anfrage geprüft, die Oberfläche blendet nur aus.
import { contactEmail, setContactEmail } from './legal.js';
import { market, publicKey, shop } from './panellink.js';
import * as texts from './seitentexte.js';
import { close, reply } from './tickets.js';
import { allMessages, plain } from './transcript.js';
import { save, state } from './ui.js';
import { canVault } from './vault.js';
import * as waitlist from './warteliste.js';
import { canPoke } from './statusmessung.js';
import * as more from './weitere.js';

state.websites ??= {};
const S = state.websites;
S.access ??= {}; // userId -> { areas: { orders: 'read' | 'write' }, at, by }
S.log ??= [];

export const AREAS = {
  orders: { site: 'Shop', name: 'Bestellungen', hint: 'enthält Namen und Anschriften' },
  products: { site: 'Shop', name: 'Produkte' },
  messages: { site: 'Shop', name: 'Nachrichten', hint: 'enthält Namen und E-Mail-Adressen' },
  discounts: { site: 'Shop', name: 'Rabattcodes' },
  shop: { site: 'Shop', name: 'Shop-Status' },
  texts: { site: 'Website', name: 'Texte und Seiten' },
  waitlist: { site: 'Website', name: 'Warteliste', hint: 'Bearbeiten erlaubt Newsletter und Export' },
  support: { site: 'Website', name: 'Support', hint: 'enthält Anfragen von Kunden' },
  legal: { site: 'Website', name: 'Rechtstexte' },
  site: { site: 'Website', name: 'Einstellungen' },
  addons: { site: 'Marketplace', name: 'Add-ons' },
  market: { site: 'Marketplace', name: 'Einstellungen' },
  partner: { site: 'Weitere Websites', name: 'Partner-Seite' },
  status: { site: 'Weitere Websites', name: 'Status-Meldungen' },
  hints: { site: 'Weitere Websites', name: 'Hinweise', hint: 'eine Zeile auf Partner, Beta, AI, Team und den anderen Panels' },
};
export const isAdmin = canVault;
export const can = (m, area, write = false) => isAdmin(m) || (Object.hasOwn(AREAS, area) && (write ? ['write'] : ['read', 'write']).includes(S.access[m.id]?.areas[area]));
const areasOf = (m) => Object.fromEntries(Object.keys(AREAS).filter((a) => can(m, a)).map((a) => [a, can(m, a, true) ? 'write' : 'read']));
const nameOf = (m) => m.displayName ?? m.user?.username ?? m.id;
const log = (m, area, text) => { S.log.unshift({ at: Date.now(), by: nameOf(m), id: m.id, area, text: String(text).slice(0, 300) }); S.log.length = Math.min(S.log.length, 500); save(); };
const bad = (error, code = 400) => [code, { error }];
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const ID = /^[\w-]{1,64}$/;

// ---------- Shop ----------
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
async function shopApi(method, area, id, action, b, me) {
  const post = method === 'POST';
  if (area === 'orders') {
    if (!post) return [200, id ? await shop(me, 'GET', `/orders/${id}`) : { list: await shop(me, 'GET', '/orders') }];
    if (!id) return bad('Nicht gefunden', 404);
    if (action === 'note') { await shop(me, 'POST', `/orders/${id}/notes`, { text: b.text }); log(me, area, `Notiz zu ${line(b.number, 30) || id}`); }
    else if (action === 'tracking') { await shop(me, 'POST', `/orders/${id}/tracking`, pick(b, ['carrier', 'number'])); log(me, area, 'Sendungsnummer eingetragen'); }
    else if (!action) { const r = await shop(me, 'PUT', `/orders/${id}`, pick(b, ['status', 'paymentStatus'])); if (r.changes?.length) log(me, area, `${line(b.number, 30)}: ${r.changes.join(', ')}`); }
    else return bad('Nicht gefunden', 404);
    return [200, await shop(me, 'GET', `/orders/${id}`)];
  }
  if (area === 'products') {
    if (post) {
      if (!id) return bad('Nicht gefunden', 404);
      const old = await shop(me, 'GET', `/products/${id}`);
      const p = await shop(me, 'PUT', `/products/${id}`, { ...old, ...pick(b, ['name', 'short', 'description', 'price', 'comparePrice', 'stock', 'status', 'availability', 'updatedAt']) });
      log(me, area, `„${p.name}“ gespeichert`);
    }
    return [200, { list: await shop(me, 'GET', '/products') }];
  }
  if (area === 'messages') {
    if (post) { if (!id) return bad('Nicht gefunden', 404); await shop(me, 'PUT', `/messages/${id}`, {}); }
    return [200, { list: await shop(me, 'GET', '/messages') }];
  }
  if (area === 'discounts') {
    if (post && action === 'delete') { await shop(me, 'DELETE', `/discounts/${id}`); log(me, area, `Code ${line(b.code, 30)} gelöscht`); }
    else if (post) { await shop(me, id ? 'PUT' : 'POST', id ? `/discounts/${id}` : '/discounts', pick(b, ['code', 'type', 'value', 'active', 'note', 'minOrder', 'maxUses', 'maxPerCustomer', 'startsAt', 'expiresAt'])); log(me, area, `Code ${line(b.code, 30)} gespeichert`); }
    return [200, { list: await shop(me, 'GET', '/discounts') }];
  }
  // Shop-Status: immer den ganzen Stand zurückschreiben, sonst leert der Shop fehlende Felder
  const old = await shop(me, 'GET', '/shop'), view = (s) => pick(s, ['ordersOpen', 'closedText', 'maintenance', 'announce']);
  if (!post) return [200, view(old)];
  const next = await shop(me, 'PUT', '/shop', { ...old, ordersOpen: b.ordersOpen === true, closedText: b.closedText, maintenance: { ...old.maintenance, ...pick(b.maintenance ?? {}, ['enabled', 'text', 'until']) }, announce: { ...old.announce, ...pick(b.announce ?? {}, ['enabled', 'text', 'link']) } });
  log(me, area, `Bestellungen ${next.ordersOpen ? 'offen' : 'geschlossen'}, Wartung ${next.maintenance.enabled ? 'an' : 'aus'}`);
  return [200, view(next)];
}

// ---------- Support: nur Tickets, die über die Website kamen ----------
const online = () => Object.entries(state.tickets).filter(([, t]) => t.web);
const ticketRow = ([id, t]) => ({ id, num: t.num, name: t.userName, subject: t.subject, at: t.createdAt, closedAt: t.closedAt ?? null, by: t.claimedByName ?? null });
async function supportApi(method, id, action, b, me, client) {
  if (!id) return [200, { list: online().map(ticketRow).sort((a, z) => z.at - a.at).slice(0, 200) }];
  const t = state.tickets[id];
  if (!t?.web) return bad('Diese Anfrage gibt es nicht.', 404);
  if (method === 'POST') {
    const text = String(b.text ?? '').trim();
    if (action === 'reply' && (!text || text.length > 3000)) return bad('Die Antwort braucht 1 bis 3000 Zeichen.');
    const err = action === 'reply' ? await reply(client, id, me, text) : action === 'close' ? await close(client, id, me, line(b.reason, 200) || null) : 'Nicht gefunden';
    if (err) return bad(err);
    log(me, 'support', `Anfrage #${t.num} ${action === 'reply' ? 'beantwortet' : 'geschlossen'}`);
  }
  const thread = await client.channels.fetch(id).catch(() => null);
  const msgs = thread ? await allMessages(thread, 300) : [];
  return [200, { ...ticketRow([id, t]), details: t.details ?? '', messages: msgs.map((m) => ({ at: m.createdTimestamp, name: m.member?.displayName ?? m.author.displayName ?? m.author.username, bot: m.author.bot, text: plain(m) })).filter((m) => m.text) }];
}

// ---------- Marketplace: dieselben Daten wie im Admin-Bereich des Stores ----------
const addonView = (a) => ({ ...pick(a, ['id', 'slug', 'name', 'kurz', 'text', 'entwickler', 'kategorie', 'farbe', 'symbol', 'rechte', 'status', 'empfohlen', 'beispiel', 'downloads']), icon: !!a.icon, versionen: (a.versionen ?? []).map((v) => pick(v, ['version', 'neu', 'groesse', 'am', 'hinweise'])) });
async function addonsApi(method, id, action, b, me) {
  let hints;
  if (method === 'POST') {
    const f = pick(b, ['name', 'kurz', 'text', 'entwickler', 'kategorie', 'farbe', 'symbol', 'rechte', 'status', 'empfohlen']);
    const file = ['paket', 'icon'].includes(action) ? Buffer.from(String(b.data ?? ''), 'base64') : null;
    if (file && !file.length) return bad('Bitte eine Datei wählen.');
    if (!id) { const r = await market(me, 'POST', '/addons', f); log(me, 'addons', `„${r.addon.name}“ angelegt`); }
    else if (id === 'beispiele' && !action) { await market(me, 'DELETE', '/beispiele'); log(me, 'addons', 'Beispiele gelöscht'); }
    else if (action === 'delete') { await market(me, 'DELETE', `/addons/${id}`); log(me, 'addons', `„${line(b.name, 40)}“ gelöscht`); }
    else if (action === 'paket') { const v = line(b.version, 20); hints = (await market(me, 'POST', `/addons/${id}/datei?${new URLSearchParams({ version: v, neu: String(b.neu ?? '').slice(0, 1000) })}`, file)).hinweise; log(me, 'addons', `„${line(b.name, 40)}“: Version ${v} hochgeladen`); }
    else if (action === 'icon') { await market(me, 'PUT', `/addons/${id}/icon`, file); log(me, 'addons', `„${line(b.name, 40)}“: neues Bild`); }
    else if (!action) { const r = await market(me, 'PATCH', `/addons/${id}`, f); log(me, 'addons', `„${r.addon.name}“ gespeichert`); }
    else return bad('Nicht gefunden', 404);
  }
  const d = await market(me, 'GET', '/addons');
  return [200, { list: d.addons.map(addonView), ...pick(d, ['kategorien', 'rechte', 'farben', 'symbole']), hints }];
}
async function marketApi(method, b, me) {
  const old = (await market(me, 'GET', '/einstellungen')).einstellungen;
  if (method === 'GET') return [200, old];
  const next = (await market(me, 'PUT', '/einstellungen', { ...old, ...pick(b, ['titel', 'text', 'hinweis', 'wartung']) })).einstellungen;
  log(me, 'market', `Einstellungen gespeichert, Wartung ${next.wartung ? 'an' : 'aus'}`);
  return [200, next];
}

/** Öffentlich für die Container von ayvo-home.eu und partner.<domain>. */
export const publicSite = async (partner = false) => (partner ? { notice: more.hintHtml('partner'), pages: await texts.publicTexts(true) } : { email: contactEmail(), notice: texts.noticeHtml(), pages: await texts.publicTexts() });

// ---------- Übersicht ----------
async function overview(me, urls) {
  const out = { urls, areas: areasOf(me), log: isAdmin(me) ? S.log.slice(0, 8) : [] };
  const down = (e) => ({ error: e.message, link: e.link ?? null, ...(isAdmin(me) && e.link === 'schluessel' && { key: publicKey() }) });
  const wants = ['orders', 'products', 'messages', 'discounts', 'shop'].filter((a) => can(me, a));
  if (wants.length) {
    try {
      const [d, s] = await Promise.all([shop(me, 'GET', '/dashboard'), shop(me, 'GET', '/shop')]);
      out.shop = { ordersOpen: s.ordersOpen, maintenance: !!s.maintenance?.enabled, ...(can(me, 'orders') && { newOrders: d.newOrders, orders: d.orders, volume: d.volume }), ...(can(me, 'messages') && { unread: d.unreadMessages }), ...(can(me, 'products') && { published: d.published, lowStock: d.lowStock }) };
    } catch (e) { out.shop = down(e); }
  }
  if (can(me, 'waitlist')) out.waitlist = waitlist.publicCount();
  if (can(me, 'support')) out.support = online().filter(([, t]) => !t.closedAt).length;
  if (can(me, 'addons') || can(me, 'market')) {
    try { out.market = pick(await market(me, 'GET', '/uebersicht'), ['live', 'entwurf', 'versteckt', 'downloads', 'wartung']); } catch (e) { out.market = down(e); }
  }
  if (can(me, 'status')) out.status = more.openNotes();
  if (can(me, 'hints')) out.hints = more.hintList().filter((h) => h.text).length;
  return [200, out];
}

// ---------- Partner, Status, Hinweise ----------
function statusApi(post, id, action, b, me) {
  if (post) {
    const err = action === 'delete' ? more.dropNote(id) : action ? 'Nicht gefunden' : more.setNote(id, b);
    if (err) return bad(err);
    log(me, 'status', `Status-Meldung „${line(b.titel, 80)}“ ${action ? 'gelöscht' : `gespeichert, ${more.STANDS[b.stand]}`}`);
  }
  return [200, { list: state.statusNotes, stands: more.STANDS, fast: canPoke() }];
}
function hintsApi(post, b, me) {
  if (post) {
    const err = more.setHints(b);
    if (err) return bad(err);
    log(me, 'hints', `Hinweis ${line(b.text, 200) ? 'gesetzt' : 'ausgeblendet'}: ${[...new Set(b.sites)].map((s) => more.HINT_SITES[s]).join(', ')}`);
  }
  return [200, { list: more.hintList() }];
}

// ---------- Zugriff ----------
const face = (m, id) => ({ id: m?.id ?? id, name: m ? nameOf(m) : `ID ${id}`, tag: m?.user?.username ?? '', avatar: m?.displayAvatarURL?.({ size: 64 }) ?? null });
async function accessApi(method, b, me, members, guild) {
  const everyone = (await members()).filter((m) => !m.user.bot);
  if (method === 'POST') {
    const id = String(b.id ?? '');
    if (!/^\d{17,20}$/.test(id)) return bad('Bitte eine Person wählen.');
    const m = await guild.members.fetch(id).catch(() => null);
    const areas = Object.fromEntries(Object.entries(b.areas ?? {}).filter(([k, v]) => Object.hasOwn(AREAS, k) && ['read', 'write'].includes(v)));
    if (Object.keys(areas).length) {
      if (!m || m.user.bot) return bad('Diese Person ist nicht auf dem Discord-Server.', 404);
      if (isAdmin(m)) return bad('Diese Person darf über ihre Rolle schon alles.');
      S.access[id] = { areas, at: Date.now(), by: nameOf(me) };
    } else delete S.access[id];
    log(me, 'access', `${m ? nameOf(m) : id}: ${Object.entries(areas).map(([k, v]) => `${AREAS[k].site} ${AREAS[k].name} ${v === 'write' ? 'bearbeiten' : 'ansehen'}`).join(', ') || 'Zugriff entzogen'}`);
  }
  const byId = new Map(everyone.map((m) => [m.id, m]));
  return [200, { areas: AREAS, admins: everyone.filter(isAdmin).map((m) => face(m)), list: Object.entries(S.access).map(([id, a]) => ({ ...face(byId.get(id), id), gone: !byId.has(id), ...a })), people: everyone.filter((m) => !isAdmin(m)).map((m) => face(m)) }];
}

/** Alle Anfragen unter /api/websites/. path: Teil danach. me: angemeldetes Server-Mitglied. Gibt [Status, Antwort] zurück. */
export async function websitesApi(method, path, b, me, { client, guild, members, urls = {}, mailbox = null } = {}) {
  if (!isAdmin(me) && !Object.keys(S.access[me.id]?.areas ?? {}).length) return bad('Für dich ist hier noch nichts freigegeben. Frag Founder, Discord Manager oder Management.', 403);
  if (!['GET', 'POST'].includes(method)) return bad('Nicht erlaubt', 405);
  const [area, id, action, rest] = path.split('/'), post = method === 'POST';
  if (rest !== undefined || (id !== undefined && !ID.test(id))) return bad('Nicht gefunden', 404);
  if (area === 'me' && !post) return [200, { ...face(me), role: isAdmin(me) ? 'Alle Bereiche' : 'Ausgewählte Bereiche', admin: isAdmin(me), areas: areasOf(me) }];
  if (area === 'overview' && !post) return overview(me, urls);
  if (area === 'access') return isAdmin(me) ? accessApi(method, b, me, members, guild) : bad('Zugriff vergeben nur Founder, Discord Manager und Management.', 403);
  if (area === 'log' && !post) return isAdmin(me) ? [200, { list: S.log }] : bad('Das Protokoll sieht nur die Leitung.', 403);
  if (!Object.hasOwn(AREAS, area)) return bad('Nicht gefunden', 404);
  // Rechtstexte laufen über denselben Editor wie die übrigen Seiten, brauchen aber ihr eigenes Recht
  if (!can(me, area, post)) return bad(post && can(me, area) ? 'Diesen Bereich darfst du nur ansehen.' : 'Dieser Bereich ist für dich nicht freigegeben.', 403);
  try {
    if (AREAS[area].site === 'Shop') return await shopApi(method, area, id, action, b, me);
    if (area === 'support') return await supportApi(method, id, action, b, me, client);
    if (area === 'addons') return await addonsApi(method, id, action, b, me);
    if (area === 'market') return await marketApi(method, b, me);
    if (area === 'status') return statusApi(post, id, action, b, me);
    if (area === 'hints') return hintsApi(post, b, me);
    if (['texts', 'legal', 'partner'].includes(area)) {
      const pages = Object.entries(texts.PAGES).filter(([, p]) => p.area === area).map(([k, p]) => ({ id: k, name: p.name, url: `${(k === 'partner' ? urls.partner : urls.website) ?? ''}${p.path}` })), page = id ?? pages[0].id;
      if (!pages.some((p) => p.id === page)) return bad('Diese Seite gibt es nicht.', 404);
      if (post) {
        const err = await texts.setText(page, String(b.key ?? ''), b.text === null ? null : b.text);
        if (err) return bad(err);
        log(me, area, `${texts.PAGES[page].name}: Text ${b.text === null ? 'zurückgesetzt' : 'geändert'}`);
      }
      return [200, { pages, page, blocks: await texts.pageView(page) }];
    }
    if (area === 'site') {
      if (post) {
        const goal = Number(b.goal);
        if (!Number.isInteger(goal) || goal < 1 || goal > 1_000_000) return bad('Das Ziel der Warteliste ist eine ganze Zahl ab 1.');
        if (b.email !== contactEmail()) { const [code, out] = setContactEmail(b.email); if (code !== 200) return [code, out]; }
        const err = texts.setNotice(b.notice ?? {});
        if (err) return bad(err);
        waitlist.setGoal(goal); log(me, area, 'Einstellungen gespeichert');
      }
      return [200, { email: contactEmail(), goal: waitlist.goal(), notice: texts.notice() }];
    }
    // Warteliste
    if (!post && !id) return [200, waitlist.adminStats()];
    if (!can(me, area, true)) return bad('Diesen Bereich darfst du nur ansehen.', 403);
    if (post && id === 'preview') { mailbox?.set(me.id, waitlist.previewHtml(b.subject, b.text)); return [200, { ok: true }]; }
    if (post && id === 'send') { const r = waitlist.sendNewsletter(b, nameOf(me)); if (r[0] === 200) log(me, area, b.testTo ? 'Testmail gesendet' : `Newsletter „${line(b.subject, 80)}“ gesendet`); return r; }
    if (post && id === 'resend') { const r = await waitlist.resendConfirm(); if (r[0] === 200) log(me, area, 'Bestätigungen erneut gesendet'); return r; }
    return bad('Nicht gefunden', 404);
  } catch (e) {
    if (e.status) return [e.status, { error: e.message, link: e.link }];
    throw e;
  }
}
