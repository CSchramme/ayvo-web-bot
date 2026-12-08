// Erzeugt alle Grafiken (Emojis, Bot-Banner, Avatar, Panel-Header) aus logo.png + SVG.
// Aufruf: npm run assets
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const out = (p) => new URL(`assets/${p}`, root);
mkdirSync(out('emojis/'), { recursive: true });
mkdirSync(out('headers/'), { recursive: true });

const LOGO = `data:image/png;base64,${readFileSync(new URL('logo.png', root)).toString('base64')}`;
// Lage der Bildmarke in logo.png (1254x1254), einmal ausgemessen.
const MARK = { x: 368, y: 375, w: 518, h: 461, img: 1254 };

const render = (svg, file) =>
  writeFileSync(out(file), new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng());

// Chrom-Verlauf wie im Logo: hell oben links, dunkle Falte, hell unten rechts.
const chrome = (id, x1, y1, x2, y2) => `
  <linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".42" stop-color="#D4D7DC"/>
    <stop offset=".58" stop-color="#7F858D"/><stop offset="1" stop-color="#EEF0F2"/>
  </linearGradient>`;

// Bildmarke als Luminanz-Maske: Schwarz wird transparent, die Chrom-Schattierung bleibt.
function mark(id, x, y, h) {
  const s = h / MARK.h;
  return {
    def: `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="99999" height="99999">
      <image href="${LOGO}" x="${x - MARK.x * s}" y="${y - MARK.y * s}" width="${MARK.img * s}" height="${MARK.img * s}"/></mask>`,
    use: () => `<rect x="${x}" y="${y}" width="${MARK.w * s}" height="${h}" fill="#fff" mask="url(#${id})"/>`,
  };
}

// ---------- Emojis: dunkle Kachel + Chrom-Linien-Icon (24er Raster) ----------
// Icon-Pfade basieren auf Lucide (ISC-Lizenz), angepasst.
const C = (r = 10) => `<circle cx="12" cy="12" r="${r}"/>`;
const ICONS = {
  neu: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4M22 5h-4"/>',
  verbessert: '<path d="M22 7l-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  behoben: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
  entfernt: `${C()}<path d="M8 12h8"/>`,
  geaendert: '<path d="M8 3L4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4"/>',
  bug: '<path d="M8 2l1.88 1.88M14.12 3.88L16 2M9 7.13v-1a3 3 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
  update: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  ankuendigung: '<path d="M3 11l18-5v12L3 14z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  info: `${C()}<path d="M12 16v-4M12 8h.01"/>`,
  warnung: '<path d="M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  erfolg: `${C()}<path d="M9 12l2 2 4-4"/>`,
  fehler: `${C()}<path d="M15 9l-6 6M9 9l6 6"/>`,
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  support: '<path d="M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z"/><path d="M21 16v2a4 4 0 0 1-4 4h-5"/>',
  regeln: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  sicherheit: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M9 12l2 2 4-4"/>',
  beta: '<path d="M10 2v7.53a2 2 0 0 1-.21.9L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.07-10.13a2 2 0 0 1-.21-.9V2M8.5 2h7M7 16h10"/>',
  version: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><path d="M7.5 7.5h.01"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  kalender: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  bald: `${C()}<path d="M12 6v6l4 2"/>`,
  pfeil: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  dafuer: '<path d="M7 10v12"/><path d="M15 5.88L14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88z"/>',
  dagegen: '<path d="M17 14V2"/><path d="M9 18.12L10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88z"/>',
  community: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  status: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  licht: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>',
  wlan: '<path d="M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.86a10 10 0 0 1 14 0M8.5 16.43a5 5 0 0 1 7 0"/>',
  display: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  chip: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>',
  mikrofon: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  einstellungen: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  temperatur: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z"/>',
  schloss: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  automation: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
};

const tile = (inner, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>${defs}
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E2024"/><stop offset="1" stop-color="#060607"/></linearGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#fff" stop-opacity=".22"/></linearGradient>
  </defs>
  <rect x="3" y="3" width="122" height="122" rx="30" fill="url(#bg)"/>
  <rect x="4" y="4" width="120" height="120" rx="29" fill="none" stroke="url(#edge)" stroke-width="2"/>
  ${inner}
</svg>`;

for (const [name, paths] of Object.entries(ICONS)) {
  render(tile(
    `<g transform="translate(22 22) scale(3.5)" fill="none" stroke="url(#ic)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`,
    chrome('ic', 2, 2, 22, 22),
  ), `emojis/ayvo_${name}.png`);
}
// Logo-Emoji: Bildmarke auf derselben Kachel.
{
  const h = 66, m = mark('m', (128 - (MARK.w * h) / MARK.h) / 2, (128 - h) / 2 + 2, h);
  render(tile(m.use(), m.def), 'emojis/ayvo.png');
}

