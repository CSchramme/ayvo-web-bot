'use strict';
// Ayvo Meet (Browser): Startseite, Beitritt und Raum. Videoanruf per WebRTC von jedem zu jedem, der Server vermittelt nur (src/meet.js).
// Ton zwischen Discord und Browser läuft über eine Brücke: Mikrofon und Wiedergabe über den Audio-Worklet meet-worklet.js.
const $ = (s) => document.querySelector(s);
const show = (id) => { for (const s of ['#v-home', '#v-pre', '#v-room', '#v-err']) $(s).hidden = s !== id; };
const fail = (t) => { $('#err-text').textContent = t; show('#v-err'); };
const SVG = {
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  micOff: '<path d="m2 2 20 20"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M12 19v3"/>',
  cam: '<path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2"/>',
  camOff: '<path d="M10.66 6H14a2 2 0 0 1 2 2v2.5l5.25-3.06A.5.5 0 0 1 22 7.87v8.2"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/><path d="m2 2 20 20"/>',
  screen: '<path d="m9 10 3-3 3 3"/><path d="M12 13V7"/><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  leave: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
};
const ico = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[n]}</svg>`;
const setBtn = (el, on, iconOn, iconOff, labelOn, labelOff) => { el.innerHTML = ico(on ? iconOn : iconOff); el.setAttribute('aria-pressed', String(on)); el.setAttribute('aria-label', on ? labelOn : labelOff); el.title = on ? labelOn : labelOff; };

let me = { loggedIn: false }, roomId = null, info = null;
const media = { stream: null, mic: true, cam: true };

async function boot() {
  try { me = await (await fetch('/api/meet/me')).json(); } catch { /* Gast */ }
  if (me.loggedIn) { const c = $('#me-chip'); c.textContent = me.name; c.hidden = false; }
  const back = sessionStorage.getItem('meetReturn');
  if (location.pathname === '/anmeldung' && back) { sessionStorage.removeItem('meetReturn'); location.replace(back); return; }
  const m = /^\/r\/([a-z0-9]{12})$/.exec(location.pathname);
  if (m) return pre(m[1]);
  home();
}

// ---------- Startseite ----------
function home() {
  show('#v-home');
  const err = new URLSearchParams(location.search).get('fehler');
  $('#c-login').hidden = me.loggedIn;
  $('#c-new').hidden = !(me.loggedIn && me.team);
  if (me.loggedIn && !me.team) { $('#c-login').hidden = false; $('#c-login').querySelector('p').textContent = 'Du bist angemeldet, aber Meetings legt das Team an. Mit einem Link kannst du jederzeit beitreten.'; $('#a-login').hidden = true; }
  if (err) $('#c-login').querySelector('p').textContent = 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.';
  $('#a-login').addEventListener('click', () => sessionStorage.setItem('meetReturn', '/'));
  $('#f-join').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#in-link').value.trim(), m = /([a-z0-9]{12})\/?$/.exec(v);
    if (m) location.href = `/r/${m[1]}`; else $('#in-link').focus();
  });
  $('#f-new').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#new-msg'); msg.textContent = 'Einen Moment …';
    try {
      const r = await fetch('/api/meet/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: $('#in-name').value, discord: $('#in-discord').checked, open: $('#in-open').checked }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { msg.textContent = d.error ?? 'Das hat nicht geklappt.'; return; }
      location.href = `/r/${d.id}`;
    } catch { msg.textContent = 'Keine Verbindung.'; }
  });
}

// ---------- Vor dem Beitritt ----------
async function pre(id) {
  roomId = id;
  try {
    const r = await fetch(`/api/meet/room/${id}`);
    if (!r.ok) return fail('Dieses Meeting gibt es nicht oder der Link ist falsch.');
    info = await r.json();
  } catch { return fail('Keine Verbindung.'); }
  if (info.ended) return fail('Dieses Meeting ist beendet.');
  if (info.full) return fail(`Das Meeting ist voll (höchstens ${info.max} im Browser).`);
  show('#v-pre');
  $('#pre-title').textContent = info.name;
  $('#pre-sub').textContent = `Von ${info.byName}. Du brauchst kein Konto, gib einfach einen Namen an.`;
  if (info.discord) { const d = $('#pre-discord'); d.hidden = false; d.textContent = `${info.discord.length ? `Im Discord-Kanal: ${info.discord.map((u) => u.name).join(', ')}. ` : ''}Du kannst auch im Discord-Sprachkanal sein, aber nicht gleichzeitig im Browser und in Discord.`; }
  $('#pre-name').value = me.loggedIn ? me.name : (localStorage.getItem('meetName') ?? '');
  await getMedia();
  const draw = () => { setBtn($('#pre-mic'), media.mic, 'mic', 'micOff', 'Mikrofon aus', 'Mikrofon an'); setBtn($('#pre-cam'), media.cam, 'cam', 'camOff', 'Kamera aus', 'Kamera an'); $('#pv-off').hidden = media.cam && media.stream?.getVideoTracks().length > 0; };
  draw();
  $('#pre-mic').onclick = () => { media.mic = !media.mic; media.stream?.getAudioTracks().forEach((t) => { t.enabled = media.mic; }); draw(); };
  $('#pre-cam').onclick = () => { media.cam = !media.cam; media.stream?.getVideoTracks().forEach((t) => { t.enabled = media.cam; }); draw(); };
  $('#pre-go').onclick = () => { const name = $('#pre-name').value.trim(); if (!name) { $('#pre-msg').textContent = 'Bitte gib einen Namen an.'; return $('#pre-name').focus(); } localStorage.setItem('meetName', name); join(name); };
}
async function getMedia() {
  for (const c of [{ audio: { echoCancellation: true, noiseSuppression: true }, video: { width: 1280, height: 720 } }, { audio: true }, { video: true }]) {
    try { media.stream = await navigator.mediaDevices.getUserMedia(c); break; } catch { /* nächster Versuch */ }
  }
  if (!media.stream) { media.stream = new MediaStream(); $('#pre-msg').textContent = 'Kamera und Mikrofon sind nicht freigegeben. Du kannst zuhören und chatten.'; }
  if (!media.stream.getAudioTracks().length) media.mic = false;
  if (!media.stream.getVideoTracks().length) media.cam = false;
  $('#pv').srcObject = media.stream;
}

// ---------- Raum ----------
const peers = new Map(); // id -> { pc, name, tile, polite, making, ignore }
let joined = false, sfx = null;
/** Kurzer Ton, wenn jemand kommt oder geht (erzeugt, keine Datei). Erst nach dem eigenen Beitritt. */
function beep(kind) {
  if (!joined) return;
  try {
    sfx ??= new AudioContext();
    const t = sfx.currentTime, notes = kind === 'join' ? [660, 880] : [660, 440];
    notes.forEach((f, i) => {
      const o = sfx.createOscillator(), g = sfx.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + i * 0.11); g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.11 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.18);
      o.connect(g).connect(sfx.destination); o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.2);
    });
  } catch { /* ohne Ton geht es auch */ }
}
let ws, myId, iceServers = [], micTrack, camTrack, screenTrack, discordN = 0, bridge = null, myName = '';
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };

function tile(id, name, mine, avatar, kind) {
  const f = document.createElement('figure'); f.className = `mt-tile${mine ? ' me' : ''}${kind ? ` ${kind}` : ''}`; f.setAttribute('role', 'listitem'); f.dataset.id = id;
  const v = document.createElement('video'); v.autoplay = true; v.playsInline = true; if (mine || kind === 'dc') v.hidden = true; if (mine) v.muted = true;
  const av = document.createElement('div'); av.className = 'mt-av';
  if (avatar) { const im = document.createElement('img'); im.src = avatar; im.alt = ''; im.referrerPolicy = 'no-referrer'; av.append(im); } else av.textContent = (name || '?').slice(0, 1).toUpperCase();
  const cap = document.createElement('figcaption'); cap.textContent = mine ? `${name} (du)` : kind === 'dc' ? `${name} · Discord` : name;
  f.append(v, av, cap); $('#grid').append(f);
  v.addEventListener('loadedmetadata', () => f.classList.toggle('has-video', v.videoWidth > 0));
  return { f, v, cap };
}

async function join(name) {
  myName = name; $('#pre-go').disabled = true; $('#pre-msg').textContent = 'Verbinde …';
  sfx ??= new AudioContext(); sfx.resume?.(); // der Klick auf Beitreten erlaubt den Ton
  try { iceServers = (await (await fetch('/api/meet/config')).json()).iceServers; } catch { iceServers = [{ urls: 'stun:stun.l.google.com:19302' }]; }
  micTrack = media.stream.getAudioTracks()[0]; camTrack = media.stream.getVideoTracks()[0];
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/meet/${roomId}`);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => send({ t: 'join', name });
  ws.onmessage = (e) => (typeof e.data === 'string' ? handle(JSON.parse(e.data)) : bridge?.node.port.postMessage(new Int16Array(e.data)));
  ws.onclose = () => { if (!$('#v-room').hidden) fail('Die Verbindung zum Meeting ist weg. Lade die Seite neu, um wieder beizutreten.'); };
  ws.onerror = () => {};
}

