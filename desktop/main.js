// AYVO für Windows: eigenes App-Fenster für das Team. Links die Bereiche, oben Zurück, Vor, Neu laden und Benachrichtigungen.
// Die Inhalte kommen vom Team-Panel (Server), das in der App ohne eigene Leisten läuft (web/app.css, Klasse .desktop).
// Neue Bereiche, Rechte und Inhalte kommen damit ohne neue Installation an: die Seitenleiste liest die Bereiche aus dem Panel.
// Anmeldung: Discord im Browser, danach ein App-Schlüssel (Server: src/desktop.js, /api/desktop), auf dem PC per DPAPI verschlüsselt.
'use strict';
const { app, BaseWindow, WebContentsView, Menu, Notification, Tray, dialog, ipcMain, nativeImage, safeStorage, session, shell } = require('electron');
const { execFile } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const BASE = (process.env.AYVO_BASE || 'https://team.ayvo-home.eu').replace(/\/$/, '');
const TEST = process.env.AYVO_TEST; // Testlauf: eigener Datenordner, kein Browser, kein Autostart
if (TEST) app.setPath('userData', TEST);
const PART = 'persist:ayvo';
const TITLE_H = 48; // muss zu shell/app.css passen (--title-h, --side-w, --drawer-w)
const SIDE_W = 248;
const DRAWER_W = 360;
const ICON = path.join(__dirname, 'icons', 'team.ico');
const STORE = () => path.join(app.getPath('userData'), 'ayvo.json');

let store = {};
let win, shellView, tray, info = null, active = 'team', drawer = false, showContent = false, quitting = false, cancelLogin = null;
const views = {};

// ---------- Speicher (Einstellungen, Schlüssel, Benachrichtigungen) ----------
function load() {
  try { store = JSON.parse(readFileSync(STORE(), 'utf8')); } catch { store = {}; }
  store.settings ??= { notify: true, autostart: true };
  store.feed ??= { since: 0, items: [] };
}
const save = () => writeFileSync(STORE(), JSON.stringify(store));
const getToken = () => { try { return store.token ? safeStorage.decryptString(Buffer.from(store.token, 'base64')) : null; } catch { return null; } };
const setToken = (t) => { store.token = t ? safeStorage.encryptString(t).toString('base64') : undefined; save(); };

// ---------- Server ----------
async function api(body, token) {
  const r = await fetch(`${BASE}/api/desktop`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
  });
  if (r.status === 401) return 'denied';
  if (!r.ok) throw new Error(`Server antwortet mit ${r.status}`);
  return r.json();
}

