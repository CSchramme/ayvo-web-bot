'use strict';
// Ayvo Gesetz: Wahlen. Ausschreiben, kandidieren, geheim abstimmen, Auswertung. Helfer (h, api, blatt, icon …) kommen aus gesetz.js.
let wahlen = null, wahl = null;
const wzeit = (t) => new Date(t).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const kommaProzent = (p) => `${String(p).replace('.', ',')}\u00a0%`;
function rest(t) {
  const m = Math.max(0, Math.round((t - Date.now()) / 60_000));
  return m < 1 ? 'gleich' : m < 60 ? `noch ${m} ${m === 1 ? 'Minute' : 'Minuten'}` : m < 2880 ? `noch ${Math.round(m / 60)} Stunden` : `noch ${Math.round(m / 1440)} Tage`;
}
const WSTAND = { kandidatur: 'blau', wahl: 'offen', beendet: 'genehmigt' };
const wchip = (w) => h('span', { class: 'gb-chip', 'data-s': WSTAND[w.status] ?? null }, wahlen?.status[w.status] ?? w.status);
const gesicht = (x, klasse = '') => (x.avatar ? h('img', { class: `avatar ${klasse}`, src: x.avatar, alt: '', loading: 'lazy' }) : h('span', { class: `avatar gb-ohne ${klasse}`, 'aria-hidden': 'true' }));
const waehlt = { team: 'das Team', alle: 'alle auf dem Server' };

async function ladeWahlen() {
  wahlen = await api('wahlen');
  const nr = new URLSearchParams(location.search).get('nr');
  wahl = /^\d+$/.test(nr ?? '') ? await api(`wahlen/${nr}`) : null;
  $('#w-liste').hidden = !!wahl; $('#w-detail').hidden = !wahl;
  if (wahl) maleWahl(true); else maleWahlen();
}
function maleWahlen() {
  $('#w-neu').hidden = !wahlen.leitet;
  const aktiv = wahlen.wahlen.filter((w) => ['kandidatur', 'wahl'].includes(w.status)), alt = wahlen.wahlen.filter((w) => !aktiv.includes(w));
  $('#w-aktiv').replaceChildren(...aktiv.map((w) => h('li', {}, h('a', { class: 'wa-karte', 'data-s': w.status, href: `/wahlen?nr=${w.nr}` },
    h('span', { class: 'wa-kopf' }, h('span', {}, w.stichwahlVon ? 'Stichwahl' : w.plaetze > 1 ? `${w.plaetze} Plätze` : 'Wahl'), h('span', {}, rest(w.status === 'wahl' ? w.wahlBis : w.kandBis))),
    h('strong', {}, w.amt),
    h('span', { class: 'wa-fuss' }, h('span', {}, w.status === 'kandidatur' ? `${zahl(w.kandidaten, 'Kandidatur', 'Kandidaturen')} bisher` : w.abgestimmt ? 'Du hast abgestimmt' : `${zahl(w.kandidaten, 'Person steht', 'Personen stehen')} zur Wahl`),
      h('span', { class: 'wa-los' }, w.status === 'kandidatur' ? 'Kandidieren' : w.offen ? 'Abstimmen' : 'Ansehen', icon('pfeil')))))));
  $('#w-leer').hidden = aktiv.length > 0;
  $('#w-leer').textContent = wahlen.leitet ? 'Gerade läuft keine Wahl. Ist eine Stelle frei, schreib sie aus.' : 'Gerade läuft keine Wahl. Neue Wahlen kündigt der Bot auf Discord in #wahlen an.';
  $('#w-alt').hidden = !alt.length;
  $('#w-alt ul').replaceChildren(...alt.map((w) => h('li', {}, h('a', { class: 'gb-zeile gb-weg wa-alt', href: `/wahlen?nr=${w.nr}` }, w.gewaehlt[0] ? gesicht(w.gewaehlt[0]) : h('span', { class: 'kachel', style: { '--k': 'var(--raise-2)', color: 'var(--text)' } }, icon('urne')),
    h('span', {}, h('strong', {}, w.amt), h('small', {}, w.gewaehlt.length ? `Gewählt: ${w.gewaehlt.map((x) => x.name).join(', ')}` : wahlen.status[w.status])), icon('weiter')))));
}

