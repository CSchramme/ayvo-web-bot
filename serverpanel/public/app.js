const $ = (s) => document.querySelector(s);
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 3500); };
const ICONS = {
  play: '<path d="M7 5l12 7-12 7z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>', restart: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  term: '<path d="M4 5h16v14H4z"/><path d="M8 10l3 2-3 2M13 14h3"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  git: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="9" r="2.2"/><path d="M6 8v8M18 11c0 4-6 3-12 5"/>', down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
};
const icon = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.innerHTML = ICONS[n]; return s; };
const el = (tag, attrs = {}, ...kids) => { const e = Object.assign(document.createElement(tag), attrs); e.append(...kids.filter(Boolean)); return e; };
const mb = (b) => `${(b / 1048576).toFixed(0)} MB`;

async function api(path, post) {
  const r = await fetch(path, post ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' } : {});
  if (r.status === 401) { $('#login').hidden = false; throw new Error('Nicht angemeldet.'); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
  return j;
}

const S = { list: [], sel: null, tab: 'info', hist: {} };
let consoleTimer = null;

function spark(values) {
  const max = Math.max(...values, 1), w = 200, h = 46;
  const pts = values.map((v, i) => `${(i / Math.max(values.length - 1, 1)) * w},${h - 2 - (v / max) * (h - 6)}`).join(' ');
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('class', 'spark'); s.setAttribute('preserveAspectRatio', 'none');
  s.innerHTML = `<polyline points="${pts}"/>`;
  return s;
}

async function power(btn, s, what, ask) {
  if (ask && !confirm(ask)) return;
  btn.disabled = true;
  try { await api(`/api/services/${s.container}/${what}`, true); toast(`${s.label}: ${{ restart: 'Neustart', start: 'Start', stop: 'Stopp' }[what]} ausgeführt`); } catch (e) { toast(e.message); }
  await refresh();
  render();
}

function sidebar() {
  $('#side').replaceChildren(...S.list.map((s) => el('button', { className: 'srv', type: 'button', onclick: () => select(s.container) },
    Object.assign(el('span', { className: `dot ${s.state}` }), {}), el('span', { textContent: s.label })))
    .map((b, i) => { b.setAttribute('aria-current', S.list[i].container === S.sel); return b; }));
}

function header(s) {
  const run = s.state === 'running';
  return [
    el('div', { className: 'head' }, el('span', { className: `dot ${s.state}` }), el('h1', { textContent: s.label }), el('span', { className: 'state', textContent: s.state }),
      el('div', { className: 'power' },
        run ? null : el('button', { className: 'btn ok', type: 'button', onclick: (e) => power(e.currentTarget, s, 'start') }, icon('play'), 'Start'),
        el('button', { className: 'btn', type: 'button', onclick: (e) => power(e.currentTarget, s, 'restart', `${s.label} neu starten?`) }, icon('restart'), 'Neustart'),
        run ? el('button', { className: 'btn bad', type: 'button', onclick: (e) => power(e.currentTarget, s, 'stop', `${s.label} stoppen?`) }, icon('stop'), 'Stopp') : null)),
    el('div', { className: 'muted', textContent: s.status }),
    el('div', { className: 'tabs', role: 'tablist' }, ...[['info', 'Übersicht', 'info'], ['console', 'Konsole', 'term'], ['git', 'GitHub', 'git']].map(([k, t, ic]) =>
      el('button', { className: 'tab', type: 'button', role: 'tab', onclick: () => { S.tab = k; render(); } }, icon(ic), t))
      .map((b, i) => { b.setAttribute('aria-selected', ['info', 'console', 'git'][i] === S.tab); return b; })),
  ];
}

function infoTab(s) {
  const h = S.hist[s.container] ?? { cpu: [], mem: [] };
  return el('div', { className: 'grid' },
    el('div', { className: 'card' }, el('h3', { textContent: 'CPU' }), el('div', { className: 'big', textContent: s.cpu != null ? `${s.cpu.toFixed(1)} %` : '–' }), spark(h.cpu)),
    el('div', { className: 'card' }, el('h3', { textContent: 'Arbeitsspeicher' }), el('div', { className: 'big', textContent: s.mem != null ? mb(s.mem) : '–' }), spark(h.mem)),
    el('div', { className: 'card' }, el('h3', { textContent: 'Container' }),
      el('div', { className: 'row' }, el('span', { className: 'muted', textContent: 'Name' }), el('code', { textContent: s.container })),
      el('div', { className: 'row' }, el('span', { className: 'muted', textContent: 'Zustand' }), el('span', { textContent: s.status }))));
}

async function consoleTab(s, box) {
  const pre = el('div', { className: 'console', textContent: 'Lade …' });
  box.append(el('div', { className: 'bar' }, el('span', { className: 'muted', textContent: 'Letzte 300 Zeilen, aktualisiert sich alle 3 Sekunden' })), pre);
  const pull = async () => {
    try {
      const { log } = await api(`/api/services/${s.container}/logs`);
      const bottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
      pre.textContent = log || '(noch keine Ausgabe)';
      if (bottom) pre.scrollTop = pre.scrollHeight;
    } catch (e) { pre.textContent = e.message; }
  };
  await pull(); pre.scrollTop = pre.scrollHeight;
  consoleTimer = setInterval(pull, 3000);
}

async function gitTab(s, box) {
  box.append(el('p', { className: 'muted', textContent: 'Lade …' }));
  let g;
  try { g = await api(`/api/services/${s.container}/git`); } catch (e) { box.replaceChildren(el('p', { textContent: e.message })); return; }
  const rows = [];
  if (!g.connected) {
    box.replaceChildren(el('div', { className: 'card' }, el('h3', { textContent: 'GitHub nicht verbunden' }),
      el('p', { textContent: g.error ?? 'Für diesen Container ist kein Repository eingetragen.' }),
      el('p', { className: 'muted' }, 'In ', el('code', { textContent: 'serverpanel/services.json' }), ' beim Container ', el('code', { textContent: '"github": { "repo": "Besitzer/Name", "branch": "main" }' }), ' ergänzen und den Dienst neu starten.')));
    return;
  }
  const behind = g.behind;
  const stateText = behind === 0 ? 'Aktuell' : behind == null ? 'Stand unbekannt' : `${behind} Änderung${behind === 1 ? '' : 'en'} neuer auf GitHub`;
  rows.push(el('div', { className: 'card' }, el('h3', { textContent: 'Repository' }),
    el('div', { className: 'row' }, el('span', { className: 'muted', textContent: 'Repository' }), el('a', { href: `https://github.com/${g.repo}`, target: '_blank', rel: 'noopener', textContent: `${g.repo} (${g.branch})`, style: 'color:inherit' })),
    el('div', { className: 'row' }, el('span', { className: 'muted', textContent: 'Auf dem Server' }), el('span', {}, el('code', { textContent: g.local ?? '?' }), ` ${g.localSubject ?? ''}`)),
    el('div', { className: 'row' }, el('span', { className: 'muted', textContent: 'Neuester auf GitHub' }), el('span', {}, el('code', { textContent: g.remote }), ` ${g.remoteSubject}`)),
    el('div', { className: 'row' }, el('span', { className: 'muted', textContent: 'Stand' }), el('strong', { textContent: stateText, style: `color:${behind === 0 ? 'var(--ok)' : 'var(--warn)'}` }))));
  if (s.canUpdate) {
    rows.push(el('div', { className: 'card' }, el('h3', { textContent: 'Aktualisieren' }),
      el('p', { className: 'muted', textContent: 'Holt den neuesten Stand von GitHub und baut den Container neu. Das kann einige Minuten dauern.' }),
      el('button', { className: 'btn primary', type: 'button', onclick: async (e) => {
        if (!confirm(`${s.label} jetzt aktualisieren?`)) return;
        const b = e.currentTarget; b.disabled = true;
        try { const r = await api(`/api/services/${s.container}/update`, true); $('#out-title').textContent = `Update: ${r.ok ? 'fertig' : 'fehlgeschlagen'}`; $('#out-text').textContent = r.output || '(leer)'; $('#out').showModal(); } catch (err) { toast(err.message); }
        await refresh();
      } }, icon('down'), 'Jetzt aktualisieren')));
  }
  rows.push(el('div', { className: 'card' }, el('h3', { textContent: 'Automatisch bei jedem Push' }),
    g.webhook
      ? el('p', {}, 'Auf GitHub unter Settings > Webhooks einen Webhook anlegen: Adresse ', el('code', { textContent: `${location.origin}/hook/github` }), ', Typ ', el('code', { textContent: 'application/json' }), ', Ereignis „Just the push event“, Geheimnis wie ', el('code', { textContent: 'GITHUB_WEBHOOK_SECRET' }), '. Danach aktualisiert sich der Server bei jedem Push auf ', el('code', { textContent: g.branch }), ' selbst.')
      : el('p', { className: 'muted' }, 'Ist aus. In serverpanel/.env ', el('code', { textContent: 'GITHUB_WEBHOOK_SECRET' }), ' setzen, um Updates bei jedem Push zu aktivieren.')));
  box.replaceChildren(el('div', { className: 'grid' }, ...rows));
}

function render() {
  clearInterval(consoleTimer);
  const s = S.list.find((x) => x.container === S.sel);
  sidebar();
  if (!s) { $('#main').replaceChildren(el('p', { className: 'muted', textContent: 'Keine Container in services.json.' })); return; }
  const body = el('div');
  $('#main').replaceChildren(...header(s), body);
  if (S.tab === 'info') body.append(infoTab(s));
  else if (S.tab === 'console') consoleTab(s, body);
  else gitTab(s, body);
}

function select(c) { S.sel = c; render(); }

async function refresh() {
  try {
    const { services } = await api('/api/services');
    $('#login').hidden = true;
    S.list = services;
    for (const s of services) { const h = (S.hist[s.container] ??= { cpu: [], mem: [] }); if (s.cpu != null) { h.cpu.push(s.cpu); h.mem.push(s.mem / 1048576); h.cpu = h.cpu.slice(-30); h.mem = h.mem.slice(-30); } }
    if (!S.sel || !S.list.some((s) => s.container === S.sel)) S.sel = S.list[0]?.container ?? null;
    // Konsole und GitHub laden sich selbst; nur Übersicht und Kopf neu zeichnen
    if (S.tab === 'info') render(); else { sidebar(); }
  } catch (e) { if (e.message !== 'Nicht angemeldet.') toast(e.message); }
}
refresh();
setInterval(() => { if (!document.hidden && !$('#out').open) refresh(); }, 8000);
