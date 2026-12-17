// Ayvo Maschinenraum: Oberfläche der Server-Verwaltung. Spricht nur mit /api/… desselben Servers.
const $ = (s, r = document) => r.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  play: '<path d="M8 5.5v13l10.5-6.5z"/>', stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  restart: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4.5V9h-4.5"/>', overview: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
  term: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7.5 10l3 2.5-3 2.5M13 15h3.5"/>',
  git: '<circle cx="6" cy="6" r="2.25"/><circle cx="6" cy="18" r="2.25"/><circle cx="18" cy="8" r="2.25"/><path d="M6 8.25v7.5M18 10.25c0 3.5-3 4.5-9.5 6"/>',
  down: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>', copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  load: '<path d="M12 3a9 9 0 1 0 9 9"/>',
};
const icon = (n, cls = '') => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `i ${cls}`); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[n]; return s; };
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'role') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
};
let toastTimer;
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 3200); };

// ---------- Sprache: Docker-Status auf Deutsch ----------
const UNITS = { second: 'Sekunde', seconds: 'Sekunden', minute: 'Minute', minutes: 'Minuten', hour: 'Stunde', hours: 'Stunden', day: 'Tag', days: 'Tagen', week: 'Woche', weeks: 'Wochen', month: 'Monat', months: 'Monaten', year: 'Jahr', years: 'Jahren' };
const span = (t) => t.replace(/About an? (\w+)/i, (_, u) => `etwa einer ${UNITS[u.toLowerCase()] ?? u}`).replace(/Less than a second/i, 'gerade eben')
  .replace(/(\d+) (\w+)/, (_, n, u) => `${n} ${UNITS[u.toLowerCase()] ?? u}`).replace(/^an? (\w+)/i, (_, u) => `einer ${UNITS[u.toLowerCase()] ?? u}`);
const STATE = { running: 'Läuft', exited: 'Gestoppt', restarting: 'Startet neu', paused: 'Pausiert', created: 'Angelegt', dead: 'Ausgefallen', fehlt: 'Nicht gefunden' };
function statusText(s) {
  const up = s.status.match(/^Up (.+?)( \(.*\))?$/);
  if (up) return `Läuft seit ${span(up[1])}`;
  const ex = s.status.match(/^Exited \((\d+)\) (.+) ago$/);
  if (ex) return `Gestoppt vor ${span(ex[2])}${ex[1] !== '0' ? `, Code ${ex[1]}` : ''}`;
  return STATE[s.state] ?? s.status;
}
const mb = (b) => (b >= 1024 ** 3 ? [(b / 1024 ** 3).toFixed(2).replace('.', ','), 'GB'] : [Math.round(b / 1024 ** 2).toString(), 'MB']);
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : `vor ${Math.round(m / 1440)} Tagen`; };