// ---------- Eine Wahl ----------
function ablauf(w) {
  const nun = w.status === 'kandidatur' ? 0 : w.status === 'wahl' ? 1 : 2;
  const schritt = (i, name, text) => h('li', { class: i < nun ? 'fertig' : i === nun ? 'jetzt' : null, 'aria-current': i === nun ? 'step' : null }, h('b', {}, name), h('span', {}, text));
  return h('ol', { class: 'wa-ablauf' }, w.stichwahlVon ? null : schritt(0, 'Kandidatur', `bis ${wzeit(w.kandBis)}`), schritt(1, 'Abstimmung', `bis ${wzeit(w.wahlBis)}`), schritt(2, 'Ergebnis', nun === 2 ? (w.endeAt ? tag(w.endeAt) : '') : 'gleich danach'));
}
const kandidat = (k, ...mehr) => h('div', { class: 'wa-person' }, gesicht(k), h('div', {}, h('strong', {}, k.name, k.ich ? h('em', {}, 'du') : null), h('p', {}, k.text), ...mehr));
function maleWahl(frisch) {
  const w = wahl, danach = (text) => (r) => { wahl = r; maleWahl(true); if ($('#blatt').open) $('#blatt').close(); melde(text); };
  document.title = `${w.amt}, Ayvo Gesetz`;
  const teile = [h('a', { class: 'wa-zurueck', href: '/wahlen' }, icon('zurueck'), 'Alle Wahlen'),
    h('header', { class: 'gb-titel' }, h('h1', { id: 't-wahl' }, w.stichwahlVon ? `Stichwahl: ${w.amt}` : w.amt), h('p', { class: 'wa-text' }, w.text)), ablauf(w)];
  if (w.status === 'kandidatur') {
    if (w.meine?.status === 'abgelehnt') teile.push(h('p', { class: 'alert' }, `Deine Kandidatur wurde abgelehnt. Grund: ${w.meine.grund}`));
    if (w.darf.kandidieren) teile.push(h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => stelleAuf(w, danach) }, w.meine ? 'Vorstellung ändern' : 'Zur Wahl aufstellen'),
      w.meine ? h('button', { class: 'btn btn-danger', type: 'button', onclick: () => frage('Kandidatur zurückziehen?', 'Bis zum Beginn der Abstimmung kannst du dich wieder aufstellen.', 'Zurückziehen', `wahlen/${w.nr}/zurueck`, danach('Kandidatur zurückgezogen')) }, 'Zurückziehen') : null));
    else if (!w.meine) teile.push(h('p', { class: 'gb-leer' }, w.kandidieren === 'team' ? 'Für diese Stelle kandidiert nur, wer bei der Ausschreibung im Team war.' : 'Kandidieren kann, wer bei der Ausschreibung schon auf dem Server war.'));
    teile.push(h('h2', {}, 'Bisher dabei'), w.kand.length ? h('div', { class: 'wa-leute' }, w.kand.map((k) => kandidat(k, w.darf.ablehnen && !k.ich ? h('button', { class: 'wa-klein', type: 'button', onclick: () => mitGrund('Kandidatur ablehnen', `${k.name} bekommt den Grund als Direktnachricht. Nötig ist ein sachlicher Grund.`, 'Ablehnen', `wahlen/${w.nr}/ablehnen`, { kand: k.id }, danach('Kandidatur abgelehnt')) }, 'Ablehnen') : null))) : h('p', { class: 'gb-leer' }, 'Noch steht niemand zur Wahl.'));
  } else if (w.status === 'wahl') teile.push(w.darf.waehlen ? stimmzettel(w, danach) : h('div', {}, h('div', { class: 'wa-urne' }, h('span', { class: 'kachel', style: { '--k': 'var(--green)' } }, icon(w.abgestimmt ? 'haken' : 'schloss')), h('div', {}, h('strong', {}, w.abgestimmt ? 'Deine Stimme ist in der Urne' : 'Du kannst hier nicht abstimmen'), h('p', {}, w.abgestimmt ? `Das Ergebnis kommt am ${wzeit(w.wahlBis)}. Bis dahin sieht niemand einen Zwischenstand.` : `Wählen ${w.waehler === 'team' ? 'darf das Team' : 'dürfen alle'}, wer bei der Ausschreibung schon hier war.`))),
    h('h2', {}, 'Zur Wahl stehen'), h('div', { class: 'wa-leute' }, w.kand.map((k) => kandidat(k)))));
  else teile.push(...auswertung(w, danach));
  if (w.darf.abbrechen) teile.push(h('div', { class: 'gb-knoepfe wa-leitung' }, h('button', { class: 'btn btn-danger', type: 'button', onclick: () => mitGrund('Wahl abbrechen', 'Alle Kandidaturen und Stimmen verfallen. Das lässt sich nicht rückgängig machen.', 'Wahl abbrechen', `wahlen/${w.nr}/abbrechen`, {}, danach('Wahl abgebrochen')) }, 'Wahl abbrechen')));
  teile.push(h('p', { class: 'gb-hinweis' }, `Ausgeschrieben von ${w.vonName}. Es ${w.waehler === 'team' ? 'wählt' : 'wählen'} ${waehlt[w.waehler]}.`));
  $('#w-detail').replaceChildren(...teile.filter(Boolean));
  if (frisch && w.ergebnis) zaehleHoch();
}