function handle(m) {
  if (m.t === 'error') { $('#pre-go').disabled = false; if ($('#v-room').hidden) { $('#pre-msg').textContent = m.text; } else fail(m.text); return; }
  if (m.t === 'welcome') {
    myId = m.id; show('#v-room'); $('#room-title').textContent = m.name; document.title = `${m.name} · Ayvo Meet`;
    const t = tile('me', myName, true, me.avatar); t.v.srcObject = media.stream;
    for (const p of m.peers) addPeer(p.id, p.name, p.avatar);
    discord(m.discord, true); if (m.bridge) startBridge();
    joined = true;
    setBtn($('#b-mic'), media.mic, 'mic', 'micOff', 'Mikrofon aus', 'Mikrofon an'); setBtn($('#b-cam'), media.cam, 'cam', 'camOff', 'Kamera aus', 'Kamera an');
    setBtn($('#b-screen'), false, 'screen', 'screen', 'Teilen beenden', 'Bildschirm teilen'); $('#b-chat').innerHTML = ico('chat'); $('#b-chat').setAttribute('aria-pressed', 'false'); $('#b-leave').innerHTML = ico('leave');
    if (me.team) $('#b-end').hidden = false;
  } else if (m.t === 'peer-join') { addPeer(m.id, m.name, m.avatar); beep('join'); }
  else if (m.t === 'peer-leave') { dropPeer(m.id); beep('leave'); }
  else if (m.t === 'speak') document.querySelector(`.mt-tile[data-id="d:${m.id}"]`)?.classList.toggle('talk', m.on);
  else if (m.t === 'signal') onSignal(m.from, m.data);
  else if (m.t === 'chat') chatLine(m);
  else if (m.t === 'discord') discord(m.users);
  else if (m.t === 'bridge') { if (m.on) startBridge(); else stopBridge(); }
  else if (m.t === 'ended') fail('Das Meeting wurde beendet.');
}

