'use strict';
// Ayvo Gesetz: ausgefüllte Formulare einreichen und entscheiden, Strafen aussprechen. Helfer kommen aus gesetz.js und wahlen.js.
let faelle = null, datei = null;
const FARBE = { neu: 'offen', bearbeitung: 'blau', rueckfrage: 'offen', stattgegeben: 'genehmigt', erledigt: 'genehmigt', abgelehnt: 'abgelehnt' };
const fchip = (f) => h('span', { class: 'gb-chip', 'data-s': FARBE[f.status] ?? null }, f.status === 'rueckfrage' && !f.meiner ? 'Rückfrage' : faelle.status[f.status]);
const fgroesse = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`).replace('.', ',');
const fzeile = (f) => h('li', {}, h('button', { class: 'gb-zeile', type: 'button', onclick: () => oeffneFall(f.nr) }, bild(f), h('span', {}, h('strong', {}, f.titel), h('small', {}, `${f.meiner ? '' : `${f.name}, `}Fall ${f.az}, ${tag(f.at)}${f.vertraulich ? ', vertraulich' : ''}${f.eilt ? ', könnte eilig sein' : ''}`)), fchip(f)));
async function ladeFaelle() {
  faelle = await api('faelle');
  const offen = (f) => ['neu', 'bearbeitung', 'rueckfrage'].includes(f.status);
  for (const [id, list] of [['f-amt', faelle.faelle.filter((f) => f.entscheiden).sort((a, b) => b.eilt - a.eilt || a.nr - b.nr)], ['f-meine', faelle.faelle.filter((f) => f.meiner)], ['f-alt', faelle.faelle.filter((f) => !f.meiner && !offen(f))]]) { $(`#${id}`).hidden = !list.length; $(`#${id} ul`).replaceChildren(...list.map(fzeile)); }
  const n = faelle.faelle.filter((f) => f.entscheiden).length; $('#f-amt h2').textContent = `Wartet auf eine Entscheidung (${n})`;
}

// ---------- Einreichen ----------
function maleDatei() {
  $('#e-datei').hidden = !datei; $('#e-wahl').hidden = !!datei; $('#e-senden').disabled = !datei;
  if (datei) $('#e-datei').replaceChildren(h('span', { class: 'kachel', style: { '--k': 'var(--green)' } }, icon('formular')), h('span', {}, h('strong', {}, datei.name), h('small', {}, fgroesse(datei.size))), h('button', { class: 'zu', type: 'button', 'aria-label': 'Andere Datei wählen', onclick: () => { datei = null; $('#e-input').value = ''; maleDatei(); $('#e-input').focus(); } }, icon('zu')));
}
function nimm(f) {
  const alarm = $('#e-alarm'); alarm.hidden = true; if (!f) return;
  const nein = !/\.(pdf|png|jpe?g)$/i.test(f.name) ? 'Bitte nimm eine PDF, oder ein Foto als JPG oder PNG.' : f.size > (faelle?.maxMb ?? 10) * 1024 ** 2 ? `Die Datei ist zu groß, höchstens ${faelle?.maxMb ?? 10} MB.` : '';
  if (nein) { alarm.textContent = nein; alarm.hidden = false; return; }
  datei = f; maleDatei();
}
/** Datei hochladen, mit Fortschritt. kopf: zusätzliche Angaben für den Server. */
function lade_hoch(url, inhalt, kopf, fortschritt) {
  return new Promise((ok, nein) => {
    const x = new XMLHttpRequest(); x.open('POST', url); for (const [k, v] of Object.entries(kopf)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => fortschritt?.(e.loaded);
    x.onload = () => { let out = {}; try { out = JSON.parse(x.responseText); } catch { /* keine lesbare Antwort */ } x.status < 300 ? ok(out) : nein(Object.assign(new Error(out.error || 'Das hat nicht geklappt. Bitte versuch es noch einmal.'), out, { status: x.status })); };
    x.onerror = () => nein(Object.assign(new Error('Keine Verbindung zum Server. Bitte versuch es noch einmal.'), { status: 0 })); x.send(inhalt);
  });
}
async function reiche(kiVertraulich) {
  const alarm = $('#e-alarm'), knopf = $('#e-senden'), balken = $('#e-balken'); alarm.hidden = true; if (!datei) return;
  knopf.disabled = true; balken.hidden = false; balken.value = 0;
  try {
    const r = await lade_hoch('/api/faelle', datei, { 'Content-Type': 'application/octet-stream', 'X-Datei': encodeURIComponent(datei.name), 'X-KI': $('#e-ki').checked ? 'ja' : 'nein', ...(kiVertraulich ? { 'X-KI-Vertraulich': kiVertraulich } : {}), ...($('#e-form').value ? { 'X-Formular': $('#e-form').value } : {}) }, (n) => { balken.value = n / datei.size; });
    datei = null; $('#e-input').value = ''; $('#e-form').value = ''; maleDatei(); await ladeFaelle();
    if (r.antrag) { melde(`Daraus ist Antrag ${r.az} geworden`); gehe(`/antraege?nr=${r.antrag}`); } else { melde(`Eingereicht, Fall ${r.az}`); zeigeFall(r); }
  } catch (e) {
    if (e.frage === 'ki') blatt('Darf Ayvo AI mitlesen?', 'Dieses Formular ist vertraulich. Ayvo AI kann es für die Leitung zusammenfassen und den passenden Paragraphen nennen. Entscheiden tut immer ein Mensch.', h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { $('#blatt').close(); reiche('nein'); } }, 'Ohne Ayvo AI einreichen'), h('button', { class: 'btn', type: 'button', onclick: () => { $('#blatt').close(); reiche('ja'); } }, 'Ayvo AI darf mitlesen')));
    else { alarm.textContent = e.message; alarm.hidden = false; if (e.formulare) $('#e-form').focus(); }
  }
  balken.hidden = true; knopf.disabled = !datei;
}

