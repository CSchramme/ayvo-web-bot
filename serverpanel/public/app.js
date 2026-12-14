const $ = (s) => document.querySelector(s);
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 3500); };
const mb = (b) => `${(b / 1048576).toFixed(0)} MB`;

async function api(path, post) {
  const r = await fetch(path, post ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' } : {});
  if (r.status === 401) { $('#login').hidden = false; $('#list').replaceChildren(); throw new Error('Nicht angemeldet.'); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
  return j;
}
const el = (tag, attrs = {}, ...kids) => { const e = Object.assign(document.createElement(tag), attrs); e.append(...kids.filter(Boolean)); return e; };

function show(title, text) { $('#out-title').textContent = title; $('#out-text').textContent = text || '(leer)'; $('#out').showModal(); }

async function act(btn, name, what, confirmText) {
  if (confirmText && !confirm(confirmText)) return;
  btn.disabled = true;
  try {
    const r = await api(`/api/services/${name}/${what}`, true);
    if (what === 'update') show(`Update ${name}: ${r.ok ? 'fertig' : 'fehlgeschlagen'}`, r.output);
    else toast(`${name}: ${what} ausgeführt`);
  } catch (e) { toast(e.message); }
  load();
}

async function load() {
  try {
    const { services } = await api('/api/services');
    $('#login').hidden = true;
    $('#list').replaceChildren(...services.map((s) => {
      const b = (label, fn, cls = '') => el('button', { className: `btn ${cls}`, type: 'button', textContent: label, onclick: (e) => fn(e.currentTarget) });
      return el('div', { className: 'card' },
        el('div', { className: 'head' }, el('span', { className: `dot ${s.state}` }), el('h2', { textContent: s.label }), el('span', { className: 'muted', textContent: s.status })),
        s.mem != null && el('div', { className: 'stats', textContent: `Speicher ${mb(s.mem)}${s.cpu != null ? ` · CPU ${s.cpu.toFixed(1)} %` : ''}` }),
        el('div', { className: 'acts' },
          b('Neustart', (x) => act(x, s.container, 'restart', `${s.label} neu starten?`)),
          s.state === 'running' ? b('Stopp', (x) => act(x, s.container, 'stop', `${s.label} stoppen?`), 'danger') : b('Start', (x) => act(x, s.container, 'start')),
          b('Logs', async (x) => { x.disabled = true; try { show(`Logs ${s.label}`, (await api(`/api/services/${s.container}/logs`)).log); } catch (e) { toast(e.message); } x.disabled = false; }),
          s.canUpdate && b('Update', (x) => act(x, s.container, 'update', `${s.label} aktualisieren (git pull und neu bauen)? Das kann einige Minuten dauern.`))));
    }));
  } catch (e) { if (e.message !== 'Nicht angemeldet.') toast(e.message); }
}
$('#refresh').addEventListener('click', load);
load();
setInterval(() => { if (!document.hidden && !$('#out').open) load(); }, 15000);