// ---------- Server ----------
async function api(path, post) {
  const r = await fetch(path, post ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: post === true ? '{}' : JSON.stringify(post) } : { cache: 'no-store' });
  if (r.status === 401) { $('#gate').hidden = false; throw Object.assign(new Error('Nicht angemeldet.'), { auth: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
  return j;
}

const S = { list: [], sel: null, tab: 'overview', hist: {}, logTimer: null, follow: true, filter: '' };
const current = () => S.list.find((x) => x.container === S.sel);

// ---------- Leiste links ----------
function renderRack() {
  $('#rack').replaceChildren(...S.list.map((s, i) => h('li', {}, h('button', {
    className: 'unit', type: 'button', 'aria-current': String(s.container === S.sel), onclick: () => { S.sel = s.container; history.replaceState(null, '', `#${s.container}`); render(true); },
  }, h('span', { className: `led ${s.state}`, 'aria-hidden': 'true' }),
  h('span', {}, h('span', { className: 'unit-name' }, s.label), h('span', { className: 'unit-meta' }, s.state === 'running' && s.mem != null ? `${mb(s.mem).join(' ')} · ${s.cpu.toFixed(1).replace('.', ',')} %` : STATE[s.state] ?? s.state))))));
  const on = S.list.filter((s) => s.state === 'running').length;
  const mem = S.list.reduce((t, s) => t + (s.mem ?? 0), 0);
  $('#pulse').replaceChildren(h('span', { className: 'pulse-item' }, h('b', { className: 'mono' }, `${on}/${S.list.length}`), 'laufen'),
    h('span', { className: 'pulse-item pulse-mem' }, h('b', { className: 'mono' }, mb(mem).join(' ')), 'belegt'));
}

// ---------- Schalter ----------
async function power(btn, s, what) {
  btn.disabled = true;
  btn.prepend(icon('load', 'spin'));
  try { await api(`/api/services/${s.container}/${what}`, true); toast(`${s.label}: ${{ restart: 'neu gestartet', start: 'gestartet', stop: 'gestoppt' }[what]}`); }
  catch (e) { toast(e.message); }
  await refresh(); render(false);
}
// Neustart: zweimal klicken (der erste Klick fragt im Knopf selbst nach)
function armed(label, ask, run) {
  const b = h('button', { className: 'ctl', type: 'button' }, icon('restart'), h('span', {}, label));
  let t;
  b.addEventListener('click', () => {
    if (b.classList.contains('armed')) { clearTimeout(t); return run(b); }
    b.classList.add('armed'); b.lastChild.textContent = ask;
    t = setTimeout(() => { b.classList.remove('armed'); b.lastChild.textContent = label; }, 3000);
  });
  return b;
}
// Stopp: gedrückt halten, damit nichts aus Versehen ausgeht (Maus, Finger und Tastatur)
function holdStop(s) {
  const b = h('button', { className: 'ctl ctl-stop', type: 'button', 'aria-label': `${s.label} stoppen, Taste gedrückt halten` }, icon('stop'), h('span', {}, 'Stopp'));
  let t;
  const start = (e) => { if (b.disabled || (e.type === 'keydown' && (e.repeat || !['Enter', ' '].includes(e.key)))) return; e.preventDefault(); b.classList.add('holding'); t = setTimeout(() => { b.classList.remove('holding'); power(b, s, 'stop'); }, 900); };
  const stop = () => { clearTimeout(t); b.classList.remove('holding'); };
  b.addEventListener('pointerdown', start); b.addEventListener('keydown', start);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) b.addEventListener(ev, stop);
  b.addEventListener('click', (e) => e.preventDefault());
  return b;
}

// ---------- Kopf eines Systems ----------
function header(s) {
  const run = s.state === 'running';
  return h('section', { className: 'sys' },
    h('div', {}, h('div', { className: 'sys-state' }, h('span', { className: `dot ${s.state}`, 'aria-hidden': 'true' }), statusText(s)),
      h('h1', {}, s.label), h('div', { className: 'sys-id' }, s.container)),
    h('div', { className: 'ctl-wrap' },
      h('div', { className: 'controls', role: 'group', 'aria-label': 'Steuerung' },
        !run && h('button', { className: 'ctl ctl-start', type: 'button', onclick: (e) => power(e.currentTarget, s, 'start') }, icon('play'), h('span', {}, 'Start')),
        armed('Neustart', 'Wirklich?', (b) => power(b, s, 'restart')),
        run && holdStop(s)),
      h('p', { className: 'ctl-note' }, run ? 'Stopp: gedrückt halten · Neustart: zweimal klicken' : 'Neustart: zweimal klicken')));
}
function tabs() {
  const list = [['overview', 'Übersicht', 'overview'], ['console', 'Konsole', 'term'], ['git', 'GitHub', 'git']];
  const el = h('div', { className: 'tabs', role: 'tablist', 'aria-label': 'Ansicht' }, list.map(([k, t, ic]) =>
    h('button', { className: 'tab', type: 'button', role: 'tab', id: `tab-${k}`, 'aria-selected': String(S.tab === k), 'aria-controls': 'view', tabIndex: S.tab === k ? 0 : -1, onclick: () => { S.tab = k; render(true); } }, icon(ic), t)));
  el.addEventListener('keydown', (e) => { // Pfeiltasten zwischen den Reitern
    const i = list.findIndex(([k]) => k === S.tab);
    const n = e.key === 'ArrowRight' ? (i + 1) % list.length : e.key === 'ArrowLeft' ? (i + list.length - 1) % list.length : -1;
    if (n < 0) return;
    S.tab = list[n][0]; render(true); $(`#tab-${S.tab}`).focus();
  });
  return el;
}

// ---------- Übersicht ----------
function trace(values) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'trace'); svg.setAttribute('viewBox', '0 0 100 40'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  const max = Math.max(...values) * 1.15 || 1, min = Math.min(...values) * 0.85;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 38 - ((v - min) / (max - min || 1)) * 30]);
  const line = pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  svg.innerHTML = `<defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#cfd5dd" stop-opacity=".16"/><stop offset="1" stop-color="#cfd5dd" stop-opacity="0"/></linearGradient></defs>
    <polygon class="area" points="0,40 ${line} 100,40"/><polyline class="line" points="${line}"/>`;
  return svg;
}
function gauge(title, val, unit, sub, values) {
  return h('article', { className: `gauge${values ? '' : ' gauge-text'}` }, h('p', { className: 'eyebrow' }, title),
    h('div', { className: 'gauge-val' }, val, unit && h('small', {}, unit)), h('div', { className: 'gauge-sub' }, sub),
    values && (values.length > 2 ? trace(values) : h('div', { className: 'gauge-empty' }, 'Verlauf sammelt sich …')));
}
function overview(s) {
  const hist = S.hist[s.container] ?? { cpu: [], mem: [] };
  const run = s.state === 'running' && s.cpu != null;
  const [mv, mu] = run ? mb(s.mem) : ['–', ''];
  return h('div', {},
    h('div', { className: 'gauges' },
      gauge('Prozessor', run ? s.cpu.toFixed(1).replace('.', ',') : '–', run ? '%' : '', run ? 'Anteil aller Kerne' : 'Container läuft nicht', hist.cpu),
      gauge('Arbeitsspeicher', mv, mu, run ? 'ohne Datei-Cache' : 'Container läuft nicht', hist.mem),
      gauge('Zustand', STATE[s.state] ?? s.state, '', statusText(s), null)),
    h('dl', { className: 'facts' },
      h('div', { className: 'fact' }, h('dt', {}, 'Container'), h('dd', { className: 'mono' }, s.container)),
      h('div', { className: 'fact' }, h('dt', {}, 'Aktualisieren'), h('dd', {}, s.canUpdate ? 'Über GitHub eingerichtet' : 'Nicht eingerichtet')),
      h('div', { className: 'fact' }, h('dt', {}, 'Messung'), h('dd', {}, 'alle 8 Sekunden'))));
}