// ---------- Avatar / Server-Icon: Bildmarke groß auf Schwarz ----------
{
  const h = 500, m = mark('m', (1024 - (MARK.w * h) / MARK.h) / 2, (1024 - h) / 2 + 12, h);
  render(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs>${m.def}
    <radialGradient id="g" cx=".5" cy=".42" r=".62"><stop offset="0" stop-color="#17191C"/><stop offset="1" stop-color="#000"/></radialGradient></defs>
    <rect width="1024" height="1024" fill="url(#g)"/>${m.use()}</svg>`, 'avatar.png');
}

// ---------- Bildmarke freigestellt (Team-Panel) ----------
{
  const h = 400, m = mark('m', 0, 0, h);
  render(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil((MARK.w * h) / MARK.h)}" height="${h}"><defs>${m.def}</defs>${m.use()}</svg>`, 'mark.png');
}

// ---------- Gemeinsamer Hintergrund für Banner und Header ----------
const backdrop = (W, H, wm) => `
  <rect width="${W}" height="${H}" fill="#000"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <g opacity=".07">${wm.use()}</g>
  <rect x="0" y="${H - 3}" width="${W}" height="3" fill="url(#line)"/>`;
const backdropDefs = (W, H, wm) => `${wm.def}
  <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="${W * 0.42}" cy="${H * 0.35}" r="${W * 0.6}">
    <stop offset="0" stop-color="#1C1F23"/><stop offset="1" stop-color="#000"/></radialGradient>
  <linearGradient id="line" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/>
    <stop offset=".5" stop-color="#E6E8EB" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;

// ---------- Bot-Banner (Profil, 17:6). Unten links liegt im Profil der Avatar: Inhalt zentriert/rechts. ----------
{
  const W = 1360, H = 480;
  const wm = mark('wm', 900, -60, 640);
  const lm = mark('lm', 430, 150, 150);
  render(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${backdropDefs(W, H, wm)}${lm.def}
    ${chrome('word', 640, 150, 1060, 300)}</defs>
    ${backdrop(W, H, wm)}
    ${lm.use()}
    <rect x="625" y="160" width="2" height="130" fill="#fff" opacity=".18"/>
    <text x="660" y="262" font-family="Segoe UI" font-weight="600" font-size="128" letter-spacing="26" fill="url(#word)">AYVO</text>
    <text x="664" y="312" font-family="Segoe UI" font-size="27" letter-spacing="11" fill="#8C929A">SMART HOME ASSISTANT</text>
  </svg>`, 'banner.png');
}

// ---------- Panel-Header (3:1) für Willkommen, Regeln, Support, ... ----------
const HEADERS = {
  willkommen: ['WILLKOMMEN', 'Schön, dass du da bist'],
  regeln: ['REGELN', 'Für ein respektvolles Miteinander'],
  support: ['SUPPORT', 'Wir helfen dir persönlich weiter'],
  rollen: ['ROLLEN', 'Benachrichtigungen nach deinem Geschmack'],
  ankuendigung: ['ANKÜNDIGUNG', 'Neuigkeiten aus dem Ayvo Team'],
  changelog: ['CHANGELOG', 'Was sich bei Ayvo verändert hat'],
  bewerbung: ['BEWERBUNG', 'Werde Teil des Ayvo Teams'],
  team: ['TEAM', 'Die Menschen hinter Ayvo'],
  links: ['LINKS', 'Alles Wichtige an einem Ort'],
};
for (const [file, [title, sub]] of Object.entries(HEADERS)) {
  const W = 1200, H = 400;
  const wm = mark('wm', 790, -40, 520);
  const lm = mark('lm', 92, 92, 40);
  render(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${backdropDefs(W, H, wm)}${lm.def}
    ${chrome('word', 90, 170, 700, 290)}</defs>
    ${backdrop(W, H, wm)}
    ${lm.use()}
    <text x="152" y="124" font-family="Segoe UI" font-weight="600" font-size="26" letter-spacing="9" fill="#C9CDD3">AYVO</text>
    <text x="86" y="252" font-family="Segoe UI" font-weight="600" font-size="100" letter-spacing="6" fill="url(#word)">${title}</text>
    <text x="92" y="306" font-family="Segoe UI" font-size="30" letter-spacing="1.5" fill="#8C929A">${sub}</text>
  </svg>`, `headers/${file}.png`);
}

console.log(`Fertig: ${Object.keys(ICONS).length + 1} Emojis, Banner, Avatar, ${Object.keys(HEADERS).length} Header.`);