// ---------- Stimmzettel ----------
function stimmzettel(w, danach) {
  const mehrere = !w.jaNein && w.plaetze > 1, f = h('form', { class: 'wa-zettel', onsubmit: (e) => { e.preventDefault(); pruefe(); } });
  const alarm = h('p', { class: 'alert', role: 'alert', hidden: true });
  const kopf = h('div', { class: 'wa-zettelkopf' }, h('h2', {}, 'Dein Stimmzettel'), h('p', {}, icon('schloss'), h('span', {}, w.jaNein ? 'Stimm über jede Person ab.' : mehrere ? `Kreuz bis zu ${w.plaetze} Personen an.` : 'Kreuz eine Person an.', ' Niemand sieht, wen du wählst.')));
  const zeile = (k) => (w.jaNein ? h('fieldset', { class: 'wa-wahl jn' }, h('legend', { class: 'gb-nur-vorlesen' }, k.name), kandidat(k), h('div', { class: 'wa-jn' }, ['ja', 'nein'].map((v) => h('label', {}, h('input', { type: 'radio', name: k.id, value: v }), h('span', {}, v === 'ja' ? 'Ja' : 'Nein')))))
    : h('label', { class: 'wa-wahl' }, h('input', { type: mehrere ? 'checkbox' : 'radio', name: 'wahl', value: k.id }), h('i', { 'aria-hidden': 'true' }, icon('kreuz')), kandidat(k)));
  const enthaltung = h('label', { class: 'wa-wahl wa-enthalten' }, h('input', { type: 'checkbox', name: 'enthaltung' }), h('i', { 'aria-hidden': 'true' }, icon('kreuz')), h('div', {}, h('strong', {}, 'Ich enthalte mich'), h('p', {}, 'Zählt für die Wahlbeteiligung, aber für niemanden.')));
  f.append(kopf, ...w.kand.map(zeile), enthaltung, alarm, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Stimme abgeben'));
  f.addEventListener('change', (e) => { // Enthaltung und Kreuze schließen sich aus
    if (e.target.name === 'enthaltung') { if (e.target.checked) for (const x of f.querySelectorAll('input:not([name="enthaltung"])')) x.checked = false; } else f.enthaltung.checked = false;
    if (mehrere && f.querySelectorAll('[name="wahl"]:checked').length > w.plaetze) { e.target.checked = false; alarm.textContent = `Du hast höchstens ${w.plaetze} Stimmen.`; alarm.hidden = false; } else alarm.hidden = true;
  });
  function pruefe() {
    const nein = (t) => { alarm.textContent = t; alarm.hidden = false; };
    let body, text;
    if (f.enthaltung.checked) { body = { enthaltung: true }; text = 'Du enthältst dich.'; }
    else if (w.jaNein) {
      const antwort = Object.fromEntries(w.kand.map((k) => [k.id, f.elements[k.id].value]).filter(([, v]) => v));
      if (Object.keys(antwort).length < w.kand.length) return nein('Bitte stimm über jede Person ab oder enthalte dich.');
      body = { antwort }; text = w.kand.map((k) => `${k.name}: ${antwort[k.id] === 'ja' ? 'Ja' : 'Nein'}`).join(', ');
    } else {
      const ids = [...f.querySelectorAll('[name="wahl"]:checked')].map((x) => x.value); if (!ids.length) return nein('Bitte kreuz jemanden an oder enthalte dich.');
      body = { wahl: ids }; text = `Deine Stimme: ${w.kand.filter((k) => ids.includes(k.id)).map((k) => k.name).join(', ')}`;
    }
    frage('Stimme abgeben?', `${text} Danach lässt sie sich nicht mehr ändern.`.replace(/([^.])( Danach)/, '$1.$2'), 'Jetzt abgeben', `wahlen/${w.nr}/stimme`, danach('Stimme abgegeben'), body);
  }
  return f;
}

// ---------- Auswertung ----------
function auswertung(w, danach) {
  const e = w.ergebnis;
  if (!e) return [h('div', { class: 'wa-urne' }, h('span', { class: 'kachel', style: { '--k': 'var(--yellow)' } }, icon('urne')), h('div', {}, h('strong', {}, w.status === 'abgebrochen' ? 'Die Wahl wurde abgebrochen' : 'Die Wahl endet ohne Ergebnis'), h('p', {}, w.grund)))];
  const sieger = e.reihen.filter((r) => r.gewaehlt), gleich = e.reihen.filter((r) => e.gleichstand.includes(r.id)), anteil = e.jaNein ? 'Ja-Anteil' : 'Anteil';
  const stimmen = (r) => (e.jaNein ? `${r.stimmen} Ja, ${r.nein} Nein` : zahl(r.stimmen, 'Stimme', 'Stimmen'));
  const wert = (n, name, einheit = '') => h('div', {}, h('dd', { 'data-hoch': n, 'data-einheit': einheit }, einheit ? kommaProzent(n) : String(n)), h('dt', {}, name));
  const out = [];
  if (sieger.length === 1) { const s = sieger[0]; out.push(h('div', { class: 'wa-sieger' }, gesicht(s), h('div', {}, h('p', {}, e.los ? 'Gewählt, durch das Los' : 'Gewählt'), h('h2', {}, s.name)), h('b', { 'data-hoch': s.prozent, 'data-einheit': '%' }, kommaProzent(s.prozent)))); }
  else if (sieger.length) out.push(h('div', { class: 'wa-sieger mehrere' }, h('p', {}, e.los ? 'Gewählt, bei Gleichstand durch das Los' : 'Gewählt'), h('ul', {}, sieger.map((s) => h('li', {}, gesicht(s), h('h2', {}, s.name))))));
  else if (!gleich.length) out.push(h('div', { class: 'wa-sieger keiner' }, h('div', {}, h('p', {}, 'Niemand gewählt'), h('h2', {}, 'Die Nein-Stimmen überwiegen'))));
  if (gleich.length) out.push(h('div', { class: 'wa-sieger keiner' }, h('div', {}, h('p', {}, 'Gleichstand'), h('h2', {}, `Stichwahl zwischen ${gleich.map((r) => r.name).join(' und ')}`)), w.stichwahl ? h('a', { class: 'btn', href: `/wahlen?nr=${w.stichwahl}` }, 'Zur Stichwahl') : null));
  out.push(h('section', { class: 'wa-balken', 'aria-labelledby': 't-stimmen' }, h('h2', { id: 't-stimmen' }, e.jaNein ? 'So viele sagten Ja' : 'So wurde gewählt'),
    h('ol', {}, e.reihen.map((r, i) => h('li', { class: r.gewaehlt ? 'an' : null, title: `${r.name}: ${stimmen(r)}, ${kommaProzent(r.prozent)}` }, gesicht(r), h('div', { class: 'wa-reihe' }, h('strong', {}, r.name, r.ich ? h('em', {}, 'du') : null), h('span', {}, stimmen(r)), h('b', { 'data-hoch': r.prozent, 'data-einheit': '%', 'data-n': e.reihen.length - 1 - i }, kommaProzent(r.prozent))),
      h('div', { class: 'wa-spur', 'aria-hidden': 'true' }, h('i', { style: { '--w': `${r.prozent}%`, '--n': e.reihen.length - 1 - i } }))))),
    h('details', {}, h('summary', {}, 'Als Tabelle'), h('div', { class: 'wa-tabelle' }, h('table', {}, h('thead', {}, h('tr', {}, ['Person', ...(e.jaNein ? ['Ja', 'Nein'] : ['Stimmen']), anteil].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, e.reihen.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.name), h('td', {}, String(r.stimmen)), e.jaNein ? h('td', {}, String(r.nein)) : null, h('td', {}, kommaProzent(r.prozent))))))))),
  h('dl', { class: 'wa-werte' }, e.beteiligung === null ? null : wert(e.beteiligung, 'Wahlbeteiligung', '%'), wert(e.abgegeben, `von ${e.berechtigt} haben gewählt`), wert(e.enthaltung, e.enthaltung === 1 ? 'Enthaltung' : 'Enthaltungen')));
  for (const r of sieger) {
    if (r.uebertragen) out.push(h('p', { class: 'wa-folge' }, icon('haken'), `${r.name} hat die Stelle am ${langerTag(r.uebertragen)} übernommen.`));
    else if (r.absehen) out.push(h('p', { class: 'wa-folge' }, icon('zu'), `Die Leitung überträgt die Stelle nicht an ${r.name}. Grund: ${r.absehen}`));
    else if (w.darf.uebertragen) out.push(h('div', { class: 'gb-entscheid wa-leitung' }, h('h3', {}, `Stelle an ${r.name} übertragen`), h('p', { class: 'muted' }, w.stelle ? `${r.name} bekommt auf Discord sofort die Rolle „${w.amt}“, der Bot gibt es in #team-updates bekannt.` : 'Bestätige, dass die Aufgabe übergeben ist.'), h('div', { class: 'gb-knoepfe' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => frage(`Stelle an ${r.name} übertragen?`, w.stelle ? `Die Rolle „${w.amt}“ wird sofort vergeben.` : '', 'Übertragen', `wahlen/${w.nr}/uebertragen`, danach('Stelle übertragen'), { kand: r.id }) }, 'Übertragen'),
      h('button', { class: 'btn', type: 'button', onclick: () => mitGrund('Stelle nicht übertragen', `Das geht nur aus wichtigem Grund. ${r.name} und alle anderen können ihn lesen.`, 'Nicht übertragen', `wahlen/${w.nr}/absehen`, { kand: r.id }, danach('Entscheidung gespeichert')) }, 'Nicht übertragen'))));
  }
  return out;
}
/** Zahlen laufen mit den Balken hoch, von hinten nach vorn. Am Ende steht immer der genaue Wert. */
function zaehleHoch() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now(), dauer = 900, liste = [...document.querySelectorAll('#w-detail [data-hoch]')].map((el) => ({ el, ende: Number(el.dataset.hoch), voll: el.textContent, ab: el.dataset.n ? Number(el.dataset.n) * 140 : 0, komma: !Number.isInteger(Number(el.dataset.hoch)) }));
  const bild = (t) => { let offen = false; for (const x of liste) { const p = Math.min(1, Math.max(0, (t - start - x.ab) / dauer)), q = 1 - (1 - p) ** 4; if (p < 1) offen = true; const n = x.ende * q; x.el.textContent = p >= 1 ? x.voll : x.el.dataset.einheit ? kommaProzent(x.komma ? n.toFixed(1) : Math.round(n)) : String(Math.round(n)); } if (offen) requestAnimationFrame(bild); };
  requestAnimationFrame(bild); setTimeout(() => { for (const x of liste) x.el.textContent = x.voll; }, 4000); // im Hintergrund-Tab steht requestAnimationFrame still
}

