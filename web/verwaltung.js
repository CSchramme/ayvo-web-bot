'use strict';
// Ayvo Verwaltung (Shop): Bestellungen, Produkte, Versand und Bankdaten. Rechte prüft der Server bei jeder Anfrage (src/shop.js).
const ICONS = {
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7M7 3v4a1 1 0 0 0 1 1h7"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ico = (n) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const eur = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n);
const when = (t) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dec = (n) => (n == null ? '' : String(n).replace('.', ','));
const STATUS = { neu: 'Neu', offen: 'Zahlung offen', bezahlt: 'Bezahlt', versendet: 'Versendet', storniert: 'Storniert' };
const PAYTEXT = { anfrage: 'Unverbindliche Anfrage', vorkasse: 'Vorkasse per Überweisung', mollie: 'Online-Zahlung (Mollie)' };
const PAYSTATE = { open: 'offen', pending: 'wird verarbeitet', paid: 'bezahlt', failed: 'fehlgeschlagen', canceled: 'abgebrochen', expired: 'abgelaufen', 'amount-mismatch': 'Betrag stimmt nicht, bitte prüfen' };
let D = null, sel = null, filter = 'alle';

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}
async function call(path, body) {
  const r = await fetch(`/api/verwaltung${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Das hat nicht geklappt.'), { status: r.status });
  return out;
}

// ---------- Übersicht ----------
function overview() {
  const o = D.overview, max = Math.max(1, ...Object.values(o.byStatus));
  const top = o.products;
  $('#pane-overview').innerHTML = `
    <div class="stats" role="list">
      <div class="stat card${o.fresh ? ' hot' : ''}" role="listitem"><span class="stat-label">Neue Bestellungen</span><span class="stat-value">${o.fresh}</span><small>noch nicht bearbeitet</small></div>
      <div class="stat card" role="listitem"><span class="stat-label">Heute</span><span class="stat-value">${o.today}</span><small>eingegangen</small></div>
      <div class="stat card" role="listitem"><span class="stat-label">Offen</span><span class="stat-value">${eur(o.revenueOpen)}</span><small>neu, noch nicht bezahlt</small></div>
      <div class="stat card" role="listitem"><span class="stat-label">Bezahlt</span><span class="stat-value">${eur(o.revenuePaid)}</span><small>bezahlt oder versendet</small></div>
      <div class="stat card" role="listitem"><span class="stat-label">Gesamt</span><span class="stat-value">${eur(o.revenueAll)}</span><small>${o.total} ${o.total === 1 ? 'Bestellung' : 'Bestellungen'}, ohne Stornierte</small></div>
    </div>
    <div class="vw-cols">
      <div class="card vw-panel"><h2>Bestellungen nach Status</h2><ul class="bars">${Object.entries(o.byStatus).map(([k, n]) => `<li><span class="st st-${k}">${STATUS[k]}</span><span class="bar-track"><span class="bar-fill" data-w="${Math.round((n / max) * 100)}"></span></span><b>${n}</b></li>`).join('')}</ul></div>
      <div class="card vw-panel"><h2>Meistbestellt</h2>${top.length ? `<ul class="bars">${top.map((p) => `<li class="one"><span>${esc(p.name)}</span><b>${p.qty}</b></li>`).join('')}</ul>` : '<p class="muted">Noch keine Bestellungen.</p>'}</div>
    </div>
    ${D.payments.mollieKey && D.payments.mollieTest ? '<p class="alert vw-block" role="status">Mollie läuft im Testmodus: Zahlungen im Shop sind nur Probezahlungen. Für den Verkauf einen Live-Schlüssel (live_…) eintragen.</p>' : ''}
    ${D.payments.vorkasse && !D.payments.bankOk ? '<p class="alert vw-block" role="status">Vorkasse ist eingeschaltet, aber es fehlen Bankdaten. Kunden können Vorkasse erst wählen, wenn du sie unter „Versand und Zahlung“ einträgst.</p>' : ''}`;
  document.querySelectorAll('.bar-fill').forEach((b) => { b.style.width = `${b.dataset.w}%`; }); // Breite per Skript: die CSP erlaubt keine style-Attribute
}

// ---------- Bestellungen ----------
function orders() {
  const list = D.orders.filter((o) => filter === 'alle' || o.status === filter), o = D.orders.find((x) => x.number === sel);
  $('#orders-count').textContent = D.overview.fresh || '';
  const filters = ['alle', ...Object.keys(STATUS)].map((k) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${k === 'alle' ? 'Alle' : STATUS[k]}</button>`).join('');
  $('#pane-orders').innerHTML = `<div class="vw-split${o ? ' has-sel' : ''}">
    <div class="o-side"><div class="vw-filter" role="group" aria-label="Status filtern">${filters}</div>
      ${list.length ? `<ul class="o-list">${list.map((x) => `<li><button class="o-row" type="button" data-o="${esc(x.number)}" aria-current="${x.number === sel}"><span class="o-no">${esc(x.number)}</span><span class="o-sum">${eur(x.totalCents / 100)}</span><span class="o-who">${esc(x.customer.name)} · ${when(x.at)}</span><span class="o-meta"><span class="st st-${x.status}">${STATUS[x.status]}</span></span></button></li>`).join('')}</ul>` : `<div class="o-list o-empty">${D.orders.length ? 'Keine Bestellungen mit diesem Status.' : 'Noch keine Bestellungen. Sie erscheinen hier, sobald jemand im Shop bestellt.'}</div>`}</div>
    <div class="o-detail-wrap">${o ? detail(o) : '<div class="card o-empty">Wähle links eine Bestellung.</div>'}</div></div>`;
}
function detail(o) {
  const c = o.customer;
  return `<article class="card o-detail" aria-label="Bestellung ${esc(o.number)}">
    <button class="btn o-back" type="button" data-back>${ico('back')}Alle Bestellungen</button>
    <div class="o-head"><div><h2>${esc(o.number)}</h2><p class="muted small">${when(o.at)} · <span class="st st-${o.status}">${STATUS[o.status]}</span></p></div>
      <div class="seg" role="group" aria-label="Status ändern">${Object.entries(STATUS).map(([k, l]) => `<button type="button" data-st="${k}" aria-pressed="${o.status === k}">${l}</button>`).join('')}</div></div>
    <dl class="kv">
      <div><dt>Kunde</dt><dd>${esc(c.name)}<br><a href="mailto:${esc(c.email)}">${esc(c.email)}</a>${c.phone ? `<br>${esc(c.phone)}` : ''}</dd></div>
      <div><dt>Lieferadresse</dt><dd>${esc(c.street)}<br>${esc(c.zip)} ${esc(c.city)}<br>${esc(c.country)}</dd></div>
      <div><dt>Versand</dt><dd>${esc(o.shipping.label)}</dd></div>
      <div><dt>Zahlung</dt><dd>${esc(PAYTEXT[o.payment] ?? o.payment)}${o.payment === 'vorkasse' ? `<br><span class="muted">Verwendungszweck <span class="mono">${esc(o.number)}</span></span>` : ''}${o.pay ? `<br><span class="muted">Zahlung ${esc(PAYSTATE[o.pay.status] ?? o.pay.status)}${o.pay.test ? ' (Test)' : ''} · <span class="mono">${esc(o.pay.id)}</span></span>` : ''}</dd></div>
      ${c.note ? `<div class="span2"><dt>Hinweis des Kunden</dt><dd>${esc(c.note)}</dd></div>` : ''}
    </dl>
    <ul class="o-items">${o.items.map((i) => `<li><span>${i.qty} × ${esc(i.name)}<br><small>${esc(i.cfgText)}</small></span><b>${eur(i.line / 100)}</b></li>`).join('')}</ul>
    <dl class="o-tot"><div><dt>Artikel</dt><dd>${eur(o.itemsCents / 100)}</dd></div><div><dt>Versand</dt><dd>${o.shipping.cents ? eur(o.shipping.cents / 100) : 'kostenlos'}</dd></div><div class="grand"><dt>Gesamt</dt><dd>${eur(o.totalCents / 100)}</dd></div></dl>
    <label class="field"><span>Interne Notiz</span><textarea id="o-note" maxlength="1000" placeholder="Nur für das Team sichtbar">${esc(o.note)}</textarea></label>
    <div class="vw-save"><button class="btn btn-primary" type="button" data-note>${ico('save')}Notiz speichern</button><button class="btn" type="button" data-copy="${esc(`${c.name}\n${c.street}\n${c.zip} ${c.city}`)}">${ico('copy')}Adresse kopieren</button></div>
    <div><h2>Verlauf</h2><ul class="hist">${[...o.history].reverse().map((h) => `<li><span class="mono">${when(h.at)}</span> · ${STATUS[h.status]} · ${esc(h.by)}</li>`).join('')}</ul></div></article>`;
}