function discord(users, first) {
  discordN = users?.length ?? 0;
  const c = $('#room-discord');
  c.hidden = users == null; c.textContent = users?.length ? `In Discord: ${users.map((u) => u.name).join(', ')}` : 'Discord-Kanal ist leer';
  const have = new Set([...document.querySelectorAll('.mt-tile.dc')].map((x) => x.dataset.id));
  const now = new Set((users ?? []).map((u) => `d:${u.id}`));
  for (const u of users ?? []) if (!have.has(`d:${u.id}`)) { tile(`d:${u.id}`, u.name, false, u.avatar, 'dc'); if (!first) beep('join'); } // wer neu im Discord-Kanal ist, bekommt eine Kachel mit Profilbild
  for (const id of have) if (!now.has(id)) { document.querySelector(`.mt-tile[data-id="${id}"]`)?.remove(); beep('leave'); }
}

function addPeer(id, name, avatar) {
  if (peers.has(id)) return peers.get(id);
  const pc = new RTCPeerConnection({ iceServers });
  const p = { pc, name, tile: tile(id, name, false, avatar), polite: myId < id, making: false, ignore: false, stream: new MediaStream() };
  peers.set(id, p);
  p.tile.v.srcObject = p.stream;
  for (const t of [micTrack, screenTrack ?? camTrack]) if (t) pc.addTrack(t, media.stream);
  pc.ontrack = (e) => { if (!p.stream.getTracks().includes(e.track)) p.stream.addTrack(e.track); e.track.onunmute = () => p.tile.v.dispatchEvent(new Event('loadedmetadata')); p.tile.v.play?.().catch(() => {}); };
  pc.onicecandidate = (e) => e.candidate && send({ t: 'signal', to: id, data: { c: e.candidate } });
  pc.onnegotiationneeded = async () => { try { p.making = true; await pc.setLocalDescription(); send({ t: 'signal', to: id, data: { d: pc.localDescription } }); } catch (err) { console.warn(err); } finally { p.making = false; } };
  return p;
}
function dropPeer(id) { const p = peers.get(id); if (!p) return; p.pc.close(); p.tile.f.remove(); peers.delete(id); }
async function onSignal(from, data) {
  const p = peers.get(from) ?? addPeer(from, 'Teilnehmer'), pc = p.pc;
  try {
    if (data.d) {
      const collision = data.d.type === 'offer' && (p.making || pc.signalingState !== 'stable');
      p.ignore = !p.polite && collision;
      if (p.ignore) return;
      await pc.setRemoteDescription(data.d);
      if (data.d.type === 'offer') { await pc.setLocalDescription(); send({ t: 'signal', to: from, data: { d: pc.localDescription } }); }
    } else if (data.c) { try { await pc.addIceCandidate(data.c); } catch (err) { if (!p.ignore) throw err; } }
  } catch (err) { console.warn(err); }
}

