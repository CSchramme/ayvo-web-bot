// HTML-Mails im Ayvo-Look (Newsletter, Bestätigung). E-Mail-Programme kennen kein modernes CSS: Tabellen, Inline-Styles, dunkle Fläche mit Rückfall-Farben.
// Der Text kommt als einfaches Markdown: "# Überschrift", "## Zwischentitel", "- Liste", "**fett**", "[Text](https://…)" als Link,
// eine Zeile nur mit "[Text](https://…)" wird zum Knopf. Alles andere wird als Text ausgegeben (HTML darin wird entschärft).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SAFE = /^https?:\/\/[^\s"'<>]+$/i;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const C = { bg: '#050507', card: '#0d0e12', edge: '#23242b', text: '#c9ccd2', head: '#f8f9fc', mute: '#7f858d', link: '#e6e8ee' };

const inline = (s) => esc(s)
  .replace(/\*\*([^*]+)\*\*/g, `<strong style="color:${C.head};font-weight:600">$1</strong>`)
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, t, u) => (SAFE.test(u.replace(/&amp;/g, '&')) ? `<a href="${u}" style="color:${C.link};text-decoration:underline">${t}</a>` : t));

const button = (label, url) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px"><tr><td bgcolor="#f2f3f6" style="border-radius:999px;background:linear-gradient(155deg,#ffffff,#dfe3ea)"><a href="${url}" style="display:inline-block;padding:15px 30px;font:600 16px/1 ${FONT};color:#090a0e;text-decoration:none;border-radius:999px">${esc(label)}</a></td></tr></table>`;

/** Markdown-Text -> HTML-Bausteine für den Mailkörper. Zeilen ohne Leerzeile dazwischen bleiben ein Absatz (mit Zeilenumbruch). */
export function body(text) {
  const out = []; let list = [], buf = [];
  const para = () => { if (buf.length) { out.push(`<p style="margin:0 0 18px;font:400 16px/1.65 ${FONT};color:${C.text}">${buf.map(inline).join('<br>')}</p>`); buf = []; } };
  const flush = () => { para(); if (list.length) { out.push(`<ul style="margin:0 0 18px;padding-left:22px;color:${C.text};font:400 16px/1.65 ${FONT}">${list.map((l) => `<li style="margin:0 0 6px">${inline(l)}</li>`).join('')}</ul>`); list = []; } };
  for (const line of String(text).replace(/\r/g, '').split('\n')) {
    const l = line.trim();
    if (!l) { flush(); continue; }
    if (l.startsWith('- ')) { para(); list.push(l.slice(2)); continue; }
    const btn = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(l);
    if (btn && SAFE.test(btn[2])) { flush(); out.push(button(btn[1], esc(btn[2]))); }
    else if (l.startsWith('## ')) { flush(); out.push(`<h2 style="margin:26px 0 8px;font:600 19px/1.3 ${FONT};color:${C.head}">${inline(l.slice(3))}</h2>`); }
    else if (l.startsWith('# ')) { flush(); out.push(`<h2 style="margin:26px 0 8px;font:650 22px/1.25 ${FONT};color:${C.head}">${inline(l.slice(2))}</h2>`); }
    else { if (list.length) flush(); buf.push(l); }
  }
  flush();
  return out.join('');
}

/**
 * Komplette HTML-Mail. opts: { title (große Überschrift), text (Markdown), preheader, site (https://ayvo-home.eu), unsubscribe (Link oder ''),
 * reason (Satz, warum man die Mail bekommt) }.
 */
export const plainBody = (text) => String(text).replace(/\r/g, '').split(/\n{2,}/).map((p) => `<p style="margin:0 0 18px;font:400 16px/1.65 ${FONT};color:${C.text}">${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');

export function render({ title, text, bodyHtml = '', preheader = '', site, unsubscribe = '', reason = '' }) {
  const logo = `${site}/logo.png`;
  const foot = [
    reason && `<p style="margin:0 0 10px">${esc(reason)}${unsubscribe ? ` <a href="${esc(unsubscribe)}" style="color:${C.mute};text-decoration:underline">Abmelden</a>` : ''}</p>`,
    `<p style="margin:0"><a href="${esc(site)}" style="color:${C.mute};text-decoration:none">ayvo-home.eu</a> &nbsp;·&nbsp; <a href="${esc(site)}/impressum" style="color:${C.mute};text-decoration:none">Impressum</a> &nbsp;·&nbsp; <a href="${esc(site)}/datenschutz" style="color:${C.mute};text-decoration:none">Datenschutz</a></p>`,
  ].filter(Boolean).join('');
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg}">${esc(preheader)}${'&nbsp;&zwnj;'.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background:${C.bg}"><tr><td align="center" style="padding:32px 14px 40px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
<tr><td style="padding:0 6px 22px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:12px"><img src="${esc(logo)}" width="34" alt="" style="display:block;border:0;height:auto"></td>
<td style="font:400 16px/1 ${FONT};letter-spacing:0.34em;color:${C.head}">AYVO</td></tr></table></td></tr>
<tr><td bgcolor="${C.card}" style="background:${C.card};border:1px solid ${C.edge};border-radius:24px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="3" bgcolor="#5b7be0" style="height:3px;font-size:0;line-height:0;background:linear-gradient(90deg,#3c64dc,#8a5ae6)">&nbsp;</td></tr>
<tr><td style="padding:36px 34px 30px">
<h1 style="margin:0 0 22px;font:650 28px/1.2 ${FONT};letter-spacing:-0.02em;color:${C.head}">${esc(title)}</h1>
${bodyHtml || body(text)}
</td></tr></table></td></tr>
<tr><td style="padding:22px 8px 0;font:400 12.5px/1.6 ${FONT};color:${C.mute};text-align:center">${foot}</td></tr>
</table></td></tr></table></body></html>`;
}