// Discord-Login im Standard-Browser; der Server leitet danach an 127.0.0.1:<port> zurück (?code= oder ?fehler=)
function browserLogin() {
  return new Promise((resolve) => {
    let timer;
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      const code = u.searchParams.get('code'), fehler = u.searchParams.get('fehler');
      if (!code && !fehler) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8"><title>AYVO</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#050506;color:#eceef1;font:16px 'Segoe UI',system-ui,sans-serif"><p>${code ? 'Angemeldet. Du kannst dieses Fenster schließen und zu AYVO zurückkehren.' : 'Mit diesem Discord-Konto gibt es keinen Zugang zum Ayvo-Team.'}</p>`);
      done({ code, fehler });
    });
    function done(v) {
      clearTimeout(timer);
      cancelLogin = null;
      srv.close();
      showWindow();
      resolve(v);
    }
    cancelLogin = () => done(null);
    timer = setTimeout(() => done(null), 5 * 60_000);
    const go = TEST ? (u) => fetch(u).catch(() => {}) : (u) => shell.openExternal(u);
    srv.listen(0, '127.0.0.1', () => go(`${BASE}/auth/login?ziel=desktop&port=${srv.address().port}`));
  });
}

// ---------- Verbindung ----------
// quiet: nur Schlüssel, Rechte und Cookies erneuern, ohne Ladebildschirm und ohne die Seiten neu zu laden
async function connect(quiet = false) {
  if (!quiet) state('loading');
  const token = getToken();
  if (!token) return state('login');
  let r;
  try { r = await api({}, token); } catch { return quiet || state('offline'); }
  if (r === 'denied') { setToken(null); return state('login'); }
  await ready(r, quiet);
}

// Oberfläche umschalten; die Inhalte sind nur im Zustand ready sichtbar
function state(s, data) {
  if (s !== 'ready') showContent = false;
  send('state', s, data);
  layout();
}

let introEnd = 0; // Start-Animation einmal ganz zeigen, auch wenn der Server schneller antwortet

async function ready(r, quiet = false) {
  if (!quiet) await new Promise((res) => setTimeout(res, Math.max(0, introEnd - Date.now())));
  info = r;
  setToken(r.token);
  // Panel-Sitzung als Cookie für jede Adresse der App (Team, Entwicklung, Drive)
  const ses = session.fromPartition(PART);
  for (const u of Object.values(r.areas).filter(Boolean)) {
    await ses.cookies.set({ url: `${u}/`, name: r.session.name, value: r.session.value, secure: u.startsWith('https:'), httpOnly: true, sameSite: 'lax', expirationDate: Date.now() / 1000 + 7 * 86_400 });
  }
  send('state', 'ready', { name: r.name, avatar: r.avatar, drive: !!r.drive });
  if (!views.team) open('team');
  else if (!quiet) { for (const v of Object.values(views)) v.webContents.reload(); open(active); }
  if (!quiet) readPanel();
  poll();
  setupDrive(r).catch(() => {});
}

// ---------- Fenster ----------
function createWindow() {
  win = new BaseWindow({
    width: 1380, height: 880, minWidth: 1000, minHeight: 640, show: false, title: 'AYVO', icon: ICON, backgroundColor: '#050506',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#08090b', symbolColor: '#c9ccd1', height: TITLE_H },
  });
  shellView = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  shellView.setBackgroundColor('#050506');
  win.contentView.addChildView(shellView);
  shellView.webContents.loadFile(path.join(__dirname, 'shell', 'index.html'));
  shellView.webContents.once('did-finish-load', () => { if (!process.argv.includes('--hidden')) { win.show(); introEnd = Date.now() + 2700; } connect(); });
  keys(shellView.webContents);
  win.on('resize', layout);
  win.on('app-command', (_, cmd) => nav(cmd === 'browser-backward' ? 'back' : cmd === 'browser-forward' ? 'forward' : null));
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!store.hinted) {
      store.hinted = true;
      save();
      toast('AYVO läuft im Hintergrund weiter', 'Neue Tickets und Aufgaben meldet AYVO weiter. Beenden über das Symbol im Infobereich.');
    }
  });
  layout();
}

function layout() {
  const [w, h] = win.getContentSize();
  shellView.setBounds({ x: 0, y: 0, width: w, height: h });
  for (const [k, v] of Object.entries(views)) {
    v.setVisible(showContent && k === active);
    v.setBounds({ x: SIDE_W, y: TITLE_H, width: Math.max(0, w - SIDE_W - (drawer ? DRAWER_W : 0)), height: Math.max(0, h - TITLE_H) });
  }
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

const send = (ch, ...a) => shellView?.webContents.send(ch, ...a);
const urlOf = (area) => info?.areas[area];
// Welcher Bereich der App gehört zu einer Adresse? (team, dev, drive oder null = fremde Seite)
function areaOf(url) {
  try {
    const host = new URL(url).host;
    return Object.keys(info?.areas ?? {}).find((k) => urlOf(k) && new URL(urlOf(k)).host === host) ?? null;
  } catch { return null; }
}

// Bereich anzeigen (legt die Ansicht beim ersten Mal an)
function open(area, url) {
  if (!urlOf(area)) area = 'team';
  if (!views[area]) {
    const v = new WebContentsView({ webPreferences: { partition: PART, contextIsolation: true, sandbox: true } });
    v.setBackgroundColor('#050506');
    const wc = v.webContents;
    wc.setUserAgent(`${wc.getUserAgent()} AyvoDesktop/${app.getVersion()}`);
    wc.setWindowOpenHandler(({ url: u }) => { route(u); return { action: 'deny' }; });
    wc.on('will-navigate', (e, u) => { if (areaOf(u) !== area) { e.preventDefault(); route(u); } });
    wc.on('did-start-loading', () => area === active && send('loading', true));
    wc.on('did-stop-loading', () => { if (area === active) send('loading', false); navState(); });
    wc.on('did-navigate', navState);
    wc.on('did-navigate-in-page', navState);
    wc.on('did-finish-load', () => { if (area === 'team') readPanel(); });
    wc.on('did-fail-load', (_, code, _d, _u, main) => { if (main && code !== -3 && area === active) state('offline'); });
    keys(wc);
    win.contentView.addChildView(v);
    views[area] = v;
    wc.loadURL(url ?? `${urlOf(area)}/`);
  } else if (url) views[area].webContents.loadURL(url);
  active = area;
  showContent = true;
  layout();
  navState();
}

// Link aus dem Panel: eigener Bereich in der App, alles andere im Standard-Browser
function route(url) {
  const a = areaOf(url);
  if (a) return open(a, url);
  if (/^https?:\/\//.test(url)) shell.openExternal(url);
}

// Eintrag der Seitenleiste: Entwicklung und Drive haben eigene Adressen, der Rest sind Reiter im Team-Panel
function openView(view) {
  if (!/^[a-z]+$/.test(view)) return;
  if ((view === 'dev' || view === 'drive') && urlOf(view)) return open(view);
  open('team');
  // true = wie ein echter Klick: nur dann nimmt Chromium den Reiterwechsel in den Verlauf (Zurück) auf
  views.team.webContents.executeJavaScript(`document.querySelector('#views [data-view="${view}"]')?.click()`, true).catch(() => {});
}

function nav(what) {
  const wc = views[active]?.webContents;
  if (!wc) return;
  if (what === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  if (what === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  if (what === 'reload') wc.reload();
}

async function navState() {
  const wc = views[active]?.webContents;
  if (!wc) return;
  const view = active === 'team'
    ? await wc.executeJavaScript(`document.querySelector('#views .tab[aria-current]')?.dataset.view ?? null`).catch(() => null)
    : active;
  send('nav', { view, back: wc.navigationHistory.canGoBack(), forward: wc.navigationHistory.canGoForward() });
}

// Bereiche und Profil aus dem Panel lesen, sobald es geladen ist. Zeigt das Panel seine Anmeldung, ist die Sitzung abgelaufen.
let reading = false;
let relogin = 0;
async function readPanel() {
  if (reading || !views.team) return;
  reading = true;
  try {
    for (let i = 0; i < 80; i++) {
      const r = await views.team.webContents.executeJavaScript(`(() => {
        const login = document.getElementById('login'), main = document.getElementById('app');
        if (login && !login.hidden) return { login: true };
        if (!main || main.hidden) return null;
        return {
          me: { name: document.getElementById('me-name')?.textContent ?? '', role: document.getElementById('me-role')?.textContent ?? '', avatar: document.getElementById('me-avatar')?.src ?? '' },
          groups: [...document.querySelectorAll('#views .nav-group')].map((g) => ({
            label: g.querySelector('.nav-label')?.textContent.trim() ?? '',
            items: [...g.querySelectorAll('.tab')].filter((b) => !b.hidden).map((b) => ({ view: b.dataset.view, name: b.textContent.trim() })),
          })).filter((g) => g.items.length),
        };
      })()`).catch(() => null);
      if (r?.login) { // Panel-Sitzung abgelaufen: einmal neu holen, klappt das nicht, neu anmelden
        reading = false;
        if (Date.now() - relogin < 60_000) { setToken(null); return state('login'); }
        relogin = Date.now();
        return connect();
      }
      if (r) { send('panel', r); navState(); break; }
      await new Promise((ok) => setTimeout(ok, 250));
    }
  } finally { reading = false; }
}

// Tastatur: Alt+Links/Rechts, F5, Strg+R
function keys(wc) {
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key;
    if (i.alt && k === 'ArrowLeft') { nav('back'); e.preventDefault(); }
    else if (i.alt && k === 'ArrowRight') { nav('forward'); e.preventDefault(); }
    else if (k === 'F5' || (i.control && k.toLowerCase() === 'r')) { nav('reload'); e.preventDefault(); }
    else if (k === 'F12' && !app.isPackaged) wc.openDevTools({ mode: 'detach' });
  });
}

// ---------- Benachrichtigungen ----------
const toast = (title, body, onClick) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'icons', 'app.png'), silent: false });
  if (onClick) n.on('click', onClick);
  n.show();
};

let polling = false;
async function poll() {
  const token = getToken();
  if (!token || !info || polling) return;
  polling = true;
  try {
    const first = !store.feed.since;
    const since = store.feed.since || Date.now() - 86_400_000;
    const r = await fetch(`${BASE}/api/desktop/feed?since=${since}`, { headers: { Authorization: `Bearer ${token}` } });
    if (r.status === 401) return connect(true);
    if (!r.ok) return;
    const { now, items } = await r.json();
    const known = new Set(store.feed.items.map((i) => i.key));
    const fresh = items.filter((i) => !known.has(i.key)).map((i) => ({ ...i, read: false }));
    store.feed = { since: now, items: [...fresh, ...store.feed.items].slice(0, 100) };
    save();
    if (!first && store.settings.notify && fresh.length) {
      if (fresh.length <= 3) for (const i of fresh) toast(i.title, i.body, () => openItem(i.key));
      else toast(`${fresh.length} neue Benachrichtigungen`, fresh.slice(0, 3).map((i) => i.title).join(', '), () => { showWindow(); setDrawer(true); });
    }
    feedChanged();
  } catch { /* offline: beim nächsten Mal */ } finally { polling = false; }
}

function feedChanged() {
  const unread = store.feed.items.filter((i) => !i.read).length;
  send('feed', store.feed.items, unread);
  win?.setOverlayIcon(unread ? nativeImage.createFromPath(path.join(__dirname, 'icons', 'badge.png')) : null, unread ? `${unread} neu` : '');
  tray?.setToolTip(unread ? `AYVO: ${unread} neue Benachrichtigung${unread === 1 ? '' : 'en'}` : 'AYVO');
}

function openItem(key) {
  const i = store.feed.items.find((x) => x.key === key);
  if (!i) return;
  i.read = true;
  save();
  feedChanged();
  showWindow();
  if (i.area === 'dev' && !urlOf('dev')) return openView('dev');
  open(i.area, i.path ? `${urlOf(i.area) ?? urlOf('team')}${i.path}` : undefined);
}

function setDrawer(on) {
  drawer = on;
  send('drawer', on);
  layout();
}

// ---------- Drive als Laufwerk im Explorer (WebDAV, src/dav.js) ----------
const run = (cmd, args) => new Promise((ok) => execFile(cmd, args, { windowsHide: true }, (err, out = '', errOut = '') => ok({ code: err ? err.code ?? 1 : 0, out: `${out}${errOut}` })));
const labelKey = (unc) => `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\MountPoints2\\${unc.replace(/\\/g, '#')}`;

async function setupDrive(r) {
  if (store.drive && store.drive.unc !== r.drive?.unc) await removeDrive(store.drive);
  if (!r.drive) return;
  await run('cmdkey', [`/add:${r.drive.host}`, '/user:ayvo', `/pass:${r.token}`]); // neuer Schlüssel bei jedem Start
  if (!store.limit) {
    // Einmal mit Admin-Rechten: Windows lässt im Netzlaufwerk sonst nur 50 MB pro Datei zu (Drive: bis 2 GB)
    store.limit = true;
    save();
    await run('powershell.exe', ['-NoProfile', '-Command', 'Start-Process cmd.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList \'/c reg add HKLM\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters /v FileSizeLimitInBytes /t REG_DWORD /d 4294967295 /f & sc config WebClient start= auto & net stop WebClient & net start WebClient\'']);
  }
  const list = await run('net', ['use']);
  if (!list.out.toLowerCase().includes(r.drive.unc.toLowerCase())) {
    const m = await run('net', ['use', '*', r.drive.unc, '/user:ayvo', r.token, '/persistent:yes']);
    if (m.code) send('notice', 'Der Drive konnte nicht als Laufwerk im Explorer verbunden werden. In der App ist er weiter erreichbar.');
  }
  await run('reg', ['add', labelKey(r.drive.unc), '/v', '_LabelFromReg', '/d', 'AYVO Drive', '/f']);
  store.drive = r.drive;
  save();
}

async function removeDrive(d) {
  if (!d?.unc) return;
  const list = await run('net', ['use']);
  for (const line of list.out.split(/\r?\n/)) if (line.toLowerCase().includes(d.unc.toLowerCase())) {
    const letter = line.match(/\b([A-Z]:)/)?.[1];
    if (letter) await run('net', ['use', letter, '/delete', '/y']);
  }
  await run('net', ['use', d.unc, '/delete', '/y']);
  await run('cmdkey', [`/delete:${d.host}`]);
  await run('reg', ['delete', labelKey(d.unc), '/f']);
  delete store.drive;
  save();
}

async function openDrive() {
  if (!info?.drive) return;
  const list = await run('net', ['use']);
  const letter = list.out.split(/\r?\n/).find((l) => l.toLowerCase().includes(info.drive.unc.toLowerCase()))?.match(/\b([A-Z]:)/)?.[1];
  shell.openPath(letter ? `${letter}\\` : info.drive.unc);
}

// ---------- Abmelden, Menü, Infobereich ----------
async function logout() {
  await removeDrive(store.drive);
  setToken(null);
  store.feed = { since: 0, items: [] };
  save();
  await session.fromPartition(PART).clearStorageData();
  for (const [k, v] of Object.entries(views)) { win.contentView.removeChildView(v); v.webContents.close(); delete views[k]; }
  info = null;
  showContent = false;
  setDrawer(false);
  feedChanged();
  state('login');
}

function userMenu() {
  const wc = views[active]?.webContents;
  Menu.buildFromTemplate([
    ...(info?.drive ? [{ label: 'Drive im Explorer öffnen', click: openDrive }] : []),
    { label: 'Aktuelle Seite im Browser öffnen', enabled: !!wc, click: () => shell.openExternal(wc.getURL()) },
    { type: 'separator' },
    { label: 'Benachrichtigungen anzeigen', type: 'checkbox', checked: store.settings.notify, click: (m) => { store.settings.notify = m.checked; save(); } },
    { label: 'Mit Windows starten', type: 'checkbox', checked: store.settings.autostart, click: (m) => { store.settings.autostart = m.checked; save(); autostart(); } },
    { type: 'separator' },
    { label: 'Über AYVO', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Über AYVO', message: `AYVO ${app.getVersion()}`, detail: `Die App des Ayvo-Teams.\nServer: ${new URL(BASE).host}`, icon: nativeImage.createFromPath(path.join(__dirname, 'icons', 'app.png')) }) },
    { label: 'Abmelden', click: logout },
    { label: 'AYVO beenden', click: quit },
  ]).popup({ window: win });
}

function createTray() {
  tray = new Tray(ICON);
  tray.setToolTip('AYVO');
  tray.on('click', showWindow);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'AYVO öffnen', click: showWindow },
    { label: 'Benachrichtigungen', click: () => { showWindow(); setDrawer(true); } },
    { type: 'separator' },
    { label: 'Beenden', click: quit },
  ]));
}

const autostart = () => TEST || app.setLoginItemSettings({ openAtLogin: store.settings.autostart, args: ['--hidden'] });
function quit() {
  quitting = true;
  app.quit();
}

// ---------- Oberfläche (shell/) ----------
ipcMain.handle('login', async () => {
  const r = await browserLogin();
  if (!r) return { error: 'Die Anmeldung wurde abgebrochen.' };
  if (r.fehler) return { error: 'Mit diesem Discord-Konto gibt es keinen Zugang zum Ayvo-Team.' };
  let res;
  try { res = await api({ code: r.code }); } catch { return { error: 'Keine Verbindung zum Server. Bitte später noch einmal.' }; }
  if (res === 'denied') return { error: 'Die Anmeldung ist abgelaufen. Bitte noch einmal.' };
  await ready(res);
  return { ok: true };
});
ipcMain.on('login-cancel', () => cancelLogin?.());
ipcMain.on('retry', () => connect());
ipcMain.on('open', (_, view) => openView(String(view)));
ipcMain.on('nav', (_, what) => nav(what));
ipcMain.on('drawer', (_, on) => setDrawer(!!on));
ipcMain.on('open-item', (_, key) => openItem(String(key)));
ipcMain.on('read-all', () => { for (const i of store.feed.items) i.read = true; save(); feedChanged(); });
ipcMain.on('menu', userMenu);

// ---------- Start ----------
if (process.argv.includes('--cleanup')) {
  // Deinstallation (desktop/installer.nsh): Laufwerk, gespeicherte Anmeldung und Autostart entfernen
  app.whenReady().then(async () => {
    load();
    await removeDrive(store.drive);
    app.setLoginItemSettings({ openAtLogin: false });
    app.exit(0);
  });
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('eu.ayvo-home.team');
  Menu.setApplicationMenu(null);
  app.on('second-instance', showWindow);
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => {}); // bleibt im Infobereich
  app.whenReady().then(() => {
    load();
    autostart();
    createWindow();
    createTray();
    setInterval(poll, 30_000);
    setInterval(() => { if (info) connect(true); }, 6 * 3_600_000); // Schlüssel und Rechte regelmäßig erneuern
  });
}
