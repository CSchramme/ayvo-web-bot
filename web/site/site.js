'use strict';
// Öffentliche Seiten auf ayvo-home.eu: Ansicht hell/dunkel, Menü, nachgebaute Oberfläche, Formulare, Discord-Zahlen.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Hell und dunkel ----------
const root = document.documentElement;
$$('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('ayvo.theme', root.dataset.theme); } catch { /* nicht speicherbar: gilt bis zum Neuladen */ }
}));

// ---------- Menü am Handy ----------
const burger = $('.hd-burger'), nav = $('#hd-nav');
function menu(open) {
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
  nav.classList.toggle('open', open);
}
if (burger && nav) {
  burger.addEventListener('click', () => menu(burger.getAttribute('aria-expanded') !== 'true'));
  $$('a', nav).forEach((a) => a.addEventListener('click', () => menu(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); burger.focus(); } });
}

// ---------- Uhr und Begrüßung ----------
function clock() {
  const d = new Date(), h = d.getHours();
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const date = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  $$('[data-clock]').forEach((el) => { el.textContent = time; });
  $$('[data-date]').forEach((el) => { el.textContent = date; });
  $$('[data-greet]').forEach((el) => { el.textContent = h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend'; });
}
if ($('[data-clock]')) { clock(); setInterval(clock, 15_000); }

// ---------- Nachgebaute Oberfläche: Szenen und Räume, beide Ansichten laufen gemeinsam ----------
const SCENES = {
  morgen: { light: [60, 85, 30, 60, 50, 40], text: 'Szene „Morgen“: Küche hell, Flur an, Schlafzimmer sanft.' },
  abend: { light: [55, 35, 20, 15, 0, 0], text: 'Szene „Abend“: warm gedimmt, alles andere leiser.' },
  kino: { light: [8, 0, 0, 0, 0, 0], text: 'Szene „Kino“: fast dunkel, nur ein leichter Schein.' },
  aus: { light: [0, 0, 0, 0, 0, 0], text: 'Alles aus. Bis später.' },
};
function setLight(room, v) {
  room.dataset.light = v;
  room.setAttribute('aria-pressed', String(v > 0));
  $('[data-pct]', room).textContent = v > 0 ? `${v} %` : 'Aus';
  $('[data-bar]', room).style.setProperty('--p', `${v}%`);
}
const dashText = (t) => $$('[data-dash-sub]').forEach((el) => { el.textContent = t; });
$$('.room').forEach((r) => {
  setLight(r, Number(r.dataset.light));
  r.addEventListener('click', () => {
    const now = Number(r.dataset.light), next = now ? 0 : Number(r.dataset.last) || 70;
    $$(`.room[data-room="${r.dataset.room}"]`).forEach((x) => { if (now) x.dataset.last = now; setLight(x, next); });
    $$('[data-scene]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    const on = $$('.room', r.closest('[data-dash]')).filter((x) => Number(x.dataset.light)).length;
    dashText(on ? `${on} ${on === 1 ? 'Licht' : 'Lichter'} an` : 'Alle Lichter aus.');
  });
});
$$('[data-scene]').forEach((b) => b.addEventListener('click', () => {
  const s = SCENES[b.dataset.scene];
  $$('.room').forEach((r) => setLight(r, s.light[r.dataset.room]));
  dashText(s.text);
  $$('[data-scene]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.scene === b.dataset.scene)));
}));

// ---------- Einblenden beim Scrollen ----------
const reveal = $$('.reveal');
if (calm || !('IntersectionObserver' in window)) reveal.forEach((el) => el.classList.add('in'));
else {
  const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  reveal.forEach((el) => seen.observe(el));
}

// ---------- Formulare: Warteliste (src/warteliste.js) und Support (src/websupport.js) ----------
const DONE = {
  warteliste: (r) => ({ pending: 'Fast geschafft: Wir haben dir eine Mail geschickt. Mit dem Link darin bestätigst du deinen Eintrag.', already: 'Du stehst schon auf der Warteliste.', ok: 'Danke, du stehst auf der Warteliste.' })[r.status] ?? 'Danke!',
  support: (r) => `Danke, wir haben deine Nachricht.${r.number ? ` Dein Ticket hat die Nummer #${r.number}.` : ''} Wir melden uns per E-Mail. Schau auch im Spam-Ordner nach.`,
};
const FAILED = 'Das hat leider nicht geklappt. Bitte versuch es noch mal.';
const say = (form, text, ok) => { const m = $('[data-msg]', form); m.textContent = text; m.className = `form-msg${ok === true ? ' ok' : ok === false ? ' err' : ''}`; };
$$('form[data-form]').forEach((form) => form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('button[type=submit]', form), fields = $$('input,select,textarea', form);
  fields.forEach((f) => f.removeAttribute('aria-invalid'));
  const bad = fields.filter((f) => f.required && (f.type === 'checkbox' ? !f.checked : !f.value.trim() || (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(f.value.trim()))));
  if (bad.length) {
    bad.forEach((f) => f.setAttribute('aria-invalid', 'true'));
    say(form, bad[0].type === 'checkbox' ? 'Bitte bestätige die Einwilligung.' : bad[0].type === 'email' ? 'Bitte gib eine gültige E-Mail-Adresse ein.' : 'Bitte füll alle Felder aus.', false);
    return bad[0].focus();
  }
  btn.disabled = true;
  say(form, 'Wird gesendet …');
  try {
    const body = Object.fromEntries(fields.map((f) => [f.name, f.type === 'checkbox' ? f.checked : f.value]));
    const r = await fetch(form.getAttribute('action'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await r.json().catch(() => ({}));
    if (r.ok) form.reset();
    say(form, r.ok ? DONE[form.dataset.form](out) : out.error || FAILED, r.ok);
  } catch { say(form, 'Keine Verbindung. Bitte prüf dein Internet und versuch es noch mal.', false); } finally { btn.disabled = false; }
}));
// Rückkehr vom Link in der Mail: /warteliste?warteliste=ok|weg|fehler
const back = { ok: 'Danke, du bist bestätigt und stehst auf der Warteliste.', weg: 'Du wurdest von der Warteliste abgemeldet.', fehler: 'Dieser Link ist nicht mehr gültig.' }[new URLSearchParams(location.search).get('warteliste')];
const wait = $('form[data-form=warteliste]');
if (back && wait) {
  const n = document.createElement('p');
  n.className = 'notice'; n.setAttribute('role', 'status'); n.textContent = back;
  wait.before(n);
}

// ---------- Zahlen vom Discord ----------
const stats = $('[data-stats]');
if (stats) fetch('/api/community/stats').then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!d) return;
  for (const el of $$('[data-stat]', stats)) {
    const v = d[el.dataset.stat];
    if (v == null) el.parentNode.hidden = true; else el.textContent = Number(v).toLocaleString('de-DE');
  }
  stats.hidden = !$$('[data-stat]', stats).some((el) => !el.parentNode.hidden);
}).catch(() => { /* ohne Zahlen bleibt der Block ausgeblendet */ });
