// Texte der öffentlichen Seiten (ayvo-home.eu) im Browser ändern, ohne Deploy. Die Vorlage bleibt die HTML-Datei in web/:
// Hier wird nur gespeichert, welcher Textblock durch welchen ersetzt wird. Ändert sich die Vorlage, greift die alte Ersetzung nicht mehr.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { save, state } from './ui.js';

state.siteTexts ??= {}; // Seite -> { Schlüssel: neues HTML }
state.siteNotice ??= { on: false, text: '', link: '' };

export const PAGES = {
  landing: { name: 'Startseite', path: '/', area: 'texts' },
  warteliste: { name: 'Warteliste', path: '/warteliste', area: 'texts' },
  support: { name: 'Support', path: '/support', area: 'texts' },
  impressum: { name: 'Impressum', path: '/impressum', area: 'legal' },
  datenschutz: { name: 'Datenschutz', path: '/datenschutz', area: 'legal' },
  agb: { name: 'AGB', path: '/agb', area: 'legal' },
  partner: { name: 'Partner-Seite', path: '/', area: 'partner' }, // eigene Domain partner.<domain>
};
const KIND = { h1: 'Überschrift', h2: 'Überschrift', h3: 'Zwischentitel', h4: 'Zwischentitel', p: 'Text', li: 'Listenpunkt', a: 'Knopf', summary: 'Frage' };
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const unesc = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[n]);

/** Nur Auszeichnungen, die der Editor verlustfrei zurückschreiben kann. Alles andere (Icons, bewegliche Teile) bleibt in der Vorlage. */
const simple = (html) => !/<(?!\/?(?:strong|b)>|br\s*\/?>|\/a>|a href="[^"]*">)/i.test(html);
const toText = (html) => unesc(html.trim().replace(/\s*\n\s*/g, ' ').replace(/<br\s*\/?>\s*/gi, '\n').replace(/<\/?(?:strong|b)>/gi, '**').replace(/<a href="([^"]*)">([\s\S]*?)<\/a>/gi, '[$2]($1)'));
const LINK = /^(https:\/\/|mailto:|\/(?!\/)|#|%[A-Z]+%)[^\s"'<>\\]*$/;
/** Eingabe -> HTML. Alles wird maskiert, danach nur **fett**, [Text](Adresse) und Zeilenumbrüche. Adressen mit unerlaubtem Schema bleiben Text. */
export const toHtml = (text) => esc(String(text).replace(/\r/g, '').trim())
  .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (all, t, u) => (LINK.test(unesc(u)) ? `<a href="${u}">${t}</a>` : all))
  .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>\n');

/** Textblöcke einer Seite: [{ key, tag, from, n }]. n: wievielte Stelle mit genau diesem Inhalt. */
export function blocks(html) {
  const start = html.indexOf('<main'), end = html.indexOf('</main>'), out = [];
  const re = /<(h1|h2|h3|h4|p|li|a|summary)((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/g;
  re.lastIndex = Math.max(0, start);
  for (let m; (m = re.exec(html)) && m.index < end;) {
    const [, tag, attrs, from] = m;
    if (!simple(from)) { re.lastIndex = m.index + tag.length + attrs.length + 2; continue; } // hinein: innen kann ein einfacher Block liegen
    if (/\sdata-|class="(?:dash|room|scene)/.test(attrs) || (tag === 'a' && !/class="[^"]*\bbtn\b/.test(attrs)) || !toText(from)) continue;
    const needle = `>${from}</${tag}>`, n = html.slice(start, m.index).split(needle).length; // so zählt auch apply() und der Container der Website
    out.push({ key: createHash('sha256').update(`${tag}:${from}:${n}`).digest('hex').slice(0, 16), tag, from, n });
  }
  return out;
}
/** Ersetzungen in eine Seite einsetzen (vor den Platzhaltern %EMAIL% usw.). */
export function apply(html, page) {
  const own = state.siteTexts[page];
  if (!own || !Object.keys(own).length) return html;
  for (const b of blocks(html).filter((x) => own[x.key]).reverse()) {
    const needle = `>${b.from}</${b.tag}>`;
    let at = html.indexOf('<main'); // n-te Stelle ab <main>, wie in blocks()
    for (let i = 0; i < b.n; i++) at = html.indexOf(needle, at + 1);
    if (at > 0) html = `${html.slice(0, at)}>${own[b.key]}</${b.tag}>${html.slice(at + needle.length)}`;
  }
  return html;
}
const source = async (page) => (await readFile(new URL(`../web/${page}.html`, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
export async function pageView(page) {
  const own = state.siteTexts[page] ?? {};
  return blocks(await source(page)).map((b) => ({ key: b.key, kind: KIND[b.tag], text: toText(own[b.key] ?? b.from), changed: !!own[b.key], long: b.from.length > 90 }));
}
export async function setText(page, key, text) {
  const b = blocks(await source(page)).find((x) => x.key === key);
  if (!b) return 'Diesen Text gibt es nicht mehr. Bitte neu laden.';
  if (text === null) delete state.siteTexts[page]?.[key];
  else {
    const t = String(text ?? '').trim();
    if (!t || t.length > 6000) return 'Der Text braucht 1 bis 6000 Zeichen.';
    const html = toHtml(t);
    if (toText(html) === toText(b.from)) delete state.siteTexts[page]?.[key]; else (state.siteTexts[page] ??= {})[key] = html;
  }
  save();
  return null;
}

export const notice = () => state.siteNotice;
export const linkOk = (l) => /^(https:\/\/|\/(?!\/))[^\s"'<>\\]*$/.test(l);
export function setNotice({ on, text, link }) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim(), l = String(link ?? '').trim();
  if (t.length > 160 || (on && !t)) return 'Die Hinweisleiste braucht 1 bis 160 Zeichen.';
  if (l && !linkOk(l)) return 'Der Link beginnt mit https:// oder /.';
  state.siteNotice = { on: !!on, text: t, link: l };
  save();
  return null;
}
export const noticeOf = (n) => (!n.on ? '' : n.link ? `<a class="hinweis" href="${esc(n.link)}">${esc(n.text)}</a>` : `<p class="hinweis">${esc(n.text)}</p>`);
export const noticeHtml = () => noticeOf(state.siteNotice);

/** Fertige Seiten für die Container von ayvo-home.eu und partner.<domain>: nur Seiten mit Änderungen, als Liste „Stelle -> neues HTML“. Alles davon ist ohnehin öffentlich. */
export async function publicTexts(partner = false) {
  const pages = {};
  for (const page of Object.keys(PAGES).filter((p) => (p === 'partner') === partner)) {
    const own = state.siteTexts[page] ?? {};
    if (Object.keys(own).length) pages[`${page}.html`] = blocks(await source(page)).filter((b) => own[b.key]).map((b) => ({ tag: b.tag, from: b.from, n: b.n, to: own[b.key] }));
  }
  return pages;
}