// ---------- Produkte und Preise ----------
function products() {
  const cat = D.catalog;
  $('#pane-products').innerHTML = `<form id="f-products" novalidate>
    <h2>Produkte</h2><div class="vw-rows">${cat.products.map((p) => `<div class="vw-row wide" data-p="${p.id}">
      <label class="field"><span>Name</span><input data-k="name" value="${esc(p.name)}" maxlength="60" required></label>
      <label class="field"><span>Kurzbeschreibung</span><input data-k="short" value="${esc(p.short)}" maxlength="120"></label>
      <label class="field"><span>Preis (€)</span><input data-k="price" value="${dec(p.price)}" inputmode="decimal" required></label>
      <label class="field"><span>Streichpreis (€)</span><input data-k="was" value="${dec(p.was)}" inputmode="decimal" placeholder="leer"></label>
      <label class="tgl"><input type="checkbox" data-k="active" ${p.active ? 'checked' : ''}>Im Shop</label></div>`).join('')}</div>
    <div class="vw-block"><h2>Aufpreise im Konfigurator</h2><div class="vw-rows">
      ${Object.entries(cat.mounts).map(([k, m]) => `<div class="vw-row" data-m="${k}"><div><h3>${esc(m.label)}</h3><p class="muted small">Montage</p></div><label class="field"><span>Aufpreis (€)</span><input data-k="price" value="${dec(m.price)}" inputmode="decimal"></label></div>`).join('')}
      ${Object.entries(cat.extras).map(([k, m]) => `<div class="vw-row" data-e="${k}"><div><h3>${esc(m.label)}</h3><p class="muted small">Extra</p></div><label class="field"><span>Aufpreis (€)</span><input data-k="price" value="${dec(m.price)}" inputmode="decimal"></label></div>`).join('')}
    </div></div>
    <div class="vw-save"><button class="btn btn-primary" type="submit">${ico('save')}Speichern</button><span class="vw-err" id="e-products" role="alert"></span></div>
    <p class="muted small">Preise sind Brutto in Euro. Wer gerade bestellt, rechnet mit den Preisen zum Zeitpunkt der Bestellung. Ausgeblendete Produkte verschwinden aus dem Shop, bestehende Bestellungen bleiben.</p></form>`;
}

// ---------- Versand und Zahlung ----------
function settings() {
  const b = D.bank, pay = D.payments;
  $('#pane-settings').innerHTML = `<form id="f-settings" novalidate>
    <h2>Versandarten</h2><div class="vw-rows">${D.shipping.map((s) => `<div class="vw-row wide" data-s="${s.id}">
      <label class="field"><span>Bezeichnung</span><input data-k="label" value="${esc(s.label)}" maxlength="60" required></label>
      <label class="field"><span>Hinweis im Shop</span><input data-k="text" value="${esc(s.text)}" maxlength="200"></label>
      <label class="field"><span>Preis (€)</span><input data-k="price" value="${dec(s.price)}" inputmode="decimal" required></label>
      <label class="field"><span>Frei ab (€)</span><input data-k="freeFrom" value="${dec(s.freeFrom)}" inputmode="decimal" placeholder="nie"></label>
      <label class="tgl"><input type="checkbox" data-k="active" ${s.active ? 'checked' : ''}>Aktiv</label></div>`).join('')}</div>
    <div class="vw-block"><h2>Zahlungsarten</h2><div class="vw-rows">
      <div class="vw-row"><div><h3>Unverbindliche Anfrage</h3><p class="muted small">Kunde zahlt nichts, ihr meldet euch.</p></div><label class="tgl"><input type="checkbox" id="p-anfrage" ${pay.anfrage ? 'checked' : ''}>Aktiv</label></div>
      <div class="vw-row"><div><h3>Vorkasse per Überweisung</h3><p class="muted small">${pay.bankOk ? 'Bankdaten sind hinterlegt.' : 'Nur wählbar, wenn unten Bankdaten stehen.'}</p></div><label class="tgl"><input type="checkbox" id="p-vorkasse" ${pay.vorkasse ? 'checked' : ''}>Aktiv</label></div>
      <div class="vw-row"><div><h3>Online bezahlen (Mollie)</h3><p class="muted small">${pay.mollieKey ? `Schlüssel gesetzt: ja · ${pay.mollieTest ? 'Testmodus, es wird nicht wirklich bezahlt' : 'Livemodus'}` : 'Schlüssel gesetzt: nein. Ohne MOLLIE_API_KEY in der .env ist die Zahlungsart im Shop nicht verfügbar.'}</p></div>${pay.mollieKey ? `<label class="tgl"><input type="checkbox" id="p-mollie" ${pay.mollie ? 'checked' : ''}>Aktiv</label>` : '<span class="pill">Nicht eingerichtet</span>'}</div>
    </div></div>
    <div class="vw-block"><h2>Bankdaten für Vorkasse</h2><div class="vw-rows"><div class="bank-grid">
      <label class="field"><span>Kontoinhaber</span><input id="b-holder" value="${esc(b.holder)}" maxlength="80" autocomplete="off"></label>
      <label class="field"><span>IBAN</span><input id="b-iban" value="${esc(b.iban)}" maxlength="40" autocomplete="off" spellcheck="false"></label>
      <label class="field"><span>BIC <em>optional</em></span><input id="b-bic" value="${esc(b.bic)}" maxlength="11" autocomplete="off" spellcheck="false"></label>
      <label class="field"><span>Bank <em>optional</em></span><input id="b-bank" value="${esc(b.bank)}" maxlength="60" autocomplete="off"></label>
    </div></div><p class="muted small">Diese Daten sehen Kunden erst auf der Bestätigung nach einer Vorkasse-Bestellung. Leer lassen, um Vorkasse auszuschalten.</p></div>
    <div class="vw-save"><button class="btn btn-primary" type="submit">${ico('save')}Speichern</button><span class="vw-err" id="e-settings" role="alert"></span></div></form>`;
}

// ---------- Demo-Modus: Shop nimmt keine Bestellungen an, solange er an ist ----------
async function demoCard() {
  const host = $('#pane-overview'); let el = $('#demo-card');
  if (!el) { el = document.createElement('div'); el.id = 'demo-card'; el.className = 'vw-panel card wl-gap-b'; host.prepend(el); }
  try {
    const on = (await (await fetch('/api/demo')).json()).on;
    el.innerHTML = `<div class="demo-row"><div><strong>Demo-Modus ist ${on ? 'an' : 'aus'}</strong><p class="muted small">${on ? 'Der Shop zeigt einen Demo-Hinweis, nimmt keine Bestellungen an und ist für Suchmaschinen gesperrt.' : 'Der Shop nimmt Bestellungen an.'}</p></div><button class="btn ${on ? 'btn-primary' : ''}" type="button" data-demo="${on ? 'off' : 'on'}">${on ? 'Shop freigeben' : 'Demo-Modus einschalten'}</button></div>`;
  } catch { el.remove(); }
}