// ---------- Konsole ----------
function paintLog(pre, log) {
  const q = S.filter.toLowerCase();
  const lines = log.split('\n').filter(Boolean).filter((l) => !q || l.toLowerCase().includes(q));
  if (!lines.length) { pre.replaceChildren(h('div', { className: 'term-empty' }, q ? 'Keine Zeile passt zur Suche.' : 'Noch keine Ausgabe.')); return; }
  pre.replaceChildren(...lines.map((l) => {
    const m = l.match(/^(\d{4}-\d\d-\d\dT(\d\d:\d\d:\d\d))\S*\s(.*)$/s);
    const text = m ? m[3] : l;
    const body = h('span', { className: /error|fehler|exception|failed/i.test(text) ? 'err' : '' });
    if (q) { const i = text.toLowerCase().indexOf(q); body.append(text.slice(0, i), h('mark', {}, text.slice(i, i + q.length)), text.slice(i + q.length)); } else body.textContent = text;
    return h('div', { className: 'ln' }, h('span', { className: 'ts', title: m?.[1] ?? '' }, m ? m[2] : ''), body);
  }));
}
function consoleView(s) {
  const pre = h('div', { className: 'term', id: 'term', role: 'log', 'aria-label': `Ausgabe von ${s.label}`, tabIndex: 0 }, h('div', { className: 'term-empty' }, 'Lade …'));
  const live = h('span', { className: 'live' }, 'Live · alle 3 Sekunden');
  let last = '';
  pre.addEventListener('scroll', () => { S.follow = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40; live.classList.toggle('paused', !S.follow); live.textContent = S.follow ? 'Live · alle 3 Sekunden' : 'Angehalten · nach unten scrollen'; });
  const pull = async () => {
    try { const { log } = await api(`/api/services/${s.container}/logs`); if (log === last) return; last = log; paintLog(pre, log); if (S.follow) pre.scrollTop = pre.scrollHeight; }
    catch (e) { if (!e.auth) pre.replaceChildren(h('div', { className: 'term-empty' }, e.message)); }
  };
  const search = h('label', { className: 'search' }, icon('search'), h('span', { className: 'skip' }, 'Logs durchsuchen'),
    h('input', { type: 'search', placeholder: 'Logs durchsuchen', value: S.filter, oninput: (e) => { S.filter = e.target.value; paintLog(pre, last); } }));
  S.follow = true;
  pull();
  S.logTimer = setInterval(pull, 3000);
  return h('div', {}, h('div', { className: 'term-bar' }, live, search), pre);
}