// ---------- Brücke zu Discord ----------
async function startBridge() {
  if (bridge) return;
  try {
    const ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule('/meet-worklet.js');
    const node = new AudioWorkletNode(ctx, 'ayvo-bridge', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    if (micTrack) ctx.createMediaStreamSource(new MediaStream([micTrack])).connect(node);
    node.connect(ctx.destination);
    node.port.onmessage = (e) => { if (ws?.readyState === 1 && media.mic && discordN > 0) ws.send(e.data); };
    bridge = { ctx, node };
    ctx.resume?.();
  } catch (err) { console.warn('Brücke:', err); }
}
function stopBridge() { bridge?.ctx.close().catch(() => {}); bridge = null; }

// ---------- Steuerung ----------
async function setVideo(track) { // Kamera oder Bildschirm: bei allen Verbindungen ersetzen oder neu hinzufügen
  for (const { pc } of peers.values()) {
    const tr = pc.getTransceivers().find((x) => x.receiver.track.kind === 'video');
    if (tr) { await tr.sender.replaceTrack(track).catch(() => {}); if (track && tr.direction !== 'sendrecv') tr.direction = 'sendrecv'; } else if (track) pc.addTrack(track, media.stream);
  }
  const mine = document.querySelector('.mt-tile.me video');
  mine.srcObject = track ? new MediaStream([...media.stream.getAudioTracks(), track]) : media.stream;
  mine.muted = true;
  document.querySelector('.mt-tile.me').classList.toggle('screen', !!screenTrack);
  document.querySelector('.mt-tile.me').classList.toggle('has-video', !!track);
}
$('#b-mic').onclick = () => { media.mic = !media.mic; micTrack && (micTrack.enabled = media.mic); setBtn($('#b-mic'), media.mic, 'mic', 'micOff', 'Mikrofon aus', 'Mikrofon an'); };
$('#b-cam').onclick = async () => {
  if (!camTrack) { try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); camTrack = s.getVideoTracks()[0]; media.stream.addTrack(camTrack); media.cam = true; if (!screenTrack) await setVideo(camTrack); } catch { return; } }
  else { media.cam = !media.cam; camTrack.enabled = media.cam; }
  setBtn($('#b-cam'), media.cam, 'cam', 'camOff', 'Kamera aus', 'Kamera an');
};
$('#b-screen').onclick = async () => {
  if (screenTrack) { screenTrack.stop(); screenTrack = null; await setVideo(camTrack ?? null); setBtn($('#b-screen'), false, 'screen', 'screen', 'Teilen beenden', 'Bildschirm teilen'); return; }
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true });
    screenTrack = s.getVideoTracks()[0];
    screenTrack.onended = () => { if (screenTrack) $('#b-screen').click(); };
    await setVideo(screenTrack); setBtn($('#b-screen'), true, 'screen', 'screen', 'Teilen beenden', 'Bildschirm teilen');
  } catch { /* abgebrochen */ }
};
$('#b-chat').onclick = () => { const c = $('#chat'); c.hidden = !c.hidden; $('#b-chat').setAttribute('aria-pressed', String(!c.hidden)); if (!c.hidden) $('#chat-in').focus(); };
$('#f-chat').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#chat-in').value.trim(); if (t) send({ t: 'chat', text: t }); $('#chat-in').value = ''; });
function chatLine(m) {
  const d = document.createElement('div'); d.className = 'mt-msg';
  const b = document.createElement('b'); b.textContent = m.name; const s = document.createElement('span'); s.textContent = m.text;
  const t = document.createElement('small'); t.textContent = new Date(m.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  d.append(b, s, t); const log = $('#chat-log'); log.append(d); log.scrollTop = log.scrollHeight;
}
function leave() { try { ws?.close(); } catch { /* weg */ } media.stream?.getTracks().forEach((t) => t.stop()); screenTrack?.stop(); stopBridge(); location.href = '/'; }
$('#b-leave').onclick = leave;
$('#b-end').onclick = async () => { if (!confirm('Das Meeting für alle beenden? Der Discord-Kanal wird gelöscht.')) return; await fetch(`/api/meet/end/${roomId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {}); };
addEventListener('beforeunload', () => { try { ws?.close(); } catch { /* weg */ } });

boot();