// ---------- Ayvo-Demo: Datei der App hochladen, Zahl der vergebenen Codes ----------
async function demoAppCard() {
  const host = $('#pane-overview'); let el = $('#demoapp-card');
  if (!el) { el = document.createElement('div'); el.id = 'demoapp-card'; el.className = 'vw-panel card wl-gap-b'; host.prepend(el); }
  try {
    const d = await (await fetch('/api/demo/app')).json();
    el.innerHTML = `<div class="demo-row"><div><strong>Ayvo-Demo</strong><p class="muted small">${d.has ? `Hochgeladen am ${when(d.at)} · ${(d.size / 1e6).toFixed(1).replace('.', ',')} MB · ${d.codes} Codes vergeben${d.url ? ` · Adresse: ${esc(d.url)}` : ' · DEMO_URL fehlt in der .env'}` : 'Noch keine Datei hochgeladen. Wähle die Ayvo-Demo-Datei (HTML), sie liegt dann nur auf dem Server.'}</p><p class="vw-err" id="e-demoapp" role="alert"></p></div><label class="btn ${d.has ? '' : 'btn-primary'}">${d.has ? 'Neue Datei' : 'Datei hochladen'}<input id="demoapp-file" type="file" accept=".html,text/html" hidden></label></div>`;
    $('#demoapp-file').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      $('#e-demoapp').textContent = '';
      try {
        const r = await fetch('/api/demo/app', { method: 'POST', headers: { 'Content-Type': 'text/html' }, body: f });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) { $('#e-demoapp').textContent = out.error || 'Das hat nicht geklappt.'; return; }
        toast('Demo-Datei gespeichert.'); demoAppCard();
      } catch { $('#e-demoapp').textContent = 'Keine Verbindung.'; }
    });
  } catch { el.remove(); }
}

