'use strict';
// Ayvo Gesetz: Übersicht, Gesetzbuch, Strafen, Formulare, Anträge und Archiv. Wahlen stehen in wahlen.js, Fälle und Strafen aussprechen in faelle.js. Inhalte von Nutzern werden nur als Text gesetzt, nie als HTML.

// Linien-Icons (basieren auf Lucide, ISC-Lizenz). Feste Werte, keine Nutzerdaten.
const ICONS = {
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  heim: '<path d="m3 10.5 9-7.5 9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  waage: '<path d="M12 3v18M7 21h10M4 7h2c2 0 4-1 6-2 2 1 4 2 6 2h2"/><path d="m5 7-3 8a4 4 0 0 0 6 0zM19 7l-3 8a4 4 0 0 0 6 0z"/>',
  formular: '<path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M8 12h8M8 16h5"/>',
  buch: '<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  stift: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h6M12 12v6M9 15h6"/>',
  archiv: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  sonne: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  lupe: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  pfeil: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  weiter: '<path d="m9 18 6-6-6-6"/>',
  zu: '<path d="M18 6 6 18M6 6l12 12"/>',
  pdf: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  hoch: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  urne: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M2.5 12h19M8.5 12V4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v8M10.7 7.3l1 1 1.8-2"/>',
  schild: '<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6z"/>',
  schloss: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  haken: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  kreuz: '<path d="M18 6 6 18M6 6l12 12"/>',
  zurueck: '<path d="m15 18-6-6 6-6"/>',
  funke: '<path d="M12 3l1.9 5.6a2.5 2.5 0 0 0 1.5 1.5L21 12l-5.6 1.9a2.5 2.5 0 0 0-1.5 1.5L12 21l-1.9-5.6a2.5 2.5 0 0 0-1.5-1.5L3 12l5.6-1.9a2.5 2.5 0 0 0 1.5-1.5z"/>',
  auge: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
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
const ROEM = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
const ordne = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tag = (t) => new Date(t).toLocaleDateString('de-DE', { dateStyle: 'medium' });
const langerTag = (t) => new Date(t).toLocaleDateString('de-DE', { dateStyle: 'long' });
const bild = (x) => (x.avatar ? h('img', { class: 'avatar', src: x.avatar, alt: '', loading: 'lazy' }) : h('span', { class: 'avatar gb-ohne', 'aria-hidden': 'true' }));
let me = null, daten = null, akte = null, regeln = [], person = null, zeigeAb = 0;

async function api(path, body) {
  const r = await fetch(`/api/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined).catch(() => { throw new Error('Keine Verbindung zum Server. Bitte versuch es noch einmal.'); });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Das hat nicht geklappt. Bitte versuch es noch einmal.'), { status: r.status });
  return out;
}
let uhr = 0;
function melde(t) { const m = $('#meldung'); ($('#blatt').open ? $('#blatt') : document.body).append(m); m.textContent = t; m.hidden = false; clearTimeout(uhr); uhr = setTimeout(() => { m.hidden = true; }, 3500); }
const fehler = (t = '') => { $('#fehler').textContent = t; $('#fehler').hidden = !t; };

// ---------- Gesetz ----------
const adresse = (g, nr) => `/${g}#p-${nr}`;
/** „§ 3 AyGB Kanäle“ -> Link zum Paragraphen. Das AyTGB verlinken wir nur fürs Team, andere können es nicht öffnen. */
const zumPara = (text) => { const [, nr, kurz] = text.match(/^§ (\d+) (AyT?GB)\b/) ?? [], g = kurz?.toLowerCase(); return me.gesetze.some((x) => x.id === g) ? h('a', { href: adresse(g, nr) }, text) : text; };
/** Text mit Verweisen („§ 12“ im selben Gesetzbuch, „§ 12 AyGB“ im anderen), Befehlen (`/abwesend`) und markierten Treffern. */
function satz(text, wort) {
  const teile = [];
  for (const [i, stueck] of text.split('`').entries()) {
    if (i % 2) { teile.push(h('code', {}, stueck)); continue; }
    for (const t of stueck.split(/(§ \d+(?: AyT?GB)?)/)) {
      const [, nr, kurz] = t.match(/^§ (\d+)(?: (AyT?GB))?$/) ?? [], g = me.gesetze.find((x) => (kurz ? x.kurz === kurz : x === me.gesetz));
      teile.push(...(nr && Number(nr) <= (g?.anzahl ?? 0) ? [h('a', { href: adresse(g.id, nr) }, t)] : treffer(t, wort)));
    }
  }
  return teile;
}
function treffer(text, wort) {
  if (!wort) return [text];
  const out = [], klein = text.toLowerCase(), w = wort.toLowerCase();
  if (klein.length !== text.length) return [text];
  let i = 0;
  for (let j; (j = klein.indexOf(w, i)) >= 0; i = j + w.length) out.push(text.slice(i, j), h('mark', {}, text.slice(j, j + w.length)));
  return [...out, text.slice(i)];
}
const skala = ([von, bis]) => h('span', { class: 'gb-skala', 'aria-hidden': 'true' }, me.stufen.map((_, i) => h('i', { class: i + 1 >= von && i + 1 <= bis ? 'an' : null, style: { '--s': `var(--skala-${i + 1})`, '--n': i } })));
function strafe([von, bis]) {
  const namen = me.stufen.map(([n]) => n);
  return h('p', { class: 'gb-strafe' }, skala([von, bis]),
    h('span', {}, 'Strafrahmen: ', h('b', {}, von === bis ? namen[von - 1] : `${namen[von - 1]} bis ${namen[bis - 1]}`), ` (Stufe ${ROEM[von]}${bis > von ? ` bis ${ROEM[bis]}` : ''})`));
}
const absatz = (a, i, allein, wort) => h('div', { class: `gb-absatz${allein ? ' allein' : ''}` }, allein ? null : h('span', {}, `(${i + 1})`),
  h('div', {}, h('p', {}, satz(a.text, wort)), a.nummern.length ? h('ol', {}, a.nummern.map((n) => h('li', {}, satz(n, wort)))) : null));
function kopiere(nr) {
  history.replaceState(null, '', adresse(me.gesetz.id, nr)); ziel();
  navigator.clipboard?.writeText(location.href).then(() => melde(`Link zu § ${nr} ${me.gesetz.kurz} kopiert`), () => {});
}
function maleGesetz(wort = '') {
  const w = ordne(wort.trim()), nr = w.match(/^(?:§\s*)?(\d{1,3})$/)?.[1];
  let n = 0;
  const passt = (p) => !w || (nr ? p.nr === Number(nr) : ordne([p.titel, ...p.absaetze.flatMap((a) => [a.text, ...a.nummern])].join(' ')).includes(w));
  const mark = nr ? '' : wort.trim();
  const buecher = me.gesetz.buecher.map((b) => {
    const teile = b.abschnitte.map((s) => {
      const list = s.paragrafen.filter(passt); n += list.length;
      return list.length ? h('section', { class: 'gb-abschnitt' }, h('h3', {}, `${s.ord}: `, h('b', {}, s.titel)), list.map((p) => h('article', { class: 'gb-p', id: `p-${p.nr}` },
        h('button', { class: 'gb-nr', type: 'button', title: 'Link kopieren', 'aria-label': `Link zu Paragraph ${p.nr} kopieren`, onclick: () => kopiere(p.nr) }, `§ ${p.nr}`),
        h('div', {}, h('h4', {}, treffer(p.titel, mark)), p.absaetze.map((a, i) => absatz(a, i, p.absaetze.length === 1, mark)), p.strafe ? strafe(p.strafe) : null)))) : null;
    }).filter(Boolean);
    return teile.length ? h('section', { class: 'gb-buch' }, h('header', {}, h('p', {}, b.ord), h('h2', {}, b.titel)), teile) : null;
  });
  const anlage = w ? [] : me.gesetz.id !== 'aytgb' ? [h('p', { class: 'gb-hinweis' }, `Das ${me.gesetz.name} ist eine interne Ordnung von Ayvo und kein staatliches Gesetz.`)] : [h('section', { class: 'gb-buch gb-anlage' }, h('header', {}, h('p', {}, 'Anlage'), h('h2', {}, 'Maßnahmenkatalog')),
    h('div', {}, h('dl', {}, me.stufen.map(([name, text], i) => h('div', {}, h('dt', { class: 'gb-stufe', style: { '--s': `var(--skala-${i + 1})` }, 'aria-label': `Stufe ${ROEM[i + 1]}` }, ROEM[i + 1]), h('dd', {}, h('b', {}, name), text)))))),
  h('p', { class: 'gb-hinweis' }, `Das ${me.gesetz.name} ist eine interne Ordnung von Ayvo und kein staatliches Gesetz.`)];
  $('#gesetz').replaceChildren(...buecher.filter(Boolean), ...anlage);
  $('#g-treffer').textContent = !w ? '' : n ? `${n} ${n === 1 ? 'Paragraph' : 'Paragraphen'} gefunden` : 'Nichts gefunden. Versuch ein kürzeres Wort.';
}
function maleInhalt() {
  for (const nav of document.querySelectorAll('.gb-inhalt nav, .gb-inhalt-klein nav')) {
    nav.className = 'gb-verz';
    nav.replaceChildren(...me.gesetz.buecher.flatMap((b) => [h('p', {}, b.titel), ...b.abschnitte.flatMap((s) => s.paragrafen.map((p) => h('a', { href: adresse(me.gesetz.id, p.nr), 'data-nr': p.nr }, h('span', {}, `§ ${p.nr}`), h('span', {}, p.titel))))]));
  }
}
/** Zum Paragraphen aus der Adresse springen */
function ziel() {
  const id = location.hash.slice(1);
  for (const p of document.querySelectorAll('.gb-p.ziel')) p.classList.remove('ziel');
  if (!/^p-\d+$/.test(id)) return;
  if (!document.getElementById(id)) { $('#g-suche').value = ''; maleGesetz(); }
  const p = document.getElementById(id);
  if (!p) return;
  p.classList.add('ziel'); $('#inhalt-klein').open = false; p.scrollIntoView();
}
function folge() { // Eintrag in der Übersicht mitführen
  if ($('#v-gesetz').hidden) return;
  const list = [...document.querySelectorAll('.gb-p')], jetzt = list.findLast((p) => p.getBoundingClientRect().top < 160) ?? list[0];
  const alt = $('.gb-inhalt a[aria-current]'), neu = jetzt && $(`.gb-inhalt a[data-nr="${jetzt.id.slice(2)}"]`);
  if (alt === neu) return;
  alt?.removeAttribute('aria-current'); if (!neu) return;
  neu.setAttribute('aria-current', 'true');
  const box = $('.gb-inhalt'); box.scrollTop = neu.offsetTop - box.clientHeight / 3;
}

// ---------- Anträge ----------
const chip = (a) => h('span', { class: 'gb-chip', 'data-s': a.status }, me.status[a.status]);
const zeile = (a) => h('li', {}, h('button', { class: 'gb-zeile', type: 'button', onclick: () => oeffne(a.nr) }, bild(a),
  h('span', {}, h('strong', {}, a.titel), h('small', {}, `${a.name}, Az. ${a.az}, ${tag(a.at)}${a.vertraulich ? ', vertraulich' : ''}`)), chip(a)));
function maleAntraege() {
  for (const [id, list] of [['zustaendig', daten.antraege.filter((a) => a.entscheiden)], ['meine', daten.antraege.filter((a) => a.user === me.id)]]) {
    $(`#${id}`).hidden = !list.length; $(`#${id} ul`).replaceChildren(...list.map(zeile));
  }
  $('#keine').hidden = daten.antraege.some((a) => a.user === me.id || a.entscheiden);
}

// ---------- Formulare ----------
const druck = (nr, titel) => h('a', { class: 'gb-pdf', href: `/api/formulare/${nr}/pdf`, download: true, 'aria-label': `${titel}, leeres Formular als PDF`, title: 'Leeres Formular als PDF' }, icon('pdf'), h('span', {}, 'PDF'));
const vordruck = (v) => h('li', { class: 'gb-form' }, h('a', { class: 'gb-art', href: `/api/formulare/${v.nr}/pdf`, download: true }, h('span', {}, String(v.nr)), h('span', {}, h('strong', {}, v.titel), h('small', {}, v.hilfe)), h('span', { class: 'gb-pdf' }, icon('pdf'), h('span', {}, 'PDF'))));
const antragsart = (a, g) => h('li', { class: 'gb-form zwei' }, h('button', { class: 'gb-art', type: 'button', onclick: () => ausfuellen(a, g) }, h('span', {}, String(a.nr)), h('span', {}, h('strong', {}, a.titel), h('small', {}, a.hilfe))), druck(a.nr, a.titel));
const sucht = (text, w) => { const t = ordne(text); return w.every((x) => t.includes(x)); };
const worte = (s) => ordne(s.trim()).split(/\s+/).filter(Boolean);
function maleKatalog() {
  const w = worte($('#k-suche').value);
  const gruppe = (name, list, offen, zusatz) => h('details', { class: 'gb-gruppe', open: offen }, h('summary', {}, name, zusatz ? h('em', {}, zusatz) : null, h('span', {}, String(list.length))), h('ul', {}, list));
  const druckbar = me.vordrucke.filter((v) => sucht(`${v.nr} ${v.titel} ${v.hilfe}`, w));
  const gruppen = me.katalog.map((g) => ({ ...g, antraege: g.antraege.filter((a) => sucht(`${a.nr} ${a.titel} ${a.hilfe} ${g.name}`, w)) })).filter((g) => g.antraege.length);
  $('#katalog').replaceChildren(...[druckbar.length ? gruppe(me.team ? 'Vordrucke' : 'Alle Formulare', druckbar.map(vordruck), true) : null,
    ...gruppen.map((g, i) => gruppe(g.name, g.antraege.map((a) => antragsart(a, g)), w.length || i === 0, g.vertraulich ? 'vertraulich' : null))].filter(Boolean));
  if (!gruppen.length && !druckbar.length) $('#katalog').append(h('p', { class: 'gb-leer' }, me.team ? 'Dafür gibt es kein eigenes Formular. Leer die Suche und nimm Nummer 100, den formlosen Antrag.' : 'Dafür gibt es kein Formular. Öffne ein Ticket im Support, dort hilft dir das Team weiter.'));
}

// ---------- Strafen ----------
const zahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
/** Leiter: eine Sprosse je Verwarnung, an den Schwellen steht, was dann folgt. */
function leiter(titel, stand, max, marken, text) {
  return h('div', { class: 'gb-leiter' }, h('h3', {}, titel), h('p', { class: 'zahl' }, h('b', {}, String(stand)), ` ${text}`),
    h('ol', { class: max > 4 ? 'eng' : null, 'aria-hidden': 'true', style: { '--max': max } }, Array.from({ length: max }, (_, i) => h('li', { class: i < stand ? 'an' : null, style: { '--s': `var(--skala-${Math.min(6, Math.ceil(((i + 1) / max) * 6))})`, '--n': i } }, marken[i + 1] ? h('span', {}, marken[i + 1]) : null))),
    h('p', { class: 'gb-nur-vorlesen' }, Object.entries(marken).map(([n, folge]) => `Ab ${n}: ${folge}.`).join(' ')));
}
const eintrag = (w, art) => h('li', {}, h('div', {}, h('strong', {}, w.paragraf ? zumPara(w.paragraf) : 'Ohne Paragraph'), h('p', {}, w.grund)),
  h('small', {}, `${art}, ${tag(w.at)}${w.von ? ` von ${w.von}` : ''}`), w.bis ? h('span', { class: 'gb-chip', 'data-s': w.aktiv ? 'offen' : null }, w.aktiv ? `gilt bis ${tag(w.bis)}` : 'abgelaufen') : h('span', { class: 'gb-chip', 'data-s': 'abgelehnt' }, 'Team'));
/** Timeout, Kick und Bann. p: Person im Register, dann mit Knopf zum Aufheben. */
const massnahme = (x, p) => h('li', {}, h('div', {}, h('strong', {}, zumPara(x.paragraf)), h('p', {}, x.grund), x.beweis ? h('p', { class: 'muted' }, x.beweis) : null),
  h('small', {}, `${x.art}, Akte ${x.akte}, ${tag(x.at)}${x.von ? ` von ${x.von}` : ''}${x.aufgehoben ? `. Aufgehoben: ${x.aufgehoben.grund}` : ''}`), h('span', { class: 'gb-chip', 'data-s': x.aktiv ? 'abgelehnt' : null }, x.aufgehoben ? 'aufgehoben' : x.schluessel === 'timeout' ? (x.aktiv ? `bis ${wzeit(x.bis)}` : 'abgelaufen') : x.art),
  p && x.aktiv && akte.strafen ? h('button', { class: 'wa-klein', type: 'button', onclick: () => aufheben(p, x) }, `${x.art} aufheben`) : null);
function maleStrafen() {
  const aktiv = akte.server.filter((w) => w.aktiv).length, max = akte.stufen.at(-1).ab, naechste = akte.stufen.find((s) => s.ab > aktiv);
  $('#st-text').textContent = me.team ? `Was bei einem Verstoß passieren kann und wo du selbst stehst. Eine Verwarnung auf dem Server gilt ${akte.tage} Tage.` : `Was bei einem Verstoß gegen die Regeln passieren kann und wo du selbst stehst. Eine Verwarnung gilt ${akte.tage} Tage.`;
  $('#mein-stand .gb-leitern').replaceChildren(...[
    leiter('Auf dem Server', aktiv, max, Object.fromEntries(akte.stufen.map((s) => [s.ab, s.dauer])), `gültige ${aktiv === 1 ? 'Verwarnung' : 'Verwarnungen'}. ${naechste ? `Ab ${naechste.ab} folgt ein Timeout von ${naechste.dauer.replace('Tage', 'Tagen').replace(' ', '\u00a0')}.` : 'Jede weitere bedeutet wieder den längsten Timeout.'}`),
    akte.maxTeam ? leiter('Im Team', akte.team.length, akte.maxTeam, { 1: 'Ermahnung', 2: 'letzte Warnung', [akte.maxTeam]: 'Ausschluss' }, `von ${akte.maxTeam} Team-Verwarnungen. Sie verfallen nicht.`) : null].filter(Boolean));
  const meine = [...akte.server.map((w) => [w, 'Server']), ...akte.team.map((w) => [w, 'Team-Verwarnung'])].sort((a, b) => b[0].at - a[0].at);
  $('#mein-stand .gb-eintraege').replaceChildren(...[...akte.massnahmen.map((x) => [x, massnahme(x)]), ...meine.map(([w, art]) => [w, eintrag(w, art)])].sort((a, b) => b[0].at - a[0].at).map(([, el]) => el));
  if (meine.length || akte.massnahmen.length) $('#mein-stand .gb-eintraege').append(h('li', { class: 'hinweis' }, h('p', {}, 'Du hältst eine Strafe für falsch? ', h('a', { href: '/api/formulare/1/pdf', download: true }, 'Formular für den Einspruch laden'), ' und ', h('a', { href: '/einreichen' }, 'hier einreichen'))));
  $('#alle-regeln .gb-abs').textContent = 'Möglich sind Verwarnung, Timeout, Entfernung vom Server oder Bann, je nach Schwere. Das gilt für Mitglieder und Team gleich.';
  $('#alle-regeln .gb-katalog').replaceChildren(...regeln.filter((p) => p.regel).map((p) => h('li', {}, h('a', { href: adresse(p.g, p.nr) }, h('span', { class: 'nr' }, `§ ${p.nr}`), h('span', {}, h('strong', {}, p.titel), h('small', {}, p.absaetze[0].text)), icon('weiter')))));
  if (me.team) {
    const namen = me.stufen;
    $('.gb-kopfzeile').replaceChildren(h('span', {}, 'Verstoß'), h('span', {}, namen.map((_, i) => h('i', {}, ROEM[i + 1]))));
    $('#st-stufen').replaceChildren(...namen.map(([name, text], i) => h('div', {}, h('dt', { class: 'gb-stufe', style: { '--s': `var(--skala-${i + 1})` }, 'aria-label': `Stufe ${ROEM[i + 1]}` }, ROEM[i + 1]), h('dd', {}, h('b', {}, name), text))));
    maleStrafkatalog();
  }
  $('#register').hidden = !akte.register; $('#st-neu').hidden = !akte.strafen;
  $('#register .gb-abs').textContent = akte.leitung ? 'Alle Strafen vom Server und Verwarnungen aus dem Team. Dieses Register sehen nur Moderation und Leitung.' : 'Alle Strafen vom Server. Dieses Register sehen nur Moderation und Leitung.';
}
function maleStrafkatalog() {
  const w = worte($('#st-suche').value), hart = $('#st-folge').value === 'hart', namen = me.stufen.map(([n]) => n);
  const list = regeln.filter((p) => p.strafe && sucht(`§ ${p.nr} ${p.titel} ${p.absaetze.map((a) => a.text).join(' ')}`, w));
  if (hart) list.sort((a, b) => b.strafe[1] - a.strafe[1] || b.strafe[0] - a.strafe[0] || a.nr - b.nr);
  $('#st-katalog').replaceChildren(...list.map((p) => { const [von, bis] = p.strafe; return h('li', {}, h('a', { href: adresse(p.g, p.nr) }, h('span', { class: 'nr' }, `§ ${p.nr}`),
    h('span', {}, h('strong', {}, p.titel), h('small', {}, von === bis ? namen[von - 1] : `${namen[von - 1]} bis ${namen[bis - 1]}`)), skala(p.strafe))); }));
  if (!list.length) $('#st-katalog').append(h('li', { class: 'gb-leer' }, 'Dazu gibt es keinen Strafrahmen. Versuch ein anderes Wort.'));
}
let register = null;
async function ladeRegister() { register = (await api('strafen/register')).personen; maleRegister(); }
function maleRegister() {
  const w = worte($('#r-suche').value.replace(/^@/, '')), list = register.filter((p) => sucht(`${p.name} ${p.tag} ${p.id}`, w));
  $('#r-liste').replaceChildren(...list.slice(0, 50).map((p) => h('details', { class: 'gb-gruppe gb-akte' }, h('summary', {}, bild(p), h('span', { class: 'wer' }, h('strong', {}, p.name), h('small', {}, `${zahl(p.server.length, 'Verwarnung', 'Verwarnungen')} auf dem Server, ${p.aktiv} gültig${p.team.length ? `, ${p.team.length} im Team` : ''}${p.massnahmen.length ? `, ${zahl(p.massnahmen.length, 'weitere Strafe', 'weitere Strafen')}` : ''}`)), p.raus ? h('span', { class: 'gb-chip', 'data-s': 'abgelehnt' }, 'ausgeschlossen') : null),
    h('ul', { class: 'gb-eintraege' }, [...p.massnahmen.map((x) => [x, massnahme(x, p)]), ...p.team.map((x) => [x, eintrag(x, 'Team-Verwarnung')]), ...p.server.map((x) => [x, eintrag(x, 'Server')])].sort((a, b) => b[0].at - a[0].at).map(([, el]) => el)))));
  if (!list.length) $('#r-liste').append(h('p', { class: 'gb-leer' }, register.length ? 'Diese Person hat keine Einträge.' : 'Niemand hat eine Strafe.'));
  else if (list.length > 50) $('#r-liste').append(h('p', { class: 'gb-leer' }, `${list.length - 50} weitere Personen. Such nach dem Namen, um sie zu sehen.`));
}

// ---------- Übersicht ----------
function maleStart() {
  const aktiv = akte.server.filter((w) => w.aktiv).length, wert = (n, name, url) => h('div', {}, h('dt', {}, h('a', { href: url }, name)), h('dd', {}, String(n)));
  $('#stand').replaceChildren(...[wert(aktiv, `gültige ${aktiv === 1 ? 'Verwarnung' : 'Verwarnungen'}`, '/strafen'),
    ...(me.team ? [wert(`${akte.team.length} von ${akte.maxTeam}`, 'Team-Verwarnungen', '/strafen'), wert(daten.antraege.filter((a) => a.user === me.id && a.status === 'offen').length, 'eigene Anträge offen', '/antraege'),
      ...(daten.antraege.some((a) => a.entscheiden) ? [wert(daten.antraege.filter((a) => a.entscheiden).length, 'warten auf dich', '/antraege')] : [])] : [])]);
  const formulare = me.vordrucke.length + me.katalog.reduce((n, g) => n + g.antraege.length, 0);
  $('#wege').replaceChildren(...[...me.gesetze.map((g) => (g.id === 'aytgb' ? ['/aytgb', 'schild', 'violet', 'AyTGB', `${g.name}: ${g.anzahl} Paragraphen nur fürs Team`] : ['/aygb', 'buch', 'blue', 'AyGB', `${g.name}: ${g.anzahl} Paragraphen für alle auf dem Server`])),
    ['/strafen', 'waage', 'orange', 'Strafen', 'Was bei einem Verstoß passiert und wo du stehst'], ['/formulare', 'formular', 'green', 'Formulare', me.team ? `${formulare} Formulare, online oder als PDF` : `${formulare} Formulare als PDF, zum Beispiel für einen Einspruch`],
    ['/einreichen', 'hoch', 'pink', 'Einreichen', 'Ausgefülltes Formular hochladen, zum Beispiel einen Einspruch'], 
    ...(me.team ? [['/wahlen', 'urne', 'violet', 'Wahlen', 'Nur fürs Team: dich aufstellen lassen und geheim abstimmen'], ['/antraege', 'stift', 'blue', 'Anträge', 'Stand deiner Anträge und Entscheidungen'], ['/antragsarchiv', 'archiv', 'yellow', 'Archiv', 'Frühere Anträge nach Person oder Aktenzeichen']] : [])]
    .map(([url, i, farbe, name, text]) => h('li', {}, h('a', { class: 'gb-zeile gb-weg', href: url }, h('span', { class: 'kachel', style: { '--k': `var(--${farbe})` } }, icon(i)), h('span', {}, h('strong', {}, name), h('small', {}, text)), icon('weiter')))));
}
function sucheAlles() {
  const roh = $('#s-suche').value.trim(), w = worte(roh), nr = roh.match(/^(?:§\s*)?(\d{1,3})$/)?.[1];
  $('#s-ruhe').hidden = !!w.length; $('#s-ergebnis').hidden = !w.length;
  if (!w.length) { $('#s-treffer').textContent = ''; return; }
  const rang = (titel) => (sucht(titel, w) ? 0 : 1);
  const paras = regeln.filter((p) => (nr ? p.nr === Number(nr) : sucht([p.titel, ...p.absaetze.flatMap((a) => [a.text, ...a.nummern])].join(' '), w))).sort((a, b) => rang(a.titel) - rang(b.titel) || a.nr - b.nr);
  const arten = me.katalog.flatMap((g) => g.antraege.map((a) => [a, g])).filter(([a, g]) => (nr ? a.nr === Number(nr) : sucht(`${a.titel} ${a.hilfe} ${g.name}`, w))).sort((a, b) => rang(a[0].titel) - rang(b[0].titel));
  const drucke = me.vordrucke.filter((v) => (nr ? v.nr === Number(nr) : sucht(`${v.titel} ${v.hilfe}`, w)));
  const forms = [...drucke.map(vordruck), ...arten.map(([a, g]) => antragsart(a, g))];
  const auszug = (p) => { const t = p.absaetze.flatMap((a) => [a.text, ...a.nummern]); return t.find((x) => w.some((y) => ordne(x).includes(y))) ?? t[0]; };
  const mehr = (list, max, url, feld) => (list.length > max ? h('p', { class: 'gb-mehr' }, h('a', { href: url, onclick: () => { $(feld).value = roh; $(feld).dispatchEvent(new Event('input')); } }, `Alle ${list.length} anzeigen`)) : null);
  $('#s-ergebnis').replaceChildren(...[paras.length ? [h('h2', {}, 'Paragraphen'), h('ul', { class: 'gb-katalog kurz' }, paras.slice(0, 5).map((p) => h('li', {}, h('a', { href: adresse(p.g, p.nr) }, h('span', { class: 'nr' }, `§ ${p.nr}`), h('span', {}, h('strong', {}, treffer(p.titel, roh)), h('small', {}, `${p.kurz}: `, treffer(auszug(p), roh))), icon('weiter'))))), mehr(paras, 5, `/${paras[0].g}`, '#g-suche')] : [],
    forms.length ? [h('h2', {}, 'Formulare'), h('ul', { class: 'gb-formliste' }, forms.slice(0, 5)), mehr(forms, 5, '/formulare', '#k-suche')] : []].flat().filter(Boolean));
  if (!paras.length && !forms.length) $('#s-ergebnis').append(h('p', { class: 'gb-leer' }, 'Dazu gibt es nichts. Versuch ein kürzeres oder anderes Wort.'));
  $('#s-treffer').textContent = `${zahl(paras.length, 'Paragraph', 'Paragraphen')} und ${zahl(forms.length, 'Formular', 'Formulare')} gefunden`;
}

// ---------- Archiv ----------
function maleArchiv() {
  const roh = $('#a-suche').value.trim(), w = ordne(roh).replace(/^@/, ''), status = $('#a-status').value;
  const leute = new Map([...daten.antraege.map((a) => [a.user, { id: a.user, name: a.name, tag: a.tag, avatar: a.avatar }]), ...daten.team.map((x) => [x.id, x])]);
  const p = person && leute.get(person);
  const passend = w && !p ? [...leute.values()].filter((x) => ordne(x.name).includes(w) || ordne(x.tag).includes(w) || x.id === roh).slice(0, 8) : [];
  $('#personen').replaceChildren(...passend.map((x) => h('li', {}, h('button', { type: 'button', onclick: () => { person = x.id; $('#a-suche').value = ''; maleArchiv(); } }, bild(x), x.name))));
  let list = daten.antraege.filter((a) => (!status || a.status === status) && (p ? a.user === p.id : true) && (!w || ordne(`${a.az} ${a.titel} ${a.name} ${a.tag} ${a.user}`).includes(w)));
  $('#person').hidden = !p;
  if (p) {
    const alle = daten.antraege.filter((a) => a.user === p.id), z = (s) => alle.filter((a) => a.status === s).length;
    $('#person').replaceChildren(bild(p), h('div', {}, h('strong', {}, p.name), h('p', {}, alle.length ? `@${p.tag} hat ${alle.length} ${alle.length === 1 ? 'Antrag' : 'Anträge'} gestellt: ${z('genehmigt')} genehmigt, ${z('offen')} offen, ${z('abgelehnt')} abgelehnt.` : `@${p.tag} hat keinen Antrag gestellt, den du sehen kannst.`)),
      h('button', { class: 'btn', type: 'button', onclick: () => { person = null; maleArchiv(); $('#a-suche').focus(); } }, 'Alle anzeigen'));
  }
  const mehr = list.length - (zeigeAb + 60);
  list = list.slice(0, zeigeAb + 60);
  $('#archiv').replaceChildren(...list.map(zeile));
  $('#archiv-rest')?.remove();
  if (!list.length && !(p && !status)) $('#archiv').after(h('p', { class: 'gb-leer', id: 'archiv-rest' }, daten.antraege.length ? 'Dazu gibt es keinen Antrag.' : 'Noch hat niemand einen Antrag gestellt.'));
  else if (mehr > 0) $('#archiv').after(h('p', { class: 'gb-leer', id: 'archiv-rest' }, h('button', { class: 'btn', type: 'button', onclick: () => { zeigeAb += 60; maleArchiv(); } }, `Weitere ${Math.min(mehr, 60)} anzeigen`)));
}

// ---------- Blatt ----------
function blatt(titel, unter, ...inhalt) {
  $('#blatt-inhalt').replaceChildren(h('div', { class: 'kopf' }, h('div', {}, h('h2', { id: 'blatt-titel', tabindex: '-1' }, titel), h('p', {}, unter)), h('button', { class: 'zu', type: 'button', 'aria-label': 'Schließen', onclick: () => $('#blatt').close() }, icon('zu'))), ...inhalt.filter(Boolean));
  if (!$('#blatt').open) $('#blatt').showModal();
  $('#blatt').scrollTop = 0; $('#blatt-titel').focus();
}
const morgen = () => { const d = new Date(Date.now() + 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
async function sende(form, path, body, danach) {
  const alarm = form.querySelector('.alert'), knoepfe = form.querySelectorAll('button');
  alarm.hidden = true; for (const b of knoepfe) b.disabled = true;
  try { const r = await api(path, body); await lade(); danach(r); } catch (e) { alarm.textContent = e.message; alarm.hidden = false; alarm.scrollIntoView({ block: 'nearest' }); }
  for (const b of knoepfe) b.disabled = false;
}
function ausfuellen(art, gruppe) {
  const f = h('form', { style: { display: 'grid', gap: '20px' }, onsubmit: (e) => {
    e.preventDefault(); const d = new FormData(f);
    sende(f, 'antraege', { art: art.nr, gegenstand: d.get('gegenstand'), grund: d.get('grund'), bis: d.get('bis'), wahr: d.get('wahr') === 'on' }, (a) => { melde(`Antrag eingereicht, Az. ${a.az}`); zeigeAntrag(a); });
  } },
  h('label', { class: 'field' }, h('span', {}, 'Gegenstand'), h('small', {}, art.hilfe), h('input', { name: 'gegenstand', required: true, minlength: 3, maxlength: 300, autocomplete: 'off' })),
  h('label', { class: 'field' }, h('span', {}, 'Begründung'), h('small', {}, 'Wofür brauchst du das und was passiert ohne die Genehmigung? Mindestens 20 Zeichen.'), h('textarea', { name: 'grund', required: true, minlength: 20, maxlength: 2000 })),
  h('label', { class: 'field' }, h('span', {}, 'Gültig bis'), h('small', {}, 'Freiwillig. Ohne Datum gilt der Antrag unbefristet.'), h('input', { name: 'bis', type: 'date', min: morgen() })),
  h('label', { class: 'check consent' }, h('input', { type: 'checkbox', name: 'wahr', required: true }), h('span', {}, 'Meine Angaben sind vollständig und wahr.')),
  h('p', { class: 'alert', role: 'alert', hidden: true }),
  h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Antrag einreichen'), h('a', { class: 'btn', href: `/api/formulare/${art.nr}/pdf`, download: true }, icon('pdf'), 'Leer als PDF')));
  blatt(`Antrag auf ${art.titel}`, `Nummer ${art.nr}, nach § ${art.paragraf} AyTGB. ${gruppe.vertraulich ? 'Vertraulich: Den Antrag sehen nur du und die Leitung.' : 'Das ganze Team kann den Antrag im Archiv und in #team-anträge lesen.'}`, f);
}
async function oeffne(nr) {
  try { zeigeAntrag(await api(`antraege/${Number(nr)}`)); } catch (e) { fehler(e.message); }
}
function zeigeAntrag(a) {
  const reihe = (k, v) => (v ? h('div', {}, h('dt', {}, k), h('dd', {}, v)) : null);
  const danach = (text) => (r) => { melde(text); zeigeAntrag(r); };
  const entscheid = (titel, knoepfe, mitDatum) => {
    const f = h('form', { class: 'gb-entscheid', onsubmit: (e) => {
      e.preventDefault(); const d = new FormData(f), was = e.submitter?.value;
      if (!was) return;
      sende(f, `antraege/${a.nr}/entscheidung`, { was, grund: d.get('grund'), ...(mitDatum ? { bis: d.get('bis') } : {}) }, danach({ genehmigt: 'Antrag genehmigt', abgelehnt: 'Antrag abgelehnt', widerrufen: 'Genehmigung widerrufen' }[was]));
    } }, h('h3', {}, titel), a.recht && a.darf.entscheiden ? h('p', { class: 'muted' }, `Bei Genehmigung bekommt die Person im Team-Panel sofort das Recht „${a.recht}“.`) : null,
    h('label', { class: 'field' }, h('span', {}, mitDatum ? 'Begründung oder Auflagen' : 'Begründung'), mitDatum ? h('small', {}, 'Bei einer Ablehnung Pflicht, bei einer Genehmigung freiwillig.') : null, h('textarea', { name: 'grund', maxlength: 1500 })),
    mitDatum ? h('label', { class: 'field' }, h('span', {}, 'Gültig bis'), h('small', {}, 'Ohne Datum unbefristet.'), h('input', { name: 'bis', type: 'date', min: morgen(), value: a.wunschBis ? new Date(a.wunschBis).toISOString().slice(0, 10) : null })) : null,
    h('p', { class: 'alert', role: 'alert', hidden: true }), h('div', { class: 'gb-knoepfe' }, knoepfe));
    return f;
  };
  const zurueck = a.darf.zurueck ? h('form', { onsubmit: (e) => { e.preventDefault(); if (confirm('Diesen Antrag zurücknehmen?')) sende(e.currentTarget, `antraege/${a.nr}/zurueck`, {}, danach('Antrag zurückgenommen')); } }, h('p', { class: 'alert', role: 'alert', hidden: true }), h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-danger', type: 'submit' }, 'Antrag zurücknehmen'))) : null;
  blatt(`Antrag auf ${a.titel}`, `Az. ${a.az}, nach § ${a.paragraf} AyTGB${a.vertraulich ? ', vertraulich' : ''}`,
    h('div', { class: 'gb-knoepfe' }, chip(a)),
    h('dl', { class: 'gb-daten' }, reihe('Antrag von', `${a.name} (@${a.tag})`), reihe('Rolle', a.rolle), reihe('Eingereicht', langerTag(a.at)), reihe('Gegenstand', a.gegenstand), reihe('Begründung', a.grund), reihe('Gewünscht bis', a.wunschBis ? langerTag(a.wunschBis) : 'unbefristet'),
      reihe('Entschieden', a.vonName ? `${a.vonName}, ${langerTag(a.vonAt)}` : null), reihe('Gültig bis', ['genehmigt', 'abgelaufen'].includes(a.status) ? (a.bis ? langerTag(a.bis) : 'unbefristet') : null), reihe('Bescheid', a.bescheid)),
    h('div', { class: 'gb-knoepfe' }, h('a', { class: 'btn', href: `/api/antraege/${a.nr}/pdf`, download: true }, icon('pdf'), 'PDF herunterladen'), a.original ? h('a', { class: 'btn', href: `/api/antraege/${a.nr}/original`, target: '_blank', rel: 'noopener' }, icon('auge'), 'Original ansehen') : null),
    a.darf.entscheiden ? entscheid('Entscheidung', [h('button', { class: 'btn btn-primary', type: 'submit', value: 'genehmigt' }, 'Genehmigen'), h('button', { class: 'btn btn-danger', type: 'submit', value: 'abgelehnt' }, 'Ablehnen')], true) : null,
    a.darf.widerrufen ? entscheid('Genehmigung widerrufen', [h('button', { class: 'btn btn-danger', type: 'submit', value: 'widerrufen' }, 'Widerrufen')], false) : null, zurueck);
}

// ---------- Ansichten ----------
const VIEWS = { start: ['/recht', 'Übersicht', 'heim', 'Start'], gesetz: ['/aygb', 'AyGB', 'buch', 'Gesetz'], teamgesetz: ['/aytgb', 'AyTGB', 'schild'], strafen: ['/strafen', 'Strafen', 'waage'], formulare: ['/formulare', 'Formulare', 'formular'], einreichen: ['/einreichen', 'Einreichen', 'hoch'], wahlen: ['/wahlen', 'Wahlen', 'urne'], antraege: ['/antraege', 'Anträge', 'stift'], archiv: ['/antragsarchiv', 'Archiv', 'archiv'] };
const NUR_TEAM = ['antraege', 'archiv', 'teamgesetz', 'wahlen'];
/** Alte Links /gesetzbuch#p-12: Bis zum 31.12.2026 gab es nur ein Gesetzbuch mit durchlaufenden Nummern. */
function altesGesetzbuch() {
  if (location.pathname !== '/gesetzbuch') return;
  const n = Number(location.hash.match(/^#p-(\d+)$/)?.[1]);
  const [g, nr] = !n || n > 94 ? ['aygb'] : n <= 9 ? ['aytgb', n] : n <= 19 ? ['aygb', n - 9] : n <= 74 ? ['aytgb', n - 10] : n <= 88 ? ['aytgb', n - 6] : n <= 92 ? ['aytgb', n - 24] : ['aygb', n - 82];
  history.replaceState(null, '', nr ? adresse(g, nr) : `/${g}`);
}
/** AyGB oder AyTGB in dieselbe Ansicht laden */
function waehleGesetz(id) {
  const neu = me.gesetze.find((g) => g.id === id);
  if (me.gesetz === neu) return;
  me.gesetz = neu; $('#g-suche').value = ''; $('#g-treffer').textContent = '';
  $('#t-gesetz').textContent = neu.name;
  $('#fassung').textContent = `${neu.kurz}, Fassung vom ${neu.fassung}. ${id === 'aytgb' ? `${neu.anzahl} Paragraphen in ${neu.buecher.length} Büchern. Gilt nur fürs Team und nur das Team kann es lesen.` : `${neu.anzahl} Paragraphen. Sie gelten für alle auf dem Server${me.team ? ', auch fürs Team' : ''}.`}`;
  for (const a of document.querySelectorAll('#g-wechsel a')) a.pathname === `/${id}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  maleGesetz(); maleInhalt();
}
const jetzt = () => { const k = Object.keys(VIEWS).find((x) => VIEWS[x][0] === location.pathname) ?? 'start'; return !me.team && NUR_TEAM.includes(k) ? 'start' : k; };
async function ladeStrafen() { akte = await api('strafen'); maleStrafen(); }
async function lade() { daten = await api('antraege'); maleAntraege(); maleArchiv(); }
async function zeige(neu) {
  altesGesetzbuch();
  const view = jetzt(), seite = view === 'teamgesetz' ? 'gesetz' : view;
  fehler();
  if (seite === 'gesetz') waehleGesetz(view === 'gesetz' ? 'aygb' : 'aytgb');
  for (const k of Object.keys(VIEWS)) if (k !== 'teamgesetz') $(`#v-${k}`).hidden = k !== seite;
  for (const a of document.querySelectorAll('.side-nav [data-view], #unten [data-view]')) a.dataset.view === view || (['antraege', 'archiv', 'einreichen'].includes(view) && a.dataset.view === 'formulare' && a.closest('#unten')) || (view === 'teamgesetz' && a.dataset.view === 'gesetz' && a.closest('#unten')) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.title = view === 'start' ? 'Ayvo Gesetz' : `${VIEWS[view][1]}, Ayvo Gesetz`; const kopf = $('.bar-area'); if (kopf) kopf.textContent = VIEWS[view][1];
  if (neu) { scrollTo(0, 0); $('#inhalt').focus({ preventScroll: true }); }
  if (seite === 'gesetz') { ziel(); folge(); return; }
  if (view === 'formulare') return;
  try {
    if (view === 'wahlen') { await ladeWahlen(); return; }
    if (view === 'einreichen') { await ladeFaelle(); const f = new URLSearchParams(location.search).get('nr'); if (/^\d+$/.test(f ?? '')) { history.replaceState(null, '', location.pathname); oeffneFall(f); } return; }
    if (view === 'strafen') { await ladeStrafen(); if (akte.register) await ladeRegister(); return; }
    await Promise.all([me.team ? lade() : null, view === 'start' ? ladeStrafen() : null]);
    if (view === 'start') { maleStart(); return; }
  } catch (e) { fehler(e.message); return; }
  const nr = new URLSearchParams(location.search).get('nr');
  if (['archiv', 'antraege'].includes(view) && /^\d+$/.test(nr ?? '')) { history.replaceState(null, '', location.pathname); oeffne(nr); }
}
function gehe(url) { const neu = new URL(url, location.href), weg = neu.pathname !== location.pathname || neu.search !== location.search; history.pushState(null, '', url); if ($('#blatt').open) $('#blatt').close(); zeige(weg); }

(async () => {
  document.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(el.dataset.icon)));
  const q = new URLSearchParams(location.search), err = q.get('fehler');
  try { me = await api('gesetzbuch'); } catch (e) {
    if (e.status === 401) try { if (!err) sessionStorage.setItem('ayvo.gesetz', location.pathname + location.search + location.hash); } catch { /* landet dann auf dem Gesetzbuch */ }
    const t = { login: 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.', server: 'Du bist nicht auf dem Ayvo-Discord-Server.' }[err] ?? (e.status === 401 ? '' : e.message);
    $('#login-error').textContent = t; $('#login-error').hidden = !t; $('#login').hidden = false;
    return;
  }
  VIEWS.start[0] = me.start ?? '/recht';
  for (const a of document.querySelectorAll('a[href="/recht"]')) a.href = VIEWS.start[0];
  try { const weiter = sessionStorage.getItem('ayvo.gesetz'); sessionStorage.removeItem('ayvo.gesetz'); if (weiter && ['/gesetzbuch', ...Object.values(VIEWS).map(([p]) => p)].includes(new URL(weiter, location.href).pathname)) history.replaceState(null, '', new URL(weiter, location.href)); } catch { /* ohne Speicher */ }
  $('#app').hidden = false;
  $('#me-avatar').src = me.avatar; $('#me-name').textContent = me.name; $('#me-tag').textContent = `@${me.tag}`;
  $('#logout').addEventListener('click', async () => { await fetch('/auth/logout', { method: 'POST' }); location.href = VIEWS.start[0]; });
  $('#ansicht').addEventListener('click', () => $('.bar-foot .theme-btn').click());
  regeln = me.gesetze.flatMap((g) => g.buecher.flatMap((b) => b.abschnitte.flatMap((x) => x.paragrafen.map((p) => ({ ...p, g: g.id, kurz: g.kurz })))));
  $('#f-text').textContent = me.team ? 'Tipp auf einen Antrag und füll ihn online aus, dann bekommt er sofort ein Aktenzeichen. Jedes Formular gibt es auch leer als PDF, ausgefüllt lädst du es unter Einreichen hoch.' : 'Lade das passende Formular, füll es am PC oder Handy aus und lade es unter Einreichen wieder hoch.';
  $('#a-status').append(h('option', { value: '' }, 'Jeder Status'), ...Object.entries(me.status).map(([k, v]) => h('option', { value: k }, v)));
  if (!me.team) document.querySelectorAll('[data-team]').forEach((x) => x.remove());
  $('#unten').append(...Object.entries(VIEWS).filter(([k]) => !(me.team ? ['archiv', 'antraege', 'einreichen', 'teamgesetz'] : NUR_TEAM).includes(k)).map(([k, [url, name, i, kurz]]) => h('button', { type: 'button', 'data-view': k, onclick: () => gehe(url) }, icon(i), h('span', {}, kurz ?? name))));
  maleKatalog();
  let warte = 0;
  $('#g-suche').addEventListener('input', (e) => { clearTimeout(warte); warte = setTimeout(() => maleGesetz(e.target.value), 120); });
  $('#k-suche').addEventListener('input', maleKatalog);
  $('#s-suche').addEventListener('input', sucheAlles);
  $('#st-suche')?.addEventListener('input', maleStrafkatalog); $('#st-folge')?.addEventListener('change', maleStrafkatalog);
  $('#r-suche').addEventListener('input', maleRegister);
  $('#a-suche').addEventListener('input', () => { person = null; zeigeAb = 0; maleArchiv(); });
  $('#a-status').addEventListener('change', () => { zeigeAb = 0; maleArchiv(); });
  $('#e-form').append(...me.vordrucke.map((v) => h('option', { value: v.nr }, `${v.nr} ${v.titel}`)));
  $('#e-input').addEventListener('change', (e) => nimm(e.target.files[0]));
  $('#e-formular').addEventListener('submit', (e) => { e.preventDefault(); reiche(); });
  for (const [t, an] of [['dragover', true], ['dragleave', false], ['drop', false]]) $('#e-wahl').addEventListener(t, (e) => { e.preventDefault(); $('#e-wahl').classList.toggle('drueber', an); if (t === 'drop') nimm(e.dataTransfer.files[0]); });
  $('#w-neu').addEventListener('click', schreibeAus);
  $('#st-neu button').addEventListener('click', () => strafeBlatt());
  $('#blatt').addEventListener('click', (e) => { if (e.target === e.currentTarget && !e.currentTarget.querySelector('textarea')) e.currentTarget.close(); }); // mit Formular nicht aus Versehen schließen
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/"]');
    if (!a || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey || !Object.values(VIEWS).some(([p]) => new URL(a.href).pathname === p)) return;
    e.preventDefault(); gehe(a.getAttribute('href'));
  });
  addEventListener('popstate', () => zeige(false));
  let bildlauf = false;
  addEventListener('scroll', () => { if (!bildlauf) { bildlauf = true; requestAnimationFrame(() => { bildlauf = false; folge(); }); } }, { passive: true });
  zeige(false);
})();
