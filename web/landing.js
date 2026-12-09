'use strict';
// Ayvo Startseite: Icons einsetzen, Einladungslink und Mitgliederzahl laden, Uhr im Display.

// Alte Links aus #team-ticket-log zeigten auf /#ticket=<id>: ins Team-Panel weiterleiten.
if (/^#ticket=\d{17,20}$/.test(location.hash)) location.replace(`/panel${location.hash}`);

// Linien-Icons (basieren auf Lucide, ISC-Lizenz). Feste Werte, keine Nutzerdaten.
const ICONS = {
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  pin: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/>',
  thermo: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  buoy: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24"/>',
  bell: '<path d="M10.27 21a2 2 0 0 0 3.46 0"/><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/>',
  flask: '<path d="M10 2v7.53a2 2 0 0 1-.21.9L4.72 20.55A1 1 0 0 0 5.62 22h12.76a1 1 0 0 0 .9-1.45l-5.07-10.12a2 2 0 0 1-.21-.9V2M8.5 2h7M7 16h10"/>',
  home: '<path d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
// Auch auf /befehle und /bewerbungen geladen, dort fehlen Uhr, Jahr usw.: dann still nichts tun
const byId = (id) => document.getElementById(id) ?? document.createElement('span');
document.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(el.dataset.icon)));
byId('year').textContent = new Date().getFullYear();

function tick() {
  const now = new Date();
  byId('clock').textContent = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  byId('date').textContent = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}
tick();
setInterval(tick, 10_000);

// Display zum Ausprobieren: Szenen setzen das Licht, ein Klick auf einen Raum schaltet ihn an oder aus.
const ROOMS = { wohnzimmer: '21,5 °', kueche: '19,8 °', schlafzimmer: '18,4 °', flur: '20,1 °' };
const SCENES = {
  abend: { wohnzimmer: 72, kueche: 0, schlafzimmer: 20, flur: 40 },
  morgen: { wohnzimmer: 0, kueche: 100, schlafzimmer: 50, flur: 80 },
  kino: { wohnzimmer: 15, kueche: 0, schlafzimmer: 0, flur: 0 },
  aus: { wohnzimmer: 0, kueche: 0, schlafzimmer: 0, flur: 0 },
};
const light = { ...SCENES.abend };
const lastOn = {};
function renderDevice() {
  document.querySelectorAll('[data-room]').forEach((b) => {
    const v = light[b.dataset.room];
    b.classList.toggle('on', v > 0);
    b.setAttribute('aria-pressed', String(v > 0));
    b.querySelector('small').textContent = `${ROOMS[b.dataset.room]} · ${v ? `Licht ${v} %` : 'Licht aus'}`;
  });
  document.querySelectorAll('[data-scene]').forEach((b) => {
    const on = Object.entries(SCENES[b.dataset.scene]).every(([room, v]) => light[room] === v);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}
document.querySelectorAll('[data-scene]').forEach((b) => b.addEventListener('click', () => {
  Object.assign(light, SCENES[b.dataset.scene]);
  renderDevice();
}));
document.querySelectorAll('[data-room]').forEach((b) => b.addEventListener('click', () => {
  const room = b.dataset.room;
  if (light[room]) lastOn[room] = light[room];
  light[room] = light[room] ? 0 : lastOn[room] ?? 80;
  renderDevice();
}));

fetch('/api/public').then((r) => (r.ok ? r.json() : null)).then((p) => {
  if (!p) return;
  if (p.invite) {
    document.querySelectorAll('[data-invite]').forEach((a) => {
      a.href = p.invite;
      a.target = '_blank';
      a.rel = 'noopener';
    });
  }
  if (p.members) {
    byId('members-text').textContent = `${p.members.toLocaleString('de-DE')} Mitglieder auf Discord`;
    byId('members').hidden = false;
  }
}).catch(() => {});