// ---------- KI-Hub: Anbieter, Modelle, Zugänge ----------
const hubCall = async (path, body) => {
  const r = await fetch(`/api/hub${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || 'Das hat nicht geklappt.');
  return out;
};
const TYPES = { openai: 'OpenAI-Format', anthropic: 'Claude-Format', gemini: 'Gemini-Format' };
async function hub(data) {
  const el = $('#pane-hub');
  let d; try { d = data ?? await hubCall(''); } catch (e) { el.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  const url = d.apiUrl ? `${d.apiUrl}/v1/chat/completions` : null;
  const curl = url ? `curl ${url} \\\n  -H "Authorization: Bearer DEIN_HUB_SCHLUESSEL" \\\n  -H "Content-Type: application/json" \\\n  -d '{"messages":[{"role":"user","content":"Hallo"}]}'` : 'API_URL fehlt in der .env, dann gibt es hier die Adresse.';
  const used = Object.entries(d.usage).map(([k, n]) => `${esc(k.slice(8))}: ${n.toLocaleString('de-DE')}`).join(' · ');
  el.innerHTML = `<div class="vw-panel card"><p class="muted small">Adresse für Anwendungen (OpenAI-kompatibel)</p><pre class="hub-code" id="hub-curl">${esc(curl)}</pre>
    <p class="wl-gap">${d.apiUrl ? `<a class="btn" href="${esc(d.apiUrl)}/docs" target="_blank" rel="noopener noreferrer">API-Referenz</a> ` : ''}<a class="btn" href="https://chat.nexlolabs.eu/docs" target="_blank" rel="noopener noreferrer">Nexlo / Gry API</a> <a class="btn" href="https://candy-hosting.com/ai-docs" target="_blank" rel="noopener noreferrer">Candy Ai API</a></p>
    <p class="muted small">${used ? `Tokens diesen Monat: ${used}` : 'Diesen Monat noch nichts verbraucht.'}</p></div>
    <h3 class="vw-h">Ayvo-Modelle</h3><form class="vw-panel card" id="hub-routes"></form>
    <h3 class="vw-h">Sprachausgabe</h3><div class="vw-panel card" id="hub-speech"><p class="muted">Stimmen werden geladen …</p></div>
    <h3 class="vw-h">Ayvo AI (Chat für Mitglieder und Team)</h3><form class="vw-panel card" id="hub-ailimits"></form>
    <h3 class="vw-h">Ayvo AI trainieren</h3><form class="vw-panel card" id="hub-train" novalidate></form>
    <h3 class="vw-h">Ayvo AI aus Fragen lernen</h3><div class="vw-panel card" id="hub-learn"></div>
    <h3 class="vw-h">Antwortspeicher für Anwendungen</h3><form class="vw-panel card" id="hub-cache" novalidate></form>
    <h3 class="vw-h">Anbieter</h3><div id="hub-prov"></div>
    <div class="vw-panel card wl-gap"><label class="wl-f">Anbieter hinzufügen<select id="hub-preset">${Object.entries(d.presets).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join('')}<option value="">Anderer (OpenAI-Format)</option></select></label><p class="wl-gap"><button class="btn" id="hub-add" type="button">Hinzufügen</button></p></div>
    <h3 class="vw-h">Zugänge für Anwendungen</h3><div class="vw-panel card" id="hub-keys"></div>`;
  $('#hub-curl').addEventListener('click', () => { navigator.clipboard?.writeText(curl).then(() => toast('Kopiert.')).catch(() => {}); });
  speech(d.apiUrl);
  const routes = $('#hub-routes');
  routes.innerHTML = `<p class="muted small">Der Hub stuft Textanfragen ein und wählt den Anbieter. Unter „ausschließen“ legst du fest, welche Modelle eine Stufe bei „Automatisch“ nie bekommt (zum Beispiel ein teures Modell für einfache Fragen). Für Prisma braucht ein Anbieter ein Bildmodell mit OpenAI-kompatibler Bildschnittstelle.</p>
    <div class="hub-grid wl-gap">${d.routes.map((route) => {
      const options = route.modality === 'image'
        ? d.providers.filter((p) => p.imageModel).map((p) => ({ id: p.id, label: `${p.name} · ${p.imageModel}` }))
        : d.providers.flatMap((p) => p.models.map((m) => ({ id: m.id, label: `${p.name} · ${m.id}` })));
      const missing = route.configured && !options.some((option) => option.id === route.configured);
      return `<div class="wl-f"><label class="wl-f"><span>${esc(route.name)} · ${esc(route.level)}</span>
        <select name="${esc(route.id)}"><option value="">Automatisch</option>
        ${missing ? `<option value="${esc(route.configured)}" selected>${esc(route.configured)} · fehlt</option>` : ''}
        ${options.map((option) => `<option value="${esc(option.id)}" ${option.id === route.configured ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}</select>
        <span class="muted small">${route.active ? `Aktives Ziel: ${esc(route.active)}` : 'Kein aktives Ziel'}</span></label>
        ${route.modality === 'image' ? '' : `<details class="hub-ex"><summary>Bei „Automatisch“ ausschließen${(d.exclude[route.id] ?? []).length ? ` (${d.exclude[route.id].length})` : ''}</summary>
          ${options.map((option) => `<label class="wait-check"><input type="checkbox" data-ex="${esc(route.id)}" value="${esc(option.id)}" ${(d.exclude[route.id] ?? []).includes(option.id) ? 'checked' : ''}><span>${esc(option.label)}</span></label>`).join('') || '<span class="muted small">Noch keine Modelle.</span>'}</details>`}</div>`;
    }).join('')}</div>
    <div class="vw-save"><button class="btn btn-primary" type="submit">Modellzuordnung speichern</button><span class="vw-err" role="alert"></span></div>`;
  const mem = $('#hub-cache'), nr = (n) => Number(n ?? 0).toLocaleString('de-DE');
  mem.innerHTML = `<p class="muted small">Schickt eine Anwendung genau dieselbe Anfrage noch einmal, kommt die gespeicherte Antwort, ohne neue KI-Anfrage und ohne Tokens. Jeder Zugang hat seinen eigenen Speicher.</p>
    <p class="wl-gap"><strong>${nr(d.cache.hits)}</strong> Antworten kamen diesen Monat aus dem Speicher, das spart ${nr(d.cache.saved)} Tokens.${d.stored == null ? '' : ` Gespeichert sind gerade ${nr(d.stored)}.`}</p>
    <div class="hub-grid wl-gap"><label class="wl-f">Aufheben, in Tagen (0 = aus)<input name="days" type="number" min="0" max="90" step="1" value="${d.cache.days}"></label></div>
    <div class="vw-save"><button class="btn btn-primary" type="submit">Speichern</button><button class="btn" type="button" data-clear>Speicher leeren</button><span class="vw-err" role="alert"></span></div>`;
  const memSend = async (body, msg) => { try { await hub(await hubCall('/cache', body)); toast(msg); } catch (x) { mem.querySelector('[role=alert]').textContent = x.message; } };
  mem.addEventListener('submit', (e) => { e.preventDefault(); memSend({ days: mem.days.value === '' ? NaN : Number(mem.days.value) }, 'Gespeichert.'); });
  mem.querySelector('[data-clear]').addEventListener('click', () => memSend({ clear: true }, 'Speicher geleert.'));
  const lim = $('#hub-ailimits');
  lim.innerHTML = `<p class="muted small">Jede Person hat ein Limit an Tokens pro Tag auf der Seite Ayvo AI, dazu gibt es ein Gesamtbudget pro Tag für alle zusammen (ein Bild zählt 2.000). Ist das Budget aufgebraucht, geht es erst am nächsten Tag weiter. 0 heißt ohne Limit. Die Seite braucht AI_URL in der .env.</p>
    <div class="hub-grid wl-gap"><label class="wl-f">Mitglieder, Tokens pro Tag<input name="member" type="number" min="0" step="1000" value="${d.aiLimits.member}"></label>
    <label class="wl-f">Team, Tokens pro Tag<input name="team" type="number" min="0" step="1000" value="${d.aiLimits.team}"></label>
    <label class="wl-f">Alle zusammen, Tokens pro Tag<input name="total" type="number" min="0" step="1000" value="${d.aiLimits.total}"></label></div>
    <div class="vw-save"><button class="btn btn-primary" type="submit">Limits speichern</button></div>`;
  lim.addEventListener('submit', async (e) => { e.preventDefault(); try { await hub(await hubCall('/ailimits', { member: lim.member.value, team: lim.team.value, total: lim.total.value })); toast('Gespeichert.'); } catch (x) { toast(x.message); } });
  const tr = $('#hub-train'); let facts = [...(d.aiTrain?.facts ?? [])];
  const paintFacts = () => { $('#hub-facts').innerHTML = facts.length ? facts.map((f, i) => `<div class="train-row"><span>${esc(f)}</span><button class="train-x" type="button" data-i="${i}" aria-label="Entfernen">${ico('close')}</button></div>`).join('') : '<p class="muted small">Noch kein Wissen hinterlegt.</p>'; };
  tr.innerHTML = `<p class="muted small">Hier bringst du Ayvo AI bei, wie es antworten soll und was es über euch wissen muss. Das gilt in jeder Antwort auf der Seite Ayvo AI.</p>
    <label class="wl-f wl-gap">Anweisungen: wie soll Ayvo AI auftreten und antworten?<textarea name="note" rows="4" maxlength="4000" placeholder="z. B. Antworte locker und duze alle. Bei Support-Fragen verweise auf #hilfe.">${esc(d.aiTrain?.note ?? '')}</textarea></label>
    <p class="wl-f wl-gap" style="margin-bottom:2px">Wissen über Ayvo (kurze Fakten)</p>
    <div id="hub-facts" class="train-list"></div>
    <div class="hub-grid wl-gap"><label class="wl-f">Fakt hinzufügen<input id="hub-fact-new" maxlength="500" placeholder="z. B. Ayvo läuft auf Home Assistant mit eigener Cloud."></label></div>
    <p class="wl-gap"><button class="btn" id="hub-fact-add" type="button">${ico('add')}Wissen hinzufügen</button></p>
    <div class="vw-save wl-gap"><button class="btn btn-primary" type="submit">${ico('save')}Training speichern</button><span class="vw-err" id="e-train" role="alert"></span></div>`;
  paintFacts();
  const addFact = () => { const v = $('#hub-fact-new').value.trim(); if (!v) return; if (facts.length >= 40) { toast('Höchstens 40 Fakten.'); return; } facts.push(v.slice(0, 500)); $('#hub-fact-new').value = ''; paintFacts(); $('#hub-fact-new').focus(); };
  $('#hub-fact-add').addEventListener('click', addFact);
  $('#hub-fact-new').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addFact(); } });
  $('#hub-facts').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; facts.splice(Number(b.dataset.i), 1); paintFacts(); });
  tr.addEventListener('submit', async (e) => { e.preventDefault(); try { await hub(await hubCall('/training', { note: tr.note.value, facts })); toast('Training gespeichert.'); } catch (x) { $('#e-train').textContent = x.message; } });
  const learn = $('#hub-learn'); const qs = d.learn ?? [], lessons = d.aiTrain?.lessons ?? [];
  learn.innerHTML = `<p class="muted small">Hier siehst du die zuletzt gestellten Fragen, anonym und ohne Namen. War eine Antwort schlecht, gib die richtige vor \u2013 Ayvo AI nutzt sie k\u00fcnftig f\u00fcr \u00e4hnliche Fragen.</p>
    ${lessons.length ? `<p class="wl-f wl-gap" style="margin-bottom:2px">Gelernte Antworten (${lessons.length})</p>
      <div class="learn-lessons">${lessons.map((l, i) => `<div class="learn-lesson"><div class="learn-qa"><strong>${esc(l.q)}</strong><span>${esc(l.a)}</span></div><button class="train-x" type="button" data-del="${i}" aria-label="Entfernen">${ico('close')}</button></div>`).join('')}</div>` : ''}
    <p class="wl-f wl-gap" style="margin-bottom:2px">Zuletzt gefragt</p>
    <div class="learn-feed">${qs.length ? qs.map((x, i) => `<div class="learn-item" data-i="${i}"><p class="learn-q"><strong>${esc(x.q)}</strong></p><p class="learn-a">${esc(x.a)}</p><button class="btn learn-teach" type="button" data-teach="${i}">Antwort vorgeben</button></div>`).join('') : '<p class="muted small">Noch keine Fragen. Sobald jemand Ayvo AI etwas fragt, erscheint es hier.</p>'}</div>`;
  learn.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { try { await hub(await hubCall('/lesson/delete', { i: Number(del.dataset.del) })); toast('Entfernt.'); } catch (x) { toast(x.message); } return; }
    const teach = e.target.closest('[data-teach]');
    if (teach) {
      const x = qs[Number(teach.dataset.teach)], item = teach.closest('.learn-item'); if (!x || item.querySelector('.learn-edit')) return;
      teach.remove();
      const box = document.createElement('div'); box.className = 'learn-edit';
      box.innerHTML = `<textarea class="learn-ta" rows="3" maxlength="1500"></textarea><div class="vw-save"><button class="btn btn-primary" type="button" data-save>${ico('save')}Als Antwort lernen</button><button class="btn" type="button" data-cancel>Abbrechen</button></div>`;
      box.querySelector('.learn-ta').value = x.a; item.append(box); box.querySelector('.learn-ta').focus();
      box.querySelector('[data-save]').addEventListener('click', async () => { try { await hub(await hubCall('/lesson', { q: x.q, a: box.querySelector('.learn-ta').value })); toast('Gelernt.'); } catch (err) { toast(err.message); } });
      box.querySelector('[data-cancel]').addEventListener('click', () => hub(d));
    }
  });
  routes.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const exclude = {};
      for (const c of routes.querySelectorAll('input[data-ex]:checked')) (exclude[c.dataset.ex] ??= []).push(c.value);
      await hub(await hubCall('/routes', { ...Object.fromEntries(new FormData(routes)), exclude })); toast('Gespeichert.'); }
    catch (x) { routes.querySelector('[role=alert]').textContent = x.message; }
  });
  const prov = $('#hub-prov');
  const form = (p, isNew) => `<form class="hub-form" data-id="${esc(p.id)}"><div class="hub-grid">
    <label class="wl-f">Kennung<input name="id" value="${esc(p.id)}" ${isNew ? '' : 'readonly'} maxlength="30" autocomplete="off"></label>
    <label class="wl-f">Name<input name="name" value="${esc(p.name)}" maxlength="60" autocomplete="off"></label>
    <label class="wl-f">Format<select name="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${p.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="wl-f">Adresse<input name="baseUrl" value="${esc(p.baseUrl)}" autocomplete="off"></label></div>
    <label class="wl-f">Schlüssel des Anbieters ${p.hasKey ? '(gesetzt, leer lassen = behalten)' : '(fehlt noch)'}<input name="key" type="password" autocomplete="new-password" placeholder="${p.hasKey ? 'nicht ändern' : 'hier einfügen'}"></label>
    <label class="wl-f">Modelle, eine Zeile je Modell: Name=Name beim Anbieter<textarea name="models" rows="4">${esc(p.models.map((m) => (m.id === m.up ? m.id : `${m.id}=${m.up}`)).join('\n'))}</textarea></label>
    <label class="wl-f" data-image-model>Bildmodell beim Anbieter (optional)<input name="imageModel" value="${esc(p.imageModel ?? '')}" maxlength="60" autocomplete="off"></label>
    <label class="wait-check"><input name="enabled" type="checkbox" ${p.enabled ? 'checked' : ''}><span>Aktiv</span></label>
    <div class="vw-save"><button class="btn btn-primary" type="submit">Speichern</button><span class="vw-err" role="alert"></span></div></form>`;
  const card = (p, isNew) => { const c = document.createElement('details'); c.className = 'vw-panel card hub-prov'; if (isNew) c.open = true;
    c.innerHTML = `<summary><strong>${esc(p.name)}</strong> <span class="muted small">${TYPES[p.type]} · ${p.models.map((m) => esc(m.id)).join(', ') || 'keine Modelle'}</span> <span class="hub-st ${p.enabled && p.hasKey ? 'on' : ''}">${!p.hasKey ? 'Schlüssel fehlt' : p.enabled ? 'aktiv' : 'aus'}</span></summary>${form(p, isNew)}
    ${isNew ? '' : '<p class="wl-gap"><button class="btn" data-hub="test" type="button">Testen</button> <button class="btn btn-danger" data-hub="del" type="button">Löschen</button> <span class="muted small" data-hub="msg"></span></p>'}`;
    const f = c.querySelector('form');
    const imageField = f.querySelector('[data-image-model]');
    const showImageField = () => { imageField.hidden = f.type.value !== 'openai'; };
    f.type.addEventListener('change', showImageField);
    showImageField();
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const err = f.querySelector('.vw-err'); err.textContent = '';
      const models = f.models.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [id, up] = l.split('='); return { id: id.trim(), up: (up ?? id).trim() }; });
      try { await hub(await hubCall('/provider', { id: f.id.value, name: f.name.value, type: f.type.value, baseUrl: f.baseUrl.value, key: f.key.value, models, imageModel: f.imageModel.value, enabled: f.enabled.checked })); toast('Gespeichert.'); } catch (x) { err.textContent = x.message; }
    });
    const message = c.querySelector('[data-hub=msg]');
    c.querySelector('[data-hub=del]')?.addEventListener('click', async () => {
      if (!confirm(`${p.name} löschen? Anwendungen mit diesen Modellen bekommen dann Fehler.`)) return;
      try { await hub(await hubCall('/provider/delete', { id: p.id })); } catch (x) { message.textContent = x.message; }
    });
    c.querySelector('[data-hub=test]')?.addEventListener('click', async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      message.textContent = 'Teste …';
      const r = await hubCall('/test', { id: p.id }).catch((x) => ({ ok: false, error: x.message }));
      message.textContent = r.ok ? `Läuft: ${r.model} antwortet in ${r.ms} ms („${r.text}“)` : `Fehler: ${r.error}`;
      button.disabled = false;
    });
    return c; };
  d.providers.forEach((p) => prov.append(card(p, false)));
  $('#hub-add').addEventListener('click', () => { const k = $('#hub-preset').value, pr = d.presets[k] ?? { name: '', type: 'openai', baseUrl: 'https://', models: [] }; prov.prepend(card({ id: k || '', ...pr, enabled: true, hasKey: false }, true)); });
  const keys = $('#hub-keys');
  keys.innerHTML = `${d.keys.length ? d.keys.map((k) => `<div class="hub-key"><div><strong>${esc(k.name)}</strong><span class="muted small"> ${esc(k.prefix)}… · ${(k.scopes ?? ['ai']).map((s) => ({ ai: 'KI', speech: 'Sprachausgabe', discord: 'Discord' }[s])).join(' + ')} · ${k.requests} Anfragen · ${k.tokens.toLocaleString('de-DE')} Tokens im Monat${k.limit ? ` von ${k.limit.toLocaleString('de-DE')}` : ''}${k.lastUsed ? ` · zuletzt ${when(k.lastUsed)}` : ''}${k.revoked ? ' · gesperrt' : ''}</span></div>${k.revoked ? '' : `<button class="btn btn-danger" data-rev="${k.id}" type="button">Sperren</button>`}</div>`).join('') : '<p class="muted">Noch kein Zugang. Jede Anwendung bekommt einen eigenen Schlüssel.</p>'}
    <form id="hub-newkey" class="hub-grid wl-gap"><label class="wl-f">Name der Anwendung<input name="name" maxlength="60" autocomplete="off"></label><fieldset class="hub-scopes wl-f"><legend>Darf nutzen</legend><label class="wait-check"><input name="s-ai" type="checkbox" checked><span>KI (Chat und Bilder)</span></label><label class="wait-check"><input name="s-speech" type="checkbox"><span>Sprachausgabe (Haupt- und Zweitstimme)</span></label><label class="wait-check"><input name="s-discord" type="checkbox"><span>Discord-Zahlen (Mitglieder, Online, Sprachkanal)</span></label></fieldset><label class="wl-f">Monatslimit in Tokens (0 = unbegrenzt)<input name="limit" type="number" min="0" value="0"></label></form>
    <p><button class="btn btn-primary" id="hub-mk" type="button">Zugang anlegen</button> <span class="vw-err" id="hub-err" role="alert"></span></p>${d.created ? `<div class="hub-new"><strong>Dein neuer Schlüssel, er wird nur jetzt angezeigt:</strong><pre class="hub-code" id="hub-tok">${esc(d.created)}</pre></div>` : ''}`;
  keys.querySelectorAll('[data-rev]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Diesen Zugang sperren?')) return;
    try { await hub(await hubCall('/key/revoke', { id: b.dataset.rev })); } catch (x) { $('#hub-err').textContent = x.message; }
  }));
  $('#hub-mk').addEventListener('click', async () => { const f = $('#hub-newkey'); try { await hub(await hubCall('/key', { name: f.name.value, limit: f.limit.value, scopes: [f['s-ai'].checked && 'ai', f['s-speech'].checked && 'speech', f['s-discord'].checked && 'discord'].filter(Boolean) })); } catch (x) { $('#hub-err').textContent = x.message; } });
  $('#hub-tok')?.addEventListener('click', () => { navigator.clipboard?.writeText(d.created).then(() => toast('Kopiert.')).catch(() => {}); });
}

