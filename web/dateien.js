'use strict';
// Dateien der Entwicklung (src/devdateien.js): hochladen in Stücken bis 2 GB, Prüfergebnis, Links. Inhalte von Nutzern werden nur als Text gesetzt, nie als HTML.
// Linien-Icons (basieren auf Lucide, ISC-Lizenz). Feste Werte, keine Nutzerdaten.
const ICONS = {
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  lupe: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  pfeil: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  zu: '<path d="M18 6 6 18M6 6l12 12"/>',
  hoch: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  runter: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  datei: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h6"/>',
  paket: '<path d="m3 7 9-4 9 4v10l-9 4-9-4z"/><path d="m3 7 9 4 9-4M12 11v10"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>',
  bild: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-4 3 2 4-4 4 4"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  schluessel: '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M16 7l3 3M13.5 9.5l2 2"/>',
};
const ARTEN = [[/\.(zip|tar|tgz|gz|7z|rar|xz|jar|apk|exe|msi|dmg|deb)$/i, 'paket', 'violet'], [/\.(png|jpe?g|gif|webp|svg|mp4|mov|fig|psd)$/i, 'bild', 'pink'], [/\.(js|mjs|ts|tsx|jsx|py|sh|json|ya?ml|html|css|sql|c|cpp|h|rs|go|java|kt|env|toml)$/i, 'code', 'green']];
const $ = (s) => document.querySelector(s);
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
function h(name, attrs = {}, ...kids) {
  const e = document.createElement(name);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const groesse = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${n && Math.max(1, Math.round(n / 1024))} KB`).replace('.', ',');
const tag = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
let me = null, filter = 'alle', offen = null, takt = 0, uhr = 0;
async function api(path, body) {
  const r = await fetch(`/api/dateien${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined).catch(() => { throw new Error('Keine Verbindung zum Server. Bitte versuch es noch einmal.'); });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Das hat nicht geklappt. Bitte versuch es noch einmal.'), { status: r.status });
  return out;
}
function melde(t) { const m = $('#meldung'); ($('#blatt').open ? $('#blatt') : document.body).append(m); m.textContent = t; m.hidden = false; clearTimeout(uhr); uhr = setTimeout(() => { m.hidden = true; }, 3500); }
const fehler = (t = '') => { $('#fehler').textContent = t; $('#fehler').hidden = !t; };

// ---------- Liste ----------
const STUFE = { wartet: 'prueft', prueft: 'prueft', fund: 'fund', sauber: 'genehmigt', frei: 'genehmigt', fehler: 'offen' };
const chip = (f) => h('span', { class: 'gb-chip', 'data-s': STUFE[f.status] }, f.status === 'prueft' && f.stand ? `Prüft, ${Math.round(f.stand * 100)} %` : f.status === 'fund' ? `${f.funde} ${f.funde === 1 ? 'Fund' : 'Funde'}` : { wartet: 'Wartet', prueft: 'Prüft', sauber: 'Geprüft', frei: 'Freigegeben', fehler: 'Nicht geprüft' }[f.status]);
function maleListe() {
  const wort = $('#suche').value.trim().toLowerCase();
  const list = me.dateien.filter((f) => (filter === 'meine' ? f.mein : filter === 'fund' ? ['fund', 'fehler'].includes(f.status) : true) && `${f.name} ${f.von} ${f.notiz}`.toLowerCase().includes(wort));
  $('#liste').replaceChildren(...list.map((f) => { const [, i, k] = ARTEN.find(([r]) => r.test(f.name)) ?? [0, 'datei', 'blue']; return h('li', {}, h('button', { class: 'gb-zeile', type: 'button', onclick: () => oeffne(f.id) }, h('span', { class: 'kachel', style: { '--k': `var(--${k})` } }, icon(i)), h('span', {}, h('strong', {}, f.name), h('small', {}, `${groesse(f.size)}, ${f.mein ? 'von dir' : f.von}, bis ${tag(f.bis)}${f.geteilt ? ', Link aktiv' : ''}`)), chip(f))); }));
  $('#leer').hidden = list.length > 0;
  $('#leer').textContent = wort ? 'Dazu gibt es keine Datei.' : filter === 'fund' ? 'Keine Datei mit offenem Fund.' : filter === 'meine' ? 'Du hast noch nichts hochgeladen.' : 'Noch keine Dateien. Lade oben die erste hoch.';
  $('#t-liste').textContent = { alle: 'Alle Dateien', meine: 'Von mir', fund: 'Mit Fund' }[filter];
  $('#platz').textContent = `${groesse(me.belegt)} von ${groesse(me.gesamt)} belegt`;
  for (const b of document.querySelectorAll('[data-filter]')) { b.setAttribute('aria-pressed', String(b.dataset.filter === filter)); }
}
/** Neu laden. Solange etwas geprüft wird, alle paar Sekunden. */
async function lade() {
  clearTimeout(takt);
  try { me = await api(''); fehler(); maleListe(); if (offen && $('#blatt').open && $('#blatt').dataset.lebt) { const f = await api(`/${offen}`); if (!['wartet', 'prueft'].includes(f.status)) zeige(f); } } catch (e) { fehler(e.message); return; }
  if (me.dateien.some((f) => ['wartet', 'prueft'].includes(f.status))) takt = setTimeout(lade, 2500);
}

