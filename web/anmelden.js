'use strict';
// /auth/email: E-Mail und Passwort, dann Code aus der Mail. /konto: diese Anmeldung einrichten, ändern, entfernen.
(() => {
  const step = document.getElementById('step'), q = new URLSearchParams(location.search);
  const konto = location.pathname === '/konto', ziel = q.get('ziel') ?? '';
  // Nur Ziele auf dieser Adresse, nie fremde Seiten
  const after = (() => { try { const u = new URL(q.get('weiter') ?? '/', location.origin); return u.origin === location.origin ? u.pathname + u.search : '/'; } catch { return '/'; } })();
  if (konto) document.querySelector('.eyebrow').textContent = 'E-Mail-Anmeldung'; // leiste.js macht daraus die Überschrift
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const EYE = svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), MAIL = svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>');
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const out = await r?.json().catch(() => null);
    if (!r?.ok) throw Object.assign(new Error(out?.error ?? 'Ayvo ist gerade nicht erreichbar. Versuch es gleich noch einmal.'), { status: r?.status });
    return out;
  };
  const mail = (v = '') => `<label class="an-f">E-Mail<span class="an-in"><input name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="254" required value="${esc(v)}"></span></label>`;
  const pass = (name, label, auto, hint = '') => `<div class="an-f"><label for="f-${name}">${label}</label><span class="an-in has-eye"><input id="f-${name}" name="${name}" type="password" autocomplete="${auto}" maxlength="200" required ${hint ? `minlength="12" aria-describedby="h-${name}"` : ''}><button class="an-eye" type="button" aria-label="Passwort anzeigen" aria-pressed="false">${EYE}</button></span>${hint ? `<small id="h-${name}">${hint}</small>` : ''}</div>`;
  const CODE = '<label class="an-f">Code aus der Mail<span class="an-in an-code"><input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="\\s*(\\d\\s*){6}" maxlength="12" title="6 Ziffern" required></span></label>';
  const RULE = 'Mindestens 12 Zeichen, zum Beispiel vier zufällige Wörter.';

  /** Ein Schritt: Text, Formular, Links darunter. send bekommt die Felder, Fehler stehen über dem Knopf. */
  function show({ intro, fields, button, danger, send, links = [] }) {
    step.innerHTML = `${intro ? `<p>${intro}</p>` : ''}${button ? `<form class="an-form">${fields}<p class="an-err" role="alert"></p><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="submit">${button}</button></form>` : fields ?? ''}<div class="an-links"></div>`;
    step.classList.remove('in'); void step.offsetWidth; step.classList.add('in');
    for (const [label, to] of links) {
      const e = document.createElement(typeof to === 'string' ? 'a' : 'button');
      e.textContent = label;
      if (typeof to === 'string') e.href = to; else { e.type = 'button'; e.addEventListener('click', to); }
      step.querySelector('.an-links').append(e);
    }
    for (const b of step.querySelectorAll('.an-eye')) b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true', input = b.previousElementSibling;
      b.setAttribute('aria-pressed', String(on)); input.type = on ? 'text' : 'password'; input.focus();
    });
    const form = step.querySelector('form');
    if (!form) return;
    const err = form.querySelector('.an-err'), go = form.querySelector('[type=submit]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = ''; go.disabled = true; go.textContent = 'Einen Moment …';
      try { await send(Object.fromEntries(new FormData(form))); } catch (x) {
        err.textContent = x.message;
        if (x.status === 400 && form.elements.code) form.elements.code.select();
      } finally { go.disabled = false; go.textContent = button; }
    });
    form.querySelector('input:not([value]), input[value=""]')?.focus();
  }

  // ---------- Anmelden ----------
  const discord = ['Mit Discord anmelden', `/auth/login${ziel ? `?ziel=${encodeURIComponent(ziel)}` : ''}`];
  const enter = (out) => location.replace(out.to);
  function login(email = '') {
    show({ intro: 'Für das Ayvo-Team. Danach schicken wir dir einen Code per Mail.', fields: mail(email) + pass('password', 'Passwort', 'current-password'), button: 'Weiter',
      send: async (f) => { await post('/auth/email/login', f); code(f); }, links: [['Passwort vergessen?', () => forgot()], discord] });
  }
  function code(f) {
    show({ intro: `Wir haben einen Code an <strong>${esc(f.email)}</strong> geschickt. Er gilt 10 Minuten.`, fields: CODE, button: 'Anmelden',
      send: async ({ code: c }) => enter(await post('/auth/email/code', { code: c, ziel })), links: [['Neuen Code schicken', () => login(f.email)], discord] });
  }
  function forgot() {
    show({ intro: 'Gib die Adresse ein, die du hinterlegt hast.', fields: mail(), button: 'Code schicken',
      send: async (f) => { await post('/auth/email/vergessen', f); renew(f.email); }, links: [['Zurück', () => login()], discord] });
  }
  function renew(email) {
    show({ intro: `Gibt es zu <strong>${esc(email)}</strong> ein Konto, kommt gleich ein Code an. Er gilt 10 Minuten.`, fields: CODE + pass('password', 'Neues Passwort', 'new-password', RULE), button: 'Speichern und anmelden',
      send: async (f) => enter(await post('/auth/email/neu', { ...f, ziel })), links: [['Neuen Code schicken', () => forgot()], discord] });
  }

  // ---------- Einrichten ----------
  const day = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  const asked = q.has('weiter');
  function setup(d) {
    show({ intro: d.email ? 'Neue Adresse oder neues Passwort. Andere Geräte, die mit E-Mail angemeldet sind, werden abgemeldet.' : `Hallo ${esc(d.name)}, hinterlege E-Mail und Passwort. Dann kommst du auch ohne Discord ins Panel, mit einem Code per Mail.`,
      fields: mail(d.email ?? '') + (d.email ? pass('current', 'Bisheriges Passwort', 'current-password') : '') + pass('password', d.email ? 'Neues Passwort' : 'Passwort', 'new-password', `${RULE} Nimm nicht dein Discord-Passwort.`), button: 'Code schicken',
      send: async (f) => { await post('/api/konto/start', f); confirm(f.email, d); }, links: [d.email ? ['Zurück', () => done(d)] : [asked ? 'Später' : 'Zum Panel', after]] });
  }
  function confirm(email, d) {
    show({ intro: `Wir haben einen Code an <strong>${esc(email)}</strong> geschickt. Damit bestätigst du deine Adresse.`, fields: CODE, button: 'Bestätigen',
      send: async (f) => done(await post('/api/konto/code', f), true), links: [['Andere Adresse', () => setup(d)]] });
  }
  function done(d, fresh) {
    show({ intro: fresh ? 'Fertig. Ab jetzt kannst du dich mit E-Mail oder mit Discord anmelden.' : 'Du kannst dich mit E-Mail oder mit Discord anmelden.',
      fields: `<div class="an-row">${MAIL}<span>${esc(d.email)}<small>Eingerichtet am ${day(d.at)}${d.last ? `, zuletzt benutzt am ${day(d.last)}` : ''}</small></span></div><a class="btn btn-primary btn-lg" href="${esc(after)}">${asked ? 'Weiter' : 'Zum Panel'}</a>`,
      links: [['Ändern', () => setup(d)], ['Entfernen', () => remove(d)]] });
  }
  function remove(d) {
    show({ intro: 'Danach meldest du dich nur noch mit Discord an. Geräte, die mit E-Mail angemeldet sind, werden abgemeldet.', fields: pass('current', 'Passwort', 'current-password'), button: 'Entfernen', danger: true,
      send: async (f) => { setup(await post('/api/konto/entfernen', f)); }, links: [['Zurück', () => done(d)]] });
  }
  async function start() {
    if (!konto) return login();
    const r = await fetch('/api/konto').catch(() => null), d = await r?.json().catch(() => null);
    if (r?.status === 401) return show({ intro: 'Melde dich zuerst an, dann kannst du E-Mail und Passwort hinterlegen. Das geht nur fürs Ayvo-Team.', fields: '<a class="btn btn-primary btn-lg" href="/auth/login?ziel=konto">Mit Discord anmelden</a>', links: [['Mit E-Mail anmelden', '/auth/email?ziel=konto']] });
    if (!r?.ok) return show({ intro: 'Ayvo ist gerade nicht erreichbar.', links: [['Noch einmal versuchen', start]] });
    if (d.email) return done(d);
    if (!d.ready) return show({ intro: 'Der Mail-Versand ist gerade nicht eingerichtet. Deshalb kannst du noch keine E-Mail hinterlegen.', links: [['Zum Panel', after]] });
    setup(d);
  }
  start();
})();