// ---------- Speech-Hub: ElevenLabs, Haupt- und Zweitstimme ----------
let sound = null; // läuft gerade
/** Ton holen und abspielen. Über Web Audio, weil die Sicherheitsregeln der Seite keine Ton-Dateien aus dem Speicher erlauben. */
async function play(path, body, onEnd) {
  const ctx = (play.ctx ??= new AudioContext()); // vor dem ersten await: Safari erlaubt Ton nur direkt nach dem Tippen
  ctx.resume(); sound?.stop(); sound = null;
  const r = await fetch(`/api/hub/speech/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Das hat nicht geklappt.');
  const src = ctx.createBufferSource();
  src.buffer = await ctx.decodeAudioData(await r.arrayBuffer());
  sound?.stop(); sound = src;
  src.connect(ctx.destination); src.onended = () => { if (sound === src) sound = null; onEnd(); }; src.start();
}
async function speech(apiUrl, data) {
  const el = $('#hub-speech'), nr = (n) => Number(n).toLocaleString('de-DE');
  let d; try { d = data ?? await hubCall('/speech'); } catch (e) { if (el.isConnected) el.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  if (!el.isConnected) return; // KI-Hub wurde inzwischen neu gezeichnet
  const curl = `curl ${apiUrl ?? 'https://api.…'}/v1/speech \\\n  -H "Authorization: Bearer DEIN_HUB_SCHLUESSEL" \\\n  -H "Content-Type: application/json" \\\n  -d '{"input":"Willkommen zu Hause.","voice":"main"}' -o ansage.mp3`;
  const slot = (id, label, hint) => { const cur = d[id], known = d.voices.some((v) => v.id === cur?.id);
    return `<div class="sp-voice" data-slot="${id}"><label class="wl-f">${label}<select name="${id}"${id === 'main' ? ' required' : ''}><option value="">${id === 'main' ? 'Bitte wählen' : 'Keine'}</option>${cur && !known ? `<option value="${esc(cur.id)}" selected>${esc(cur.name)}</option>` : ''}${d.voices.map((v) => `<option value="${esc(v.id)}"${v.id === cur?.id ? ' selected' : ''}>${esc(v.name)}${v.info ? ` (${esc(v.info)})` : ''}</option>`).join('')}</select></label>
      <p class="muted small">${hint}</p><button class="btn" type="button" data-preview>Hörprobe</button></div>`; };
  const eleven = d.hasKey && !d.error, team = d.voices.filter((v) => v.team), eigen = (v) => d.voices.some((x) => x.eigen && x.id === v?.id);
  const st = d.dienst, status = !st.laeuft ? 'läuft nicht' : !st.bereit ? 'startet' : 'bereit';
  el.innerHTML = `<p class="muted small">Anwendungen schicken einen Text und bekommen gesprochenen Ton zurück. Sie sagen nur „main“ oder „second“. Welche Stimme dahinter steckt, legst du hier fest.</p>
    <h4 class="sp-h">Eigene Stimmen <span class="hub-st ${st.bereit ? 'on' : ''}">${status}</span></h4>
    <p class="muted small">Laufen auf eurem Server und kosten nichts pro Zeichen.${!st.laeuft ? ' Der Sprachdienst fehlt noch. Er startet mit dem nächsten Server-Update.' : !st.bereit ? ' Beim ersten Start lädt das Modell, das dauert ein paar Minuten.' : ''}${st.laeuft && !st.klonen ? ` Aufnahmen aus dem Team sind noch gesperrt. ${esc(st.grund || 'Auf dem Server fehlt HF_TOKEN.')}` : ''}</p>
    ${team.length ? `<ul class="sp-team">${team.map((v) => `<li><span><strong>${esc(v.name)}</strong><span class="muted small">${[d.main, d.second].map((x, i) => (x?.id === v.id ? ['Hauptstimme', 'Zweitstimme'][i] : '')).filter(Boolean).join(', ') || 'spricht gerade nirgends'}</span></span><button class="btn btn-danger" type="button" data-weg="${esc(v.id)}" aria-label="Stimme von ${esc(v.name)} löschen">Löschen</button></li>`).join('')}</ul>` : '<p class="muted small">Aus dem Team hat noch niemand eine Stimme aufgenommen.</p>'}
    ${d.seite ? `<p class="small">Aufnehmen unter <a href="${esc(d.seite)}" target="_blank" rel="noopener">${esc(d.seite.replace('https://', ''))}</a>, jede Person nur für sich selbst.</p>` : ''}
    ${d.error ? `<p class="vw-err wl-gap" role="alert">${esc(d.error)}</p>` : ''}
    <form id="sp-form" class="wl-gap"><div class="hub-grid">
      ${slot('main', 'Hauptstimme', 'Spricht immer, wenn eine Anwendung nichts anderes sagt.')}${slot('second', 'Zweitstimme', 'Spricht, wenn die Anwendung „second“ verlangt.')}
      ${eleven ? `<label class="wl-f">Modell bei ElevenLabs<select name="model">${Object.entries(d.models).map(([k, n]) => `<option value="${k}"${k === d.model ? ' selected' : ''}>${esc(n)} (${esc(k)})</option>`).join('')}</select></label>
      <label class="wl-f">Zeichen im Monat bei ElevenLabs (0 = ohne Limit)<input name="limit" type="number" min="0" step="1" required value="${d.limit}"></label>` : ''}</div>
      ${eleven ? `<p class="muted small">Diesen Monat bei ElevenLabs gesprochen: ${nr(d.used)}${d.limit ? ` von ${nr(d.limit)}` : ''} Zeichen.</p>` : ''}
      <div class="vw-save"><button class="btn btn-primary" type="submit">Stimmen speichern</button><span class="vw-err" role="alert"></span></div></form>
    ${d.main ? `<form id="sp-test" class="sp-test" novalidate><label class="wl-f">Eigenen Text sprechen lassen<textarea class="learn-ta" name="text" rows="2" maxlength="300">Willkommen bei Ayvo. Dein Zuhause wird deine rechte Hand.</textarea></label>
      <p class="muted small">Es sprechen die gespeicherten Stimmen.${eigen(d.main) && (!d.second || eigen(d.second)) ? '' : ' Stimmen von ElevenLabs verbrauchen dabei Guthaben.'}</p>
      <div class="vw-save"><button class="btn" type="button" data-say="main">Hauptstimme (${esc(d.main.name)})</button>${d.second ? `<button class="btn" type="button" data-say="second">Zweitstimme (${esc(d.second.name)})</button>` : ''}<span class="vw-err" role="alert"></span></div></form>
    <p class="muted small wl-gap">So ruft eine Anwendung sie auf. Der Zugang braucht den Bereich „Sprachausgabe“.</p><pre class="hub-code">${esc(curl)}</pre>` : ''}
    <details class="sp-key wl-gap"><summary>ElevenLabs, optional <span class="hub-st ${eleven ? 'on' : ''}">${!d.hasKey ? 'aus' : d.error ? 'Problem' : d.ownKey ? 'an' : 'an, aus der .env'}</span></summary>
      <form id="sp-key" novalidate><label class="wl-f">Neuer Schlüssel<input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="${d.hasKey ? 'Zum Ersetzen hier eintragen' : 'sk_…'}"></label>
      <p class="muted small">Nur nötig, wenn ihr Stimmen von ElevenLabs nutzen wollt. Die kosten Geld pro Zeichen. Der Schlüssel braucht die Rechte „Text to Speech“ und „Voices: Read“.</p>
      <div class="vw-save"><button class="btn" type="submit">Schlüssel speichern</button>${d.ownKey ? '<button class="btn btn-danger" type="button" data-delkey>Entfernen</button>' : ''}<span class="vw-err" role="alert"></span></div></form></details>`;
  const send = (form, path, body, msg) => hubCall(`/speech${path}`, body()).then((x) => { toast(msg); return speech(apiUrl, x); }).catch((x) => { form.querySelector('[role=alert]').textContent = x.message; });
  const key = $('#sp-key'), form = $('#sp-form'), test = $('#sp-test');
  key.addEventListener('submit', (e) => { e.preventDefault(); if (key.key.value.trim()) send(key, '/key', () => ({ key: key.key.value }), 'Schlüssel gespeichert.'); });
  key.querySelector('[data-delkey]')?.addEventListener('click', () => { if (confirm('Den ElevenLabs-Schlüssel entfernen? Stimmen von ElevenLabs sprechen danach nicht mehr, außer in der .env steht einer. Eigene Stimmen laufen weiter.')) send(key, '/key', () => ({ key: '' }), 'Entfernt.'); });
  form?.addEventListener('submit', (e) => { e.preventDefault(); send(form, '', () => ({ main: form.main.value, second: form.second.value, model: form.model?.value ?? d.model, limit: form.limit ? Number(form.limit.value) : d.limit }), 'Stimmen gespeichert.'); });
  el.querySelectorAll('[data-weg]').forEach((b) => b.addEventListener('click', () => { const v = team.find((x) => x.id === b.dataset.weg); if (confirm(`Die Stimme von ${v.name} endgültig löschen? Sie lässt sich nur mit einer neuen Aufnahme zurückholen.`)) send(form, '/weg', () => ({ id: v.id }), 'Stimme gelöscht.'); }));
  const listen = async (b, box, path, body) => { const label = b.textContent, back = () => { b.textContent = label; b.disabled = false; }; b.disabled = true; b.textContent = 'Spielt …'; box.querySelector('[role=alert]').textContent = '';
    try { await play(path, body, back); } catch (x) { back(); box.querySelector('[role=alert]').textContent = x.message; } };
  form?.querySelectorAll('.sp-voice').forEach((v) => { const sel = v.querySelector('select'), b = v.querySelector('[data-preview]');
    const sync = () => { b.hidden = !d.voices.find((x) => x.id === sel.value)?.preview; }; sel.addEventListener('change', sync); sync();
    b.addEventListener('click', () => listen(b, form, `preview/${encodeURIComponent(sel.value)}`)); });
  test?.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => listen(b, test, 'test', { text: test.text.value, voice: b.dataset.say })));
  el.querySelector('.hub-code')?.addEventListener('click', () => { navigator.clipboard?.writeText(curl).then(() => toast('Kopiert.')).catch(() => {}); });
}

// ---------- Warteliste (Landingpage), lädt eigene Zahlen ----------
async function waitlist() {
  const el = $('#pane-waitlist');
  try {
    const r = await fetch('/api/waitlist'); if (!r.ok) throw new Error();
    const w = await r.json(), pct = Math.min(100, Math.round((w.count / w.goal) * 100)), max = Math.max(1, ...w.days.map((d) => d.n));
    el.innerHTML = `<div class="vw-panel card"><p class="muted small">Bestätigte Einträge</p>
      <p class="wl-big"><strong>${w.count.toLocaleString('de-DE')}</strong><span> von ${w.goal.toLocaleString('de-DE')}</span></p>
      <div class="wl-bar" role="img" aria-label="${pct} Prozent des Ziels"><i data-w="${pct}"></i></div>
      <p class="muted small">${w.mail ? '' : 'Es ist kein Mail-Versand eingerichtet (NOREPLY_PASS): Einträge zählen sofort, ohne Bestätigung.'}</p></div>
      ${w.pending ? `<div class="vw-panel card wl-gap wl-pend"><div><p><strong>${w.pending.toLocaleString('de-DE')}</strong> ${w.pending === 1 ? 'Person hat' : 'Personen haben'} noch nicht bestätigt</p>
        <p class="muted small">${w.resend ? `Mail nicht angekommen? ${w.resend === 1 ? 'Eine Person kann' : `${w.resend.toLocaleString('de-DE')} Personen können`} den Link jetzt noch einmal bekommen.` : 'Gerade ist niemand fällig.'} Höchstens zweimal pro Person, mit etwas Abstand.</p></div>
        <button class="btn" type="button" data-resend ${w.mail && w.resend ? '' : 'disabled'}>Mail erneut senden</button><p class="vw-err" id="e-resend" role="alert"></p></div>` : ''}
      <div class="vw-panel card wl-gap"><p class="muted small">Neue Einträge, letzte 14 Tage</p>
      <div class="wl-days">${w.days.map((d) => `<span title="${d.day}: ${d.n}"><i data-h="${Math.max(3, Math.round((d.n / max) * 100))}"></i></span>`).join('')}</div></div>
      <p class="wl-gap"><a class="btn" href="/api/waitlist.csv">${ico('save')}Liste als CSV herunterladen</a></p>
      <form id="f-news" class="vw-panel card wl-gap" novalidate>
        <p class="muted small">Newsletter an alle ${w.count.toLocaleString('de-DE')} bestätigten Adressen. Der Abmeldelink wird automatisch angehängt. Der Text wird zu einer gestalteten Mail. Schreibweise: <code># Überschrift</code>, <code>- Liste</code>, <code>**fett**</code>, <code>[Text](https://…)</code> als Link, eine Zeile nur mit <code>[Text](https://…)</code> wird zum Knopf, <code>{vorname}</code> setzt den Vornamen ein.</p>
        <label class="wl-f">Betreff<input id="n-subject" maxlength="140" autocomplete="off"></label>
        <label class="wl-f">Text<textarea id="n-text" rows="9" maxlength="8000" placeholder="Hallo, …"></textarea></label>
        <label class="wl-f">Testadresse<input id="n-test" type="email" placeholder="du@beispiel.de" autocomplete="off"></label>
        <div class="vw-save"><button class="btn" type="button" data-news="preview">Vorschau</button><button class="btn" type="button" data-news="test">Test senden</button><button class="btn btn-primary" type="button" data-news="all" ${w.mail && w.count ? '' : 'disabled'}>An alle senden</button><span class="vw-err" id="e-news" role="alert"></span></div>
        <iframe id="n-prev" class="wl-prev" title="Vorschau der Mail" hidden></iframe>
      </form>
      <div class="vw-panel card wl-gap"><p class="muted small">Zuletzt gesendet</p>${w.sent.length ? w.sent.map((s) => `<p class="wl-sent"><strong>${esc(s.subject)}</strong><span>${s.n} Empfänger · ${when(s.at)}${s.by ? ' · ' + esc(s.by) : ''}</span></p>`).join('') : '<p class="muted">Noch nichts gesendet.</p>'}</div>`;
    el.querySelectorAll('[data-w]').forEach((i) => { i.style.width = `${i.dataset.w}%`; }); // per Skript, Inline-Styles blockiert die CSP
    el.querySelectorAll('[data-h]').forEach((i) => { i.style.height = `${i.dataset.h}%`; });
  } catch { el.innerHTML = '<p class="muted">Die Zahlen konnten nicht geladen werden.</p>'; }
}

// ---------- Ereignisse ----------
const val = (root, k) => root.querySelector(`[data-k="${k}"]`);
async function reload() { D = await call(''); paint(); }
function paint() {
  $('#me-name').textContent = D.name;
  overview(); orders(); products(); settings(); waitlist(); demoCard(); demoAppCard(); hub();
}
const PANES = { overview: ['Übersicht', 'Der Shop in Zahlen'], waitlist: ['Warteliste', 'Wer auf Ayvo wartet'], hub: ['KI-Hub', 'Eine Schnittstelle für OpenAI, Claude, Gemini und mehr'], orders: ['Bestellungen', 'Eingänge bearbeiten und Status setzen'], products: ['Produkte und Preise', 'Was der Shop anbietet und was es kostet'], settings: ['Versand und Zahlung', 'Versandarten, Zahlungsarten und Bankdaten'] };
function navOpen(open) {
  $('.shell').classList.toggle('nav-open', open);
  $('#nav-toggle').setAttribute('aria-expanded', String(open));
  $('#nav-toggle').setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
}
function pane(name) {
  for (const b of document.querySelectorAll('.vw-nav .tab')) b.toggleAttribute('aria-current', b.dataset.pane === name);
  [$('#page-title').textContent, $('#page-sub').textContent] = PANES[name];
  navOpen(false);
  for (const p of Object.keys(PANES)) $(`#pane-${p}`).hidden = p !== name;
  history.replaceState(null, '', name === 'overview' ? location.pathname : `#${name}`);
}
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  try {
    if (t.dataset.f) { filter = t.dataset.f; if (!D.orders.some((o) => o.number === sel && (filter === 'alle' || o.status === filter))) sel = null; return orders(); }
    if (t.dataset.o) { sel = t.dataset.o; orders(); return $('.o-detail')?.scrollIntoView({ block: 'start' }); }
    if (t.dataset.back !== undefined) { sel = null; return orders(); }
    if (t.dataset.st) { await call(`/order/${sel}`, { status: t.dataset.st }); await reload(); return toast(`Status: ${STATUS[t.dataset.st]}`); }
    if (t.dataset.note !== undefined) { await call(`/order/${sel}`, { note: $('#o-note').value }); await reload(); return toast('Notiz gespeichert.'); }
    if (t.dataset.demo) {
      if (t.dataset.demo === 'off' && t.dataset.armed !== '1') { t.dataset.armed = '1'; t.textContent = 'Wirklich freigeben?'; return setTimeout(() => demoCard(), 4000); }
      await fetch('/api/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: t.dataset.demo === 'on' }) });
      await demoCard(); return toast(t.dataset.demo === 'on' ? 'Demo-Modus ist an.' : 'Der Shop nimmt jetzt Bestellungen an.');
    }
    if (t.dataset.resend !== undefined) {
      const err = $('#e-resend'); err.textContent = '';
      if (t.dataset.armed !== '1') { t.dataset.armed = '1'; t.textContent = 'Wirklich senden?'; return setTimeout(() => { if (t.disabled) return; t.dataset.armed = ''; t.textContent = 'Mail erneut senden'; }, 4000); }
      t.disabled = true; t.textContent = 'Wird geprüft …';
      try {
        const r = await fetch('/api/waitlist/resend', { method: 'POST' });
        const out = await r.json().catch(() => ({}));
        if (r.ok) { toast(out.sent === 1 ? 'Wird an eine Person gesendet.' : `Wird an ${out.sent} Personen gesendet.`); t.textContent = 'Wird gesendet'; setTimeout(waitlist, Math.min(20_000, 1000 + out.sent * 350)); return; }
        err.textContent = out.error || 'Das hat nicht geklappt.';
      } catch { err.textContent = 'Keine Verbindung. Bitte versuche es noch einmal.'; }
      t.disabled = false; t.dataset.armed = ''; t.textContent = 'Mail erneut senden';
      return;
    }
    if (t.dataset.news) {
      const err = $('#e-news'); err.textContent = '';
      const body = { subject: $('#n-subject').value, text: $('#n-text').value };
      if (t.dataset.news === 'preview') {
        const r = await fetch('/api/waitlist/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!r.ok) { err.textContent = 'Die Vorschau hat nicht geklappt.'; return; }
        const f = $('#n-prev'); f.hidden = false; f.src = `/api/waitlist/preview?t=${Date.now()}`; return;
      }
      if (t.dataset.news === 'test') body.testTo = $('#n-test').value;
      else if (t.dataset.armed !== '1') { t.dataset.armed = '1'; t.textContent = 'Wirklich an alle?'; return setTimeout(() => { t.dataset.armed = ''; t.textContent = 'An alle senden'; }, 4000); }
      t.disabled = true;
      try {
        const r = await fetch('/api/waitlist/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) err.textContent = out.error || 'Das hat nicht geklappt.'; else { toast(out.test ? 'Testmail gesendet.' : `Wird an ${out.sent} Adressen gesendet.`); if (!out.test) waitlist(); }
      } finally { t.disabled = false; t.dataset.armed = ''; if (t.dataset.news === 'all') t.textContent = 'An alle senden'; }
      return;
    }
    if (t.dataset.copy) { try { await navigator.clipboard.writeText(t.dataset.copy); } catch { /* ohne Zwischenablage */ } return toast('Kopiert.'); }
  } catch (err) { if (err.status === 401) location.reload(); toast(err.message); }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    if (f.id === 'f-products') {
      $('#e-products').textContent = '';
      const body = { products: {}, mounts: {}, extras: {} };
      f.querySelectorAll('[data-p]').forEach((r) => { body.products[r.dataset.p] = { name: val(r, 'name').value, short: val(r, 'short').value, price: val(r, 'price').value, was: val(r, 'was').value, active: val(r, 'active').checked }; });
      f.querySelectorAll('[data-m]').forEach((r) => { body.mounts[r.dataset.m] = val(r, 'price').value; });
      f.querySelectorAll('[data-e]').forEach((r) => { body.extras[r.dataset.e] = val(r, 'price').value; });
      await call('/products', body); await reload(); toast('Produkte gespeichert.');
    }
    if (f.id === 'f-settings') {
      $('#e-settings').textContent = '';
      const shipping = [...f.querySelectorAll('[data-s]')].map((r) => ({ id: r.dataset.s, label: val(r, 'label').value, text: val(r, 'text').value, price: val(r, 'price').value, freeFrom: val(r, 'freeFrom').value, active: val(r, 'active').checked }));
      await call('/settings', { shipping, payments: { anfrage: $('#p-anfrage').checked, vorkasse: $('#p-vorkasse').checked, mollie: $('#p-mollie') ? $('#p-mollie').checked : D.payments.mollie }, bank: { holder: $('#b-holder').value, iban: $('#b-iban').value, bic: $('#b-bic').value, bank: $('#b-bank').value } });
      await reload(); toast('Einstellungen gespeichert.');
    }
  } catch (err) { const el = f.id === 'f-products' ? $('#e-products') : $('#e-settings'); el.textContent = err.message; }
});

async function boot() {
  document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = ico(el.dataset.icon); el.classList.add('ico'); });
  const err = new URLSearchParams(location.search).get('fehler');
  if (err) history.replaceState(null, '', location.pathname + location.hash);
  try { D = await call(''); } catch (x) {
    $('#login').hidden = false;
    const msg = x.status === 403 ? x.message : { login: 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.', team: 'Du gehörst nicht zum Ayvo-Team.' }[err];
    $('#login-error').textContent = msg ?? ''; $('#login-error').hidden = !msg;
    if (x.status === 403) { $('#login-btn').hidden = true; $('#login-out').hidden = false; $('#login-out').addEventListener('click', async () => { await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }); location.reload(); }); }
    return;
  }
  $('#app').hidden = false;
  paint();
  for (const b of document.querySelectorAll('.vw-nav .tab')) b.addEventListener('click', () => pane(b.dataset.pane));
  $('#nav-toggle').addEventListener('click', () => navOpen($('#nav-toggle').getAttribute('aria-expanded') !== 'true'));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') navOpen(false); });
  $('.shell').addEventListener('click', (e) => { if (e.target === e.currentTarget) navOpen(false); });
  $('#logout').addEventListener('click', async () => { await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }); location.reload(); });
  const start = location.hash.slice(1);
  if (PANES[start]) pane(start);
}
boot();