// ---------- Blätter ----------
async function schicke(form, path, body, danach) {
  const alarm = form.querySelector('.alert'), knoepfe = form.querySelectorAll('button'); alarm.hidden = true; for (const b of knoepfe) b.disabled = true;
  try { danach(await api(path, body)); } catch (e) { alarm.textContent = e.message; alarm.hidden = false; alarm.scrollIntoView({ block: 'nearest' }); }
  for (const b of knoepfe) b.disabled = false;
}
const alarmZeile = () => h('p', { class: 'alert', role: 'alert', hidden: true });
function frage(titel, text, knopf, path, danach, body = {}) {
  blatt(titel, text, h('form', { class: 'gb-frage', onsubmit: (e) => { e.preventDefault(); schicke(e.currentTarget, path, body, danach); } }, alarmZeile(), h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-primary', type: 'submit' }, knopf), h('button', { class: 'btn', type: 'button', onclick: () => $('#blatt').close() }, 'Zurück'))));
}
function mitGrund(titel, text, knopf, path, body, danach) {
  blatt(titel, text, h('form', { class: 'gb-frage', onsubmit: (e) => { e.preventDefault(); schicke(e.currentTarget, path, { ...body, grund: new FormData(e.currentTarget).get('grund') }, danach); } },
    h('label', { class: 'field' }, h('span', {}, 'Grund'), h('textarea', { name: 'grund', required: true, minlength: 10, maxlength: 500 })), alarmZeile(), h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-danger', type: 'submit' }, knopf))));
}
function stelleAuf(w, danach) {
  blatt(w.meine ? 'Vorstellung ändern' : 'Zur Wahl aufstellen', `${w.amt}. Deine Vorstellung lesen alle, die abstimmen.`, h('form', { class: 'gb-frage', onsubmit: (e) => { e.preventDefault(); schicke(e.currentTarget, `wahlen/${w.nr}/kandidatur`, { text: new FormData(e.currentTarget).get('text') }, danach(w.meine ? 'Vorstellung gespeichert' : 'Du stehst zur Wahl')); } },
    h('label', { class: 'field' }, h('span', {}, 'Warum du?'), h('small', {}, 'Was bringst du mit und was möchtest du anpacken? 30 bis 1500 Zeichen.'), h('textarea', { name: 'text', required: true, minlength: 30, maxlength: 1500 }, w.meine?.text ?? '')), alarmZeile(), h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-primary', type: 'submit' }, w.meine ? 'Speichern' : 'Kandidieren'))));
}
function schreibeAus() {
  const auswahl = (name, titel, werte, hilfe) => h('label', { class: 'field' }, h('span', {}, titel), hilfe ? h('small', {}, hilfe) : null, h('select', { name }, werte.map(([v, t, an]) => h('option', { value: v, selected: an }, t))));
  const wer = [['team', 'Nur das Team', true], ['alle', 'Alle auf dem Server']], dauer = (n) => [1, 2, 3, 5, 7, 10, 14, 21].map((t) => [t, t === 1 ? '1 Tag' : `${t} Tage`, t === n]);
  const amt = h('label', { class: 'field' }, h('span', {}, 'Worum geht es?'), h('input', { name: 'amt', maxlength: 60, autocomplete: 'off', placeholder: 'Zum Beispiel Community-Sprecher' }));
  const f = h('form', { class: 'gb-frage', onsubmit: (e) => { e.preventDefault(); schicke(f, 'wahlen', Object.fromEntries(new FormData(f)), (w) => { $('#blatt').close(); melde('Wahl ausgeschrieben'); gehe(`/wahlen?nr=${w.nr}`); }); } },
    auswahl('stelle', 'Freie Stelle', [...wahlen.stellen.map((s, i) => [s.key, s.name, i === 0]), ['', 'Etwas anderes, ohne Rolle']], 'Nach der Wahl überträgst du die Rolle mit einem Klick.'), amt,
    h('label', { class: 'field' }, h('span', {}, 'Aufgabe'), h('small', {}, 'Was gehört dazu und was sollte man mitbringen?'), h('textarea', { name: 'text', required: true, minlength: 10, maxlength: 1500 })),
    h('div', { class: 'gb-zwei' }, auswahl('kandidieren', 'Kandidieren darf', wer), auswahl('waehler', 'Wählen darf', wer), auswahl('kandTage', 'Zeit für Kandidaturen', dauer(5)), auswahl('wahlTage', 'Zeit zum Abstimmen', dauer(3))),
    auswahl('plaetze', 'Plätze', [1, 2, 3, 4, 5].map((n) => [n, String(n), n === 1])), alarmZeile(), h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Wahl ausschreiben')));
  const passe = () => { amt.hidden = !!f.stelle.value; f.amt.required = !f.stelle.value; }; f.stelle.addEventListener('change', passe); passe();
  blatt('Wahl ausschreiben', 'Der Bot kündigt sie sofort auf Discord an. Zwischenstände sieht bis zum Ende niemand, auch du nicht.', f);
}