// ---------- Ein Fall ----------
async function oeffneFall(nr) { try { zeigeFall(await api(`faelle/${Number(nr)}`)); } catch (e) { fehler(e.message); } }
function zeigeFall(f) {
  const danach = (t) => (r) => { melde(t); zeigeFall(r); ladeFaelle().catch(() => {}); }, original = `/api/faelle/${f.nr}/original`, p = f.pruefung;
  const pruefung = p ? h('section', { class: 'fa-ki' }, h('h3', {}, icon('funke'), 'Vorprüfung durch Ayvo AI'), p.eilt ? h('p', { class: 'fa-eilt' }, 'Könnte eilig sein') : null, h('p', {}, p.zusammenfassung), p.paragraf ? h('p', {}, h('a', { href: `/gesetzbuch#p-${p.paragraf.match(/\d+/)[0]}` }, p.paragraf), p.warum ? `. ${p.warum}` : '') : null, p.fehlt.length ? h('div', {}, h('p', {}, 'Dazu fehlt noch etwas:'), h('ul', {}, p.fehlt.map((x) => h('li', {}, x)))) : null, h('small', {}, 'Nur ein Vorschlag. Lies vor der Entscheidung das Original.'))
    : f.hinweise && f.ki === 'wartet' ? h('p', { class: 'muted' }, 'Ayvo AI liest das Formular gerade. Öffne den Fall in einer Minute noch einmal.') : null;
  const blattteil = [h('div', { class: 'gb-knoepfe' }, fchip(f)), pruefung, f.hinweise?.length ? h('ul', { class: 'fa-hinweise' }, f.hinweise.map((x) => h('li', {}, x))) : null,
    h('section', { class: 'fa-original' }, h('h3', {}, 'Original'), f.datei.typ === 'pdf' ? null : h('a', { href: original, target: '_blank', rel: 'noopener' }, h('img', { src: original, alt: `Eingereichtes Formular ${f.datei.name}`, loading: 'lazy' })), h('div', { class: 'gb-knoepfe' }, h('a', { class: 'btn', href: original, target: '_blank', rel: 'noopener' }, icon('auge'), 'Original ansehen'), h('a', { class: 'btn', href: original, download: f.datei.name }, icon('pdf'), 'Herunterladen')), h('small', { title: `SHA-256: ${f.datei.hash}` }, `${f.datei.name}, ${fgroesse(f.datei.size)}, unverändert wie hochgeladen`)),
    f.felder.some(([, w]) => w) ? h('details', { class: 'gb-gruppe fa-felder', open: true }, h('summary', {}, 'Ausgefüllte Angaben'), h('dl', { class: 'gb-daten' }, f.felder.filter(([, w]) => w).map(([k, w]) => h('div', {}, h('dt', {}, k), h('dd', {}, w))))) : null,
    f.bescheid ? h('section', { class: 'fa-bescheid', 'data-s': FARBE[f.status] ?? null }, h('h3', {}, `${faelle.status[f.status]}, ${f.von}`), h('p', {}, f.bescheid), f.folge ? h('p', {}, f.folge) : null) : null,
    f.darf.entscheiden ? entscheide(f, danach) : null, f.darf.antworten ? antwort(f, danach) : null,
    h('ol', { class: 'fa-verlauf' }, f.verlauf.map((v) => h('li', {}, h('b', {}, v.was), h('small', {}, `${v.wer}, ${new Date(v.at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`), v.text && v.text !== f.bescheid ? h('p', {}, v.text) : null))),
    f.darf.zurueck ? h('form', { onsubmit: (e) => { e.preventDefault(); schicke(e.currentTarget, `faelle/${f.nr}/zurueck`, {}, danach('Zurückgenommen')); } }, alarmZeile(), h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-danger', type: 'submit' }, 'Fall zurücknehmen'))) : null];
  blatt(f.titel, `Fall ${f.az}${f.meiner ? '' : `, von ${f.name} (@${f.tag})${f.rolle ? `, ${f.rolle}` : ''}`}${f.vertraulich ? ', vertraulich' : ''}`, ...blattteil);
}
const antwort = (f, danach) => h('form', { class: 'gb-entscheid', onsubmit: (e) => { e.preventDefault(); schicke(e.currentTarget, `faelle/${f.nr}/antwort`, { text: new FormData(e.currentTarget).get('text') }, danach('Antwort gesendet')); } }, h('h3', {}, 'Deine Antwort'), h('p', { class: 'fa-frage' }, f.verlauf.findLast((v) => v.was === 'Rückfrage')?.text ?? ''), h('label', { class: 'field' }, h('span', { class: 'gb-nur-vorlesen' }, 'Antwort'), h('textarea', { name: 'text', required: true, maxlength: 2000 })), alarmZeile(), h('div', { class: 'gb-knoepfe' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Antworten')));
function entscheide(f, danach) {
  const knopf = (was, name, klasse = '') => h('button', { class: `btn ${klasse}`, type: 'submit', value: was }, name), texte = { uebernehmen: 'Fall übernommen', rueckfrage: 'Rückfrage gesendet', stattgegeben: 'Stattgegeben', abgelehnt: 'Abgelehnt', erledigt: 'Erledigt' };
  const extra = f.form === 1 && f.verwarnungen?.length ? h('label', { class: 'field' }, h('span', {}, 'Bei Stattgabe diese Verwarnung aufheben'), h('select', { name: 'akte' }, h('option', { value: '' }, 'Keine'), f.verwarnungen.map((w) => h('option', { value: w.akte }, `Akte ${w.akte}: ${(w.paragraf ?? w.grund).slice(0, 60)}, ${tag(w.at)}`))))
    : f.form === 3 && f.darf.verwarnen ? h('div', { class: 'gb-zwei' }, h('label', { class: 'field' }, h('span', {}, 'Bei Stattgabe verwarnen'), h('input', { name: 'person', autocomplete: 'off', placeholder: 'Discord-Name oder ID, leer: niemand', value: /^@?[\w.]{2,32}$/.test(f.gemeldet ?? '') ? f.gemeldet : null })), h('label', { class: 'field' }, h('span', {}, 'Paragraph'), h('select', { name: 'par' }, f.paragrafen.map((x) => h('option', { value: x.value, selected: x.value === f.pruefung?.key }, x.name))))) : null;
  return h('form', { class: 'gb-entscheid', onsubmit: (e) => { e.preventDefault(); const was = e.submitter?.value ?? 'rueckfrage', d = Object.fromEntries(new FormData(e.currentTarget)); schicke(e.currentTarget, `faelle/${f.nr}/${was}`, d, danach(texte[was])); } }, h('h3', {}, 'Entscheidung'),
    h('label', { class: 'field' }, h('span', {}, 'Begründung oder Rückfrage'), h('small', {}, 'Die Person bekommt den Text als Direktnachricht.'), h('textarea', { name: 'text', maxlength: 1500 })), extra, alarmZeile(),
    h('div', { class: 'gb-knoepfe' }, f.form === 4 ? knopf('erledigt', 'Erledigt', 'btn-primary') : knopf('stattgegeben', 'Stattgeben', 'btn-primary'), knopf('abgelehnt', 'Ablehnen', 'btn-danger'), knopf('rueckfrage', 'Rückfrage stellen'), f.status === 'neu' ? knopf('uebernehmen', 'Übernehmen') : null));
}

// ---------- Strafe aussprechen ----------
async function strafeBlatt(vor = null) {
  let d; try { d = await api('strafen/aussprechen'); } catch (e) { melde(e.message); return; }
  let wer = vor ? d.personen.find((p) => p.id === vor) ?? null : null;
  const feld = h('div', { class: 'field st-wer' }), dauer = h('fieldset', { class: 'field' }, h('legend', {}, 'Dauer'), h('div', { class: 'st-arten' }, d.dauer.map((x, i) => h('label', {}, h('input', { type: 'radio', name: 'minuten', value: x.min, checked: i === 1 }), h('span', {}, x.name)))));
  const loeschen = h('label', { class: 'field' }, h('span', {}, 'Nachrichten mitlöschen'), h('select', { name: 'loeschen' }, [['0', 'Nein'], ['1', 'Vom letzten Tag'], ['3', 'Der letzten 3 Tage'], ['7', 'Der letzten 7 Tage']].map(([v, t]) => h('option', { value: v }, t))));
  const par = h('select', { name: 'par', required: true }), knopf = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Aussprechen'), folge = h('p', { class: 'muted st-folge' });
  const f = h('form', { class: 'gb-frage', onsubmit: (e) => { e.preventDefault(); const b = Object.fromEntries(new FormData(f)); schicke(f, 'strafen/aussprechen', { ...b, person: wer?.id, minuten: Number(b.minuten) }, (r) => { $('#blatt').close(); melde(r.text); zeige(false); }); } },
    feld, h('fieldset', { class: 'field' }, h('legend', {}, 'Maßnahme'), h('div', { class: 'st-arten' }, d.arten.map((a, i) => h('label', { 'data-art': a.key }, h('input', { type: 'radio', name: 'art', value: a.key, checked: i === 0 }), h('span', {}, a.name))))), dauer, loeschen,
    h('label', { class: 'field' }, h('span', {}, 'Verstoß gegen'), par), h('label', { class: 'field' }, h('span', {}, 'Grund'), h('small', {}, 'Steht in der Nachricht an die Person und in der Akte.'), h('textarea', { name: 'grund', required: true, minlength: 3, maxlength: 300 })),
    h('label', { class: 'field' }, h('span', {}, 'Beweis'), h('small', {}, 'Freiwillig: Link zur Nachricht oder Text. Sehen nur Moderation und Leitung.'), h('input', { name: 'beweis', maxlength: 1000, autocomplete: 'off' })), folge, alarmZeile(), h('div', { class: 'gb-knoepfe' }, knopf));
  const passe = () => {
    const art = f.elements.art.value; dauer.hidden = art !== 'timeout'; loeschen.hidden = art !== 'bann';
    const teamOption = f.querySelector('[data-art="team"]'); if (teamOption) { teamOption.hidden = !!wer && !wer.team; if (teamOption.hidden && art === 'team') { f.elements.art.value = d.arten[0].key; return passe(); } }
    const alt = par.value; par.replaceChildren(h('option', { value: '' }, 'Bitte wählen'), ...(wer?.team ? d.team : d.alle).map((x) => h('option', { value: x.value }, x.name))); par.value = alt; if (par.selectedIndex < 0) par.value = '';
    knopf.disabled = !wer; knopf.textContent = `${d.arten.find((a) => a.key === art)?.name ?? 'Strafe'} aussprechen`;
    folge.textContent = { verwarnung: 'Ab drei gültigen Verwarnungen folgt automatisch ein Timeout.', timeout: 'Die Person kann in dieser Zeit nicht schreiben und nicht sprechen.', kick: 'Die Person kann mit einer Einladung zurückkommen.', bann: 'Dauerhaft, bis jemand den Bann aufhebt.', team: 'Die dritte Team-Verwarnung entfernt sofort alle Team-Rollen.' }[art];
  };
  const maleWer = () => {
    if (wer) feld.replaceChildren(h('span', {}, 'Person'), h('div', { class: 'st-person' }, bild(wer), h('span', {}, h('strong', {}, wer.name), h('small', {}, `@${wer.tag}${wer.team ? ', im Team' : ''}`)), h('button', { class: 'zu', type: 'button', 'aria-label': 'Andere Person wählen', onclick: () => { wer = null; maleWer(); passe(); feld.querySelector('input').focus(); } }, icon('zu'))));
    else {
      const liste = h('ul', { class: 'gb-personen' }), suche = h('input', { type: 'search', placeholder: 'Discord-Name oder ID', autocomplete: 'off', 'aria-label': 'Person suchen', oninput: () => { const w = ordne(suche.value.trim()).replace(/^@/, ''); liste.replaceChildren(...(w ? d.personen.filter((p) => ordne(`${p.name} ${p.tag} ${p.id}`).includes(w)).slice(0, 6) : []).map((p) => h('li', {}, h('button', { type: 'button', onclick: () => { wer = p; maleWer(); passe(); } }, bild(p), p.name)))); } });
      feld.replaceChildren(h('span', {}, 'Person'), suche, liste);
    }
  };
  f.addEventListener('change', passe); maleWer(); passe();
  blatt('Strafe aussprechen', 'Die Person bekommt Paragraph und Grund als Direktnachricht. Jede Strafe bekommt eine Aktennummer.', f);
}
const aufheben = (p, x) => mitGrund(`${x.art} aufheben`, `${p.name}, Akte ${x.akte}.`, 'Aufheben', 'strafen/aufheben', { person: p.id, art: x.schluessel }, (r) => { $('#blatt').close(); melde(r.text); ladeRegister(); });