// ---------- Eine Datei ----------
function blatt(titel, unter, ...inhalt) {
  $('#blatt-inhalt').replaceChildren(h('div', { class: 'kopf' }, h('div', {}, h('h2', { id: 'blatt-titel', tabindex: '-1' }, titel), h('p', {}, unter)), h('button', { class: 'zu', type: 'button', 'aria-label': 'Schließen', onclick: () => $('#blatt').close() }, icon('zu'))), ...inhalt.filter(Boolean));
  if (!$('#blatt').open) $('#blatt').showModal();
  $('#blatt').scrollTop = 0; $('#blatt-titel').focus();
}
async function oeffne(id) { try { zeige(await api(`/${id}`)); } catch (e) { melde(e.message); } }
/** Knopf, der eine Anfrage schickt und das Blatt neu zeichnet. */
const tu = (id, was, name, text, klasse = '', body = {}) => h('button', { class: `btn ${klasse}`, type: 'button', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { zeige(await api(`/${id}/${was}`, typeof body === 'function' ? body() : body)); melde(text); lade(); } catch (err) { melde(err.message); b.disabled = false; } } }, name);
/** Geschwärzte Stelle im Umfeld hervorheben. */
const umfeld = (t) => h('code', {}, t.split(/(\S*•+\S*)/).map((x) => (x.includes('•') ? h('b', {}, x) : x)));
function zeige(f) {
  offen = f.id; const laeuft = ['wartet', 'prueft'].includes(f.status), echte = f.fundstellen.filter((x) => !x.harmlos), harmlos = f.fundstellen.filter((x) => x.harmlos);
  if (laeuft) $('#blatt').dataset.lebt = '1'; else delete $('#blatt').dataset.lebt;
  const g = f.geprueft, stand = { wartet: ['Wartet auf die Prüfung', 'Eine andere Datei ist noch dran.'], prueft: ['Wird gerade geprüft', 'Große Dateien brauchen ein paar Minuten. Du kannst die Seite schließen.'],
    sauber: ['Nichts gefunden', `${g?.dateien === 1 ? 'Eine Datei' : `${g?.dateien ?? 0} Dateien`} durchsucht. Teilen ist möglich. Eine Garantie ist das nicht: Neue oder ungewöhnliche Schlüssel können durchrutschen.`],
    fund: [f.funde === 1 ? 'Ein möglicher Zugang' : `${f.funde} mögliche Zugänge`, 'Teilen ist gesperrt. Ist ein Zugang echt, tausch ihn aus und lade die Datei ohne ihn neu hoch.'],
    frei: [`Freigegeben von ${f.freigabe?.byName}`, f.freigabe?.grund], fehler: ['Ließ sich nicht prüfen', 'Teilen ist gesperrt, bis der Lead Developer oder die Leitung die Datei freigibt.'] }[f.status];
  const stelle = (x) => h('li', { class: x.harmlos ? 'harmlos' : null }, h('strong', {}, x.art), h('small', {}, `${x.datei}${x.zeile ? `, Zeile ${x.zeile}` : ''}`), x.umfeld ? umfeld(x.umfeld) : null);
  const tage = h('select', {}, [[1, '1 Tag'], [7, '7 Tage'], [30, '30 Tage']].map(([v, t]) => h('option', { value: v, selected: v === 7 }, t))), grund = h('textarea', { maxlength: 300 }), nachricht = h('input', { maxlength: 300, autocomplete: 'off', placeholder: 'Freiwillig' }), adresse = f.link && h('input', { readonly: true, value: f.link.url, 'aria-label': 'Link zur Datei', onfocus: (e) => e.target.select() });
  blatt(f.name, `${groesse(f.size)}, ${f.mein ? 'von dir' : `von ${f.von}`} am ${tag(f.at)}. Wird am ${tag(f.bis)} gelöscht.`,
    f.notiz ? h('p', { class: 'muted' }, f.notiz) : null,
    h('div', { class: 'da-hinweis', 'data-s': f.status }, h('strong', {}, stand[0]), h('p', {}, stand[1]), laeuft && f.stand ? h('progress', { max: 1, value: f.stand, 'aria-label': 'Prüfung' }) : null, f.ki ? h('p', {}, `Ayvo AI: ${f.ki}`) : null),
    f.hinweise.length ? h('ul', { class: 'fa-hinweise' }, f.hinweise.map((x) => h('li', {}, x))) : null,
    echte.length ? h('ul', { class: 'da-stellen' }, echte.map(stelle)) : null,
    harmlos.length ? h('details', {}, h('summary', {}, `${harmlos.length} vermutlich harmlose Stellen, laut Ayvo AI`), h('ul', { class: 'da-stellen' }, harmlos.map(stelle))) : null,
    f.laden ? h('div', { class: 'gb-knoepfe' }, h('a', { class: 'btn btn-primary', href: `/api/dateien/${f.id}/laden`, download: f.name }, icon('runter'), 'Herunterladen')) : null,
    f.darf.teilen ? h('section', { class: 'gb-entscheid' }, h('h3', {}, 'Link zum Teilen'), f.link ? h('div', { class: 'da-link field' }, adresse, h('button', { class: 'btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(f.link.url); melde('Link kopiert'); } catch { adresse.select(); melde('Drück jetzt Strg und C'); } } }, 'Kopieren')) : null,
      h('p', {}, f.link ? `Jeder mit dem Link kann die Datei ohne Anmeldung laden, bis ${tag(f.link.bis)}. Bisher ${f.abrufe === 1 ? '1 Abruf' : `${f.abrufe} Abrufe`}.` : 'Jeder mit dem Link kann die Datei ohne Anmeldung laden, solange er gilt.'),
      f.link ? h('div', { class: 'gb-knoepfe' }, tu(f.id, 'linkweg', 'Link zurücknehmen', 'Link zurückgenommen', 'btn-danger')) : h('div', { class: 'da-link' }, h('label', { class: 'field' }, h('span', {}, 'Gültig für'), tage), h('div', { style: { 'align-self': 'end' } }, tu(f.id, 'link', 'Link erstellen', 'Link erstellt', '', () => ({ tage: tage.value }))))) : null,
    f.darf.chat ? h('section', { class: 'gb-entscheid' }, h('h3', {}, 'In #dev-chat teilen'), h('p', {}, 'Der Bot postet eine Karte. Öffnen kann sie nur die Entwicklung.'), h('div', { class: 'da-link' }, h('label', { class: 'field' }, h('span', {}, 'Nachricht dazu'), nachricht), h('div', { style: { 'align-self': 'end' } }, tu(f.id, 'chat', 'Posten', 'Steht in #dev-chat', '', () => ({ text: nachricht.value }))))) : null,
    f.darf.freigeben ? h('section', { class: 'gb-entscheid' }, h('h3', {}, 'Trotzdem freigeben'), h('label', { class: 'field' }, h('span', {}, 'Warum ist das in Ordnung?'), grund), h('div', { class: 'gb-knoepfe' }, tu(f.id, 'freigeben', 'Freigeben', 'Freigegeben', '', () => ({ grund: grund.value })))) : null,
    f.darf.loeschen ? h('div', { class: 'gb-knoepfe' }, f.darf.pruefen ? tu(f.id, 'pruefen', 'Noch einmal prüfen', 'Wird geprüft') : null, h('button', { class: 'btn btn-danger', type: 'button', onclick: async (e) => { const b = e.currentTarget; if (!b.dataset.sicher) { b.dataset.sicher = '1'; b.textContent = 'Wirklich endgültig löschen?'; return; } try { await api(`/${f.id}/loeschen`, {}); $('#blatt').close(); melde('Datei gelöscht'); lade(); } catch (err) { melde(err.message); } } }, 'Datei löschen')) : null);
}

// ---------- Hochladen: Stücke zu 32 MB, bei einem Aussetzer geht es an derselben Stelle weiter ----------
const STUECK = 32 * 1024 ** 2;
function schicke(stueck, kopf, fortschritt, halt) {
  return new Promise((ok, nein) => {
    const x = new XMLHttpRequest(); x.open('POST', '/api/dateien/hochladen'); for (const [k, v] of Object.entries(kopf)) x.setRequestHeader(k, v);
    halt.jetzt = () => x.abort(); x.upload.onprogress = (e) => fortschritt(e.loaded);
    x.onload = () => { let out = {}; try { out = JSON.parse(x.responseText); } catch { /* keine lesbare Antwort */ } x.status < 300 ? ok(out) : nein(Object.assign(new Error(out.error || 'Das hat nicht geklappt.'), { status: x.status, got: out.got })); };
    x.onabort = () => nein(Object.assign(new Error('Abgebrochen'), { status: -1 })); x.onerror = () => nein(Object.assign(new Error('Keine Verbindung zum Server.'), { status: 0 })); x.send(stueck);
  });
}
async function ladeHoch(datei) {
  const halt = {}, text = h('small', {}, 'Startet'), balken = h('progress', { max: 1, value: 0, 'aria-label': `Upload von ${datei.name}` }), knopf = h('button', { type: 'button', 'aria-label': `Upload von ${datei.name} abbrechen`, onclick: () => { halt.aus = true; halt.jetzt?.(); } }, icon('zu'));
  const zeile = h('li', {}, h('div', {}, h('strong', {}, datei.name), text), knopf, balken); $('#uploads').append(zeile);
  const schluss = (t) => { zeile.classList.add('schlecht'); text.textContent = t; balken.remove(); knopf.setAttribute('aria-label', 'Meldung schließen'); knopf.onclick = () => zeile.remove(); };
  if (datei.size > me.max) { schluss('Zu groß, höchstens 2 GB.'); return; }
  if (!datei.size) { schluss('Die Datei ist leer.'); return; }
  let id = '', off = 0, versuche = 0; const start = Date.now(), kopf = { 'X-File-Name': encodeURIComponent(datei.name), 'X-Notiz': encodeURIComponent($('#notiz').value), 'X-Tage': $('#tage').value, 'X-Total': String(datei.size), 'Content-Type': 'application/octet-stream' };
  const male = (n) => { const da = off + n, sek = (Date.now() - start) / 1000, rest = sek > 3 && da ? (datei.size - da) / (da / sek) : 0; balken.value = da / datei.size; text.textContent = `${groesse(da)} von ${groesse(datei.size)}${rest > 90 ? `, noch ${Math.round(rest / 60)} Minuten` : rest > 5 ? `, noch ${Math.round(rest)} Sekunden` : ''}`; };
  while (off < datei.size) {
    if (halt.aus) { zeile.remove(); return; }
    try {
      const r = await schicke(datei.slice(off, off + STUECK), { ...kopf, 'X-Offset': String(off), ...(id ? { 'X-Upload': id } : {}) }, male, halt);
      versuche = 0;
      if (r.upload) { id = r.upload; off = r.got; } else { zeile.remove(); $('#notiz').value = ''; melde('Hochgeladen, die Prüfung läuft'); lade(); return; }
    } catch (e) {
      if (e.status === -1) { zeile.remove(); return; }
      if (e.status === 409 && Number.isInteger(e.got)) { off = e.got; if (++versuche < 5) { await new Promise((r) => setTimeout(r, 1000 * versuche)); continue; } }
      if ([0, 502, 503, 504].includes(e.status) && id && ++versuche < 5) { text.textContent = 'Verbindung weg, versucht es gleich wieder'; await new Promise((r) => setTimeout(r, 2000 * versuche)); continue; }
      schluss(e.message); return;
    }
  }
}
let reihe = Promise.resolve(), unterwegs = 0;
function nimm(dateien) { for (const d of dateien) { unterwegs++; reihe = reihe.then(() => ladeHoch(d)).catch((e) => melde(e.message)).finally(() => { unterwegs--; }); } $('#wahl').value = ''; }

(async () => {
  document.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(el.dataset.icon)));
  const q = new URLSearchParams(location.search), err = q.get('fehler'), ziel = 'ayvo.dateien';
  try { me = await api(''); } catch (e) {
    if (e.status === 401) try { if (!err) sessionStorage.setItem(ziel, q.get('d') ?? ''); } catch { /* dann ohne Sprung zur Datei */ }
    const t = { login: 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.', server: 'Du bist nicht auf dem Ayvo-Discord-Server.' }[err] ?? (e.status === 401 ? '' : e.message);
    $('#login-error').textContent = t; $('#login-error').hidden = !t; $('#login').hidden = false; return;
  }
  let sprung = q.get('d'); try { sprung ||= sessionStorage.getItem(ziel); sessionStorage.removeItem(ziel); } catch { /* ohne Speicher */ }
  history.replaceState(null, '', location.pathname);
  $('#app').hidden = false; $('#me-avatar').src = me.avatar; $('#me-name').textContent = me.name; $('#me-tag').textContent = `@${me.tag}`;
  $('#logout').addEventListener('click', async () => { await fetch('/auth/logout', { method: 'POST' }); location.reload(); });
  $('#ansicht').addEventListener('click', () => $('.bar-foot .theme-btn').click());
  for (const b of document.querySelectorAll('[data-filter]')) b.addEventListener('click', () => { filter = b.dataset.filter; maleListe(); });
  $('#suche').addEventListener('input', maleListe);
  $('#hoch').addEventListener('submit', (e) => e.preventDefault());
  $('#wahl').addEventListener('change', (e) => nimm([...e.target.files]));
  for (const [t, an] of [['dragover', true], ['dragleave', false], ['drop', false]]) $('#ablage').addEventListener(t, (e) => { e.preventDefault(); $('#ablage').classList.toggle('drueber', an); if (t === 'drop') nimm([...e.dataTransfer.files]); });
  addEventListener('beforeunload', (e) => { if (unterwegs) e.preventDefault(); });
  $('#blatt').addEventListener('click', (e) => { if (e.target === e.currentTarget && !e.currentTarget.querySelector('textarea')) e.currentTarget.close(); });
  maleListe(); lade(); if (sprung) oeffne(sprung);
})();