// ---------- GitHub ----------
function copyField(text) {
  const b = h('button', { className: 'icon-btn', type: 'button', 'aria-label': 'Kopieren' }, icon('copy'));
  b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); b.replaceChildren(icon('check')); setTimeout(() => b.replaceChildren(icon('copy')), 1400); } catch { toast('Kopieren nicht möglich.'); } });
  return h('div', { className: 'copy' }, h('code', {}, text), b);
}
/** Repository und Branch im Browser ändern (nur Leitung): stellt auch den Projektordner auf dem Server um. */
function repoCard(s, g) {
  if (!s.admin) return null;
  const repo = h('input', { type: 'text', value: g.repo ?? '', placeholder: 'Besitzer/Name oder GitHub-Adresse', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Repository' });
  const branch = h('input', { type: 'text', value: g.branch ?? 'main', placeholder: 'main', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Branch' });
  const save = h('button', { className: 'btn btn-primary', type: 'button' }, icon('check'), h('span', {}, 'Speichern'));
  save.addEventListener('click', async () => {
    if (!confirm(`Auf ${repo.value.trim()} (${branch.value.trim() || 'main'}) umstellen? Der Projektordner auf dem Server wird auf diesen Stand gesetzt. Änderungen an versionierten Dateien dort gehen verloren.`)) return;
    save.disabled = true;
    try {
      const r = await api(`/api/services/${s.container}/github`, { repo: repo.value, branch: branch.value });
      $('#out-title').textContent = r.ok ? 'Repository umgestellt' : 'Umstellen fehlgeschlagen'; $('#out-text').textContent = r.output || r.error || '(keine Ausgabe)'; $('#out').showModal();
    } catch (e) { toast(e.message); }
    save.disabled = false; await refresh(); render(true);
  });
  return h('article', { className: 'card' }, h('h3', {}, 'Repository ändern'),
    h('p', {}, 'Welches GitHub-Repository und welcher Branch gelten für dieses System. Die Einstellung bleibt nach einem Neustart erhalten. Private Repositories brauchen GITHUB_TOKEN.'),
    h('label', { className: 'fld' }, h('span', {}, 'Repository'), repo), h('label', { className: 'fld' }, h('span', {}, 'Branch'), branch), save);
}
async function gitView(s, box) {
  box.append(h('p', { className: 'empty' }, 'Frage GitHub …'));
  let g;
  try { g = await api(`/api/services/${s.container}/git`); } catch (e) { if (!e.auth) box.replaceChildren(h('p', { className: 'empty' }, e.message)); return; }
  if (S.sel !== s.container || S.tab !== 'git') return;
  if (!g.connected) {
    box.replaceChildren(h('div', { className: 'cards' }, h('article', { className: 'card' }, h('h3', {}, 'Nicht mit GitHub verbunden'),
      h('p', {}, g.error ?? 'Für dieses System ist kein Repository eingetragen.'),
      h('p', {}, 'In ', h('code', {}, 'serverpanel/services.json'), ' beim Container ergänzen und die Verwaltung neu starten:'),
      s.admin ? h('p', {}, 'Oder gleich hier eintragen:') : copyField('"github": { "repo": "Besitzer/Name", "branch": "main" }')),
      repoCard(s, g)));
    return;
  }
  const b = g.behind;
  const bridge = h('div', { className: `bridge ${b === 0 ? 'ok' : b ? 'behind' : ''}` }, h('div', {}, h('b', {}, b == null ? '?' : b === 0 ? '0' : String(b)), h('span', {}, b === 0 ? 'aktuell' : b == null ? 'Stand unbekannt' : b === 1 ? 'Änderung fehlt' : 'Änderungen fehlen')));
  const upd = s.canUpdate && h('button', { className: 'btn btn-primary', type: 'button' }, icon('down'), h('span', {}, b === 0 ? 'Neu bauen' : 'Jetzt aktualisieren'));
  if (upd) {
    let t;
    upd.addEventListener('click', async () => {
      if (!upd.classList.contains('armed')) { upd.classList.add('armed'); upd.lastChild.textContent = 'Klick zum Bestätigen'; t = setTimeout(() => { upd.classList.remove('armed'); upd.lastChild.textContent = b === 0 ? 'Neu bauen' : 'Jetzt aktualisieren'; }, 3000); return; }
      clearTimeout(t); upd.disabled = true; upd.replaceChildren(icon('load', 'spin'), h('span', {}, 'Wird aktualisiert, das dauert einige Minuten …'));
      try { const r = await api(`/api/services/${s.container}/update`, true); $('#out-title').textContent = r.ok ? 'Aktualisierung fertig' : 'Aktualisierung fehlgeschlagen'; $('#out-text').textContent = r.output || '(keine Ausgabe)'; $('#out').showModal(); }
      catch (e) { toast(e.message); }
      await refresh(); render(true);
    });
  }
  const hook = `${location.origin}/hook/github`;
  box.replaceChildren(h('div', {},
    h('div', { className: 'flow' },
      h('div', { className: 'node' }, h('p', { className: 'eyebrow' }, 'Auf dem Server'), h('div', { className: 'sha' }, g.local ?? '–'), h('div', { className: 'msg' }, g.localSubject ?? 'Projektordner nicht gefunden')),
      bridge,
      h('div', { className: 'node' }, h('p', { className: 'eyebrow' }, `GitHub · ${g.branch}`), h('div', { className: 'sha' }, h('a', { href: g.url, target: '_blank', rel: 'noopener', title: 'Commit auf GitHub ansehen' }, g.remote)),
        h('div', { className: 'msg' }, g.remoteSubject), h('div', { className: 'meta' }, [g.remoteBy, g.remoteAt && ago(g.remoteAt)].filter(Boolean).join(' · ')))),
    h('div', { className: 'cards' },
      h('article', { className: 'card' }, h('h3', {}, 'Aktualisieren'),
        h('p', {}, s.canUpdate ? 'Holt den neuesten Stand und baut das System neu. Während des Baus läuft die alte Version weiter.' : 'Für dieses System ist kein Update-Befehl eingetragen.'),
        upd, h('dl', { className: 'kv', style: 'margin-top:16px' }, h('dt', {}, 'Repository'), h('dd', {}, h('a', { href: `https://github.com/${g.repo}`, target: '_blank', rel: 'noopener' }, g.repo)))),
      repoCard(s, g),
      h('article', { className: 'card' }, h('h3', {}, 'Automatisch bei jedem Push'),
        g.webhook
          ? [h('p', {}, `Bei GitHub unter Settings › Webhooks eintragen. Danach aktualisiert sich das System nach jedem Push auf ${g.branch} selbst.`),
            copyField(hook), h('dl', { className: 'kv' }, h('dt', {}, 'Typ'), h('dd', {}, h('code', {}, 'application/json')), h('dt', {}, 'Geheimnis'), h('dd', {}, h('code', {}, 'GITHUB_WEBHOOK_SECRET')), h('dt', {}, 'Ereignis'), h('dd', {}, 'nur Push'))]
          : [h('p', {}, 'Ist aus. In serverpanel/.env einen langen Zufallswert setzen und die Verwaltung neu starten:'), copyField('GITHUB_WEBHOOK_SECRET=')]))));
}

// ---------- Zeichnen ----------
function render(full) {
  clearInterval(S.logTimer);
  renderRack();
  const s = current();
  if (!s) { $('#main').replaceChildren(h('p', { className: 'empty' }, 'In serverpanel/services.json ist noch kein System eingetragen.')); return; }
  if (!full && S.tab !== 'overview') { $('#main').firstChild?.replaceWith(header(s)); return; } // Konsole und GitHub nicht unterbrechen
  const view = h('div', { className: 'view', id: 'view', role: 'tabpanel', 'aria-labelledby': `tab-${S.tab}` });
  $('#main').replaceChildren(header(s), tabs(), view);
  if (S.tab === 'overview') view.append(overview(s));
  else if (S.tab === 'console') view.append(consoleView(s));
  else gitView(s, view);
  if (!full) view.style.animation = 'none';
}

async function refresh() {
  try {
    const { services } = await api('/api/services');
    $('#gate').hidden = true;
    S.list = services;
    for (const s of services) {
      const hs = (S.hist[s.container] ??= { cpu: [], mem: [] });
      if (s.cpu != null) { hs.cpu = [...hs.cpu, s.cpu].slice(-40); hs.mem = [...hs.mem, s.mem / 1048576].slice(-40); }
    }
    const want = location.hash.slice(1);
    if (!S.list.some((s) => s.container === S.sel)) S.sel = S.list.find((s) => s.container === want)?.container ?? S.list[0]?.container ?? null;
    return true;
  } catch (e) { if (!e.auth) toast(e.message); return false; }
}

if (await refresh()) render(true);
setInterval(async () => { if (document.hidden || $('#out').open || !(await refresh())) return; render(false); }, 8000);
