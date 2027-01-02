// Ayvo Meet (meet.<domain>): Meetings im Browser (Video, Ton, Bildschirm, Chat) mit Anbindung an einen Discord-Sprachkanal.
// - Team legt ein Meeting an (Befehl /meeting oder Website), der Link funktioniert für alle, auch ohne Discord und ohne Team (Gäste geben nur einen Namen an).
// - Browser untereinander: WebRTC (jeder mit jedem, bis 8 Personen), der Server vermittelt nur die Signale über WebSocket.
// - Brücke: Der Bot sitzt im Sprachkanal. Ton aus Discord geht gemischt an die Browser, Ton der Browser geht gemischt in Discord (nur Ton, kein Video).
// - Niemand ist doppelt dabei: Wer schon im Discord-Kanal ist, kommt nicht in den Browser (wenn er sich mit Discord ausweist), und wer im Browser ist, wird aus dem Kanal geworfen.
// Aus ohne MEET_URL. Der Bot kann nur in einem Sprachkanal je Server sein: ist er im Support-Warteraum oder nimmt auf, läuft das Meeting ohne Brücke.
import { randomBytes } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { AudioPlayerStatus, EndBehaviorType, StreamType, VoiceConnectionStatus, createAudioPlayer, createAudioResource, entersState, getVoiceConnection, joinVoiceChannel } from '@discordjs/voice';
import prism from 'prism-media';
import { WebSocketServer } from 'ws';
import { STAFF } from './config.js';
import { card, ephemeral, save, state } from './ui.js';

state.meets ??= {}; // id -> { id, name, by, byName, at, channelId, open, ended }
const base = () => (process.env.MEET_URL || '').trim().replace(/\/$/, '');
export const meetEnabled = () => !!base();
export const meetUrl = (id) => `${base()}/r/${id}`;
const MAX_PEERS = 8, ID_RE = /^[a-z0-9]{12}$/;

let teamCheck = () => false;
export const setTeamCheck = (fn) => { teamCheck = fn; };
const rooms = new Map(); // id -> { peers: Map, bridge, emptySince }

// ---------- Mischer: viele Quellen, 20 ms Blöcke zu 16 kHz Mono ----------
export class Mixer {
  constructor() { this.src = new Map(); }
  push(id, chunk) {
    const s = this.src.get(id) ?? { buf: new Int16Array(0), at: 0 };
    const buf = new Int16Array(Math.min(8000, s.buf.length + chunk.length)); // höchstens 0,5 s Rückstand
    const all = new Int16Array(s.buf.length + chunk.length); all.set(s.buf); all.set(chunk, s.buf.length);
    buf.set(all.subarray(all.length - buf.length));
    this.src.set(id, { buf, at: Date.now() });
  }
  /** Nächste n Samples, alle Quellen addiert. null, wenn nichts da ist. */
  pull(n) {
    const out = new Int32Array(n); let any = false; const now = Date.now();
    for (const [id, s] of this.src) {
      if (now - s.at > 2000 && !s.buf.length) { this.src.delete(id); continue; }
      const take = Math.min(n, s.buf.length);
      if (!take) continue;
      any = true;
      for (let i = 0; i < take; i++) out[i] += s.buf[i];
      s.buf = s.buf.subarray(take);
    }
    if (!any) return null;
    const r = new Int16Array(n);
    for (let i = 0; i < n; i++) r[i] = out[i] > 32767 ? 32767 : out[i] < -32768 ? -32768 : out[i];
    return r;
  }
}

/** 16 kHz Mono -> 48 kHz Stereo (s16le), linear aufgefüllt. */
export function up(pcm16) {
  const out = Buffer.alloc(pcm16.length * 3 * 4);
  for (let i = 0; i < pcm16.length; i++) {
    const a = pcm16[i], b = i + 1 < pcm16.length ? pcm16[i + 1] : a;
    for (let k = 0; k < 3; k++) { const v = Math.round(a + ((b - a) * k) / 3), o = (i * 3 + k) * 4; out.writeInt16LE(v, o); out.writeInt16LE(v, o + 2); }
  }
  return out;
}
/** 48 kHz Stereo (Buffer) -> 16 kHz Mono Int16Array. */
export function down(buf) {
  const frames = Math.floor(buf.length / 12), out = new Int16Array(frames);
  for (let f = 0; f < frames; f++) {
    let acc = 0;
    for (let k = 0; k < 3; k++) acc += (buf.readInt16LE(f * 12 + k * 4) + buf.readInt16LE(f * 12 + k * 4 + 2)) / 2;
    out[f] = Math.round(acc / 3);
  }
  return out;
}

// ---------- Meetings anlegen und beenden ----------
const roomOf = (id) => { let r = rooms.get(id); if (!r) { r = { peers: new Map(), bridge: null, emptySince: Date.now() }; rooms.set(id, r); } return r; };
const peersOut = (r) => [...r.peers.values()].map((p) => ({ id: p.id, name: p.name, avatar: p.avatar }));
const send = (ws, msg) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); } catch { /* Verbindung weg */ } };
const broadcast = (r, msg, except) => { for (const p of r.peers.values()) if (p.id !== except) send(p.ws, msg); };

function discordNames(guild, m) {
  const ch = m.channelId && guild.channels.cache.get(m.channelId);
  return ch ? [...ch.members.values()].filter((x) => !x.user.bot).map((x) => ({ id: x.id, name: x.displayName, avatar: x.displayAvatarURL({ size: 128, extension: 'png' }) })) : []; // wer im Discord-Kanal sitzt, mit Profilbild
}

/** Legt ein Meeting an. opts: { name, open (Sprachkanal für alle Mitglieder sichtbar), discord (Sprachkanal anlegen) }. Gibt den Eintrag zurück. */
export async function createMeeting(guild, member, { name, open = false, discord = true }) {
  const title = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'Meeting';
  const id = randomBytes(9).toString('hex').slice(0, 12);
  const m = { id, name: title, by: member.id, byName: member.displayName, at: Date.now(), channelId: null, open: !!open, ended: false };
  if (discord) {
    const allow = [P.ViewChannel, P.Connect, P.Speak, P.UseVAD, P.Stream];
    m.channelId = (await guild.channels.create({
      name: `Meeting · ${title}`.slice(0, 100), type: ChannelType.GuildVoice, parent: state.channels.catOffice ?? state.channels.catSupport ?? null,
      permissionOverwrites: [
        open ? { id: guild.id, allow } : { id: guild.id, deny: [P.ViewChannel] },
        ...STAFF.filter((k) => state.roles[k]).map((k) => ({ id: state.roles[k], allow })),
        { id: guild.members.me.id, allow: [...allow, P.MoveMembers] },
      ],
      reason: `Meeting von ${member.user.tag}`,
    }).catch((err) => { console.error('[meet] Kanal:', err.message); return null; }))?.id ?? null;
  }
  state.meets[id] = m; save();
  if (m.channelId) startBridge(guild, m).catch((err) => console.error('[meet] Brücke:', err.message));
  return m;
}

export async function endMeeting(guild, id) {
  const m = state.meets[id];
  if (!m || m.ended) return false;
  m.ended = true; save();
  const r = rooms.get(id);
  if (r) { broadcast(r, { t: 'ended' }); for (const p of r.peers.values()) try { p.ws.close(1000, 'beendet'); } catch { /* egal */ } stopBridge(r); rooms.delete(id); }
  if (m.channelId) await guild.channels.cache.get(m.channelId)?.delete('Meeting beendet').catch(() => {});
  return true;
}

export function roomInfo(guild, id) {
  const m = state.meets[id];
  if (!m) return null;
  const r = rooms.get(id);
  return { id, name: m.name, ended: m.ended, byName: m.byName, people: r ? r.peers.size : 0, max: MAX_PEERS, discord: m.channelId ? discordNames(guild, m) : null, bridge: !!r?.bridge, full: !!r && r.peers.size >= MAX_PEERS };
}

// ---------- Brücke Discord <-> Browser ----------
export const isBridging = (guildId) => [...rooms.values()].some((r) => r.bridge && r.bridge.guildId === guildId);

async function startBridge(guild, m) {
  const ch = guild.channels.cache.get(m.channelId);
  if (!ch || getVoiceConnection(guild.id)) return; // Bot ist schon woanders: Meeting läuft ohne Brücke
  const r = roomOf(m.id);
  const conn = joinVoiceChannel({ channelId: ch.id, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator, selfDeaf: false });
  try { await entersState(conn, VoiceConnectionStatus.Ready, 20_000); } catch { conn.destroy(); return; }
  const player = createAudioPlayer(); conn.subscribe(player);
  const toDiscord = new Mixer(), toWeb = new Mixer();
  let out = null, lastOut = 0;
  const heard = new Set();
  const listen = (uid) => {
    if (heard.has(uid) || guild.members.cache.get(uid)?.user.bot) return;
    heard.add(uid);
    const opus = conn.receiver.subscribe(uid, { end: { behavior: EndBehaviorType.AfterSilence, duration: 800 } });
    const dec = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });
    let talking = false;
    const done = () => { heard.delete(uid); if (talking) broadcast(r, { t: 'speak', id: uid, on: false }); talking = false; };
    opus.on('error', done); dec.on('error', done); dec.on('end', done);
    dec.on('data', (c) => { if (!talking) { talking = true; broadcast(r, { t: 'speak', id: uid, on: true }); } toWeb.push(uid, down(c)); });
    opus.pipe(dec);
  };
  conn.receiver.speaking.on('start', listen);
  const tick = setInterval(() => {
    const web = toDiscord.pull(320);
    if (web) {
      if (!out) { out = new PassThrough(); player.play(createAudioResource(out, { inputType: StreamType.Raw })); }
      out.write(up(web)); lastOut = Date.now();
    } else if (out && Date.now() - lastOut > 800) { out.end(); out = null; }
    const dis = toWeb.pull(320);
    if (dis) { const frame = Buffer.from(dis.buffer, dis.byteOffset, dis.byteLength); for (const p of r.peers.values()) try { if (p.ws.readyState === 1) p.ws.send(frame, { binary: true }); } catch { /* weg */ } }
  }, 20);
  conn.on(VoiceConnectionStatus.Disconnected, async () => {
    try { await Promise.race([entersState(conn, VoiceConnectionStatus.Signalling, 5_000), entersState(conn, VoiceConnectionStatus.Connecting, 5_000)]); } catch { stopBridge(r); }
  });
  r.bridge = { guildId: guild.id, conn, player, toDiscord, tick };
  broadcast(r, { t: 'bridge', on: true });
}

function stopBridge(r) {
  if (!r.bridge) return;
  clearInterval(r.bridge.tick);
  try { r.bridge.player.stop(); r.bridge.conn.destroy(); } catch { /* war schon weg */ }
  r.bridge = null;
  broadcast(r, { t: 'bridge', on: false });
}

// ---------- Ausschluss doppelter Teilnahme: Discord-Seite ----------
/** Bei jedem Sprachkanal-Wechsel: Wer im Browser im Meeting ist und in den Meeting-Kanal geht, fliegt wieder raus. Browser bekommen die Namen im Kanal. */
export async function onMeetVoice(oldS, newS) {
  for (const id of new Set([oldS.channelId, newS.channelId].filter(Boolean))) {
    const [mid, m] = Object.entries(state.meets).find(([, x]) => x.channelId === id && !x.ended) ?? [];
    if (!m) continue;
    const r = rooms.get(mid);
    if (!r) continue;
    if (newS.channelId === id && !newS.member.user.bot && [...r.peers.values()].some((p) => p.discordId === newS.member.id)) {
      await newS.member.voice.disconnect('Du bist schon im Meeting im Browser').catch(() => {});
      await newS.member.send('Du bist schon im Browser im Meeting. Du kannst nicht gleichzeitig im Discord-Sprachkanal sein. Bleib im Browser oder verlasse ihn und komm dann in den Kanal.').catch(() => {});
    }
    broadcast(r, { t: 'discord', users: discordNames(newS.guild, m) });
  }
}

// ---------- WebSocket: Signale, Chat, Ton ----------
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** Hängt den WebSocket an den HTTP-Server. idOf(req) liefert die Discord-ID aus dem Anmelde-Cookie oder null. */
export function attachMeet(server, guild, idOf) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {}); // abgebrochene Verbindung
    const m = /^\/ws\/meet\/([a-z0-9]{12})$/.exec(req.url.split('?')[0]); // ohne new URL(): eine kaputte Adresse würde hier den ganzen Bot beenden
    let ok = !!m && meetEnabled();
    try { if (ok) ok = new URL(req.headers.origin ?? '').host === req.headers.host; } catch { ok = false; } // nur von unserer eigenen Seite
    if (!ok) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, m[1]));
  });
  wss.on('connection', (ws, req, id) => {
    const meeting = state.meets[id];
    if (!meeting || meeting.ended) { send(ws, { t: 'error', code: 'ended', text: 'Dieses Meeting ist beendet oder gibt es nicht.' }); return ws.close(); }
    const room = roomOf(id);
    const discordId = idOf(req);
    let me = null;
    let chatAt = [];
    ws.on('message', (data, isBinary) => {
      try {
        if (isBinary) { // Ton aus dem Browser (16 kHz Mono, 320 Samples) für die Brücke
          if (me && room.bridge && data.length >= 2 && data.length <= 1280) room.bridge.toDiscord.push(me.id, new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length - (data.length % 2))));
          return;
        }
        const msg = JSON.parse(data.toString());
        if (!me) {
          if (msg.t !== 'join') return;
          const name = clean(msg.name, 40);
          if (!name) return send(ws, { t: 'error', code: 'name', text: 'Bitte gib einen Namen an.' });
          if (room.peers.size >= MAX_PEERS) { send(ws, { t: 'error', code: 'full', text: `Das Meeting ist voll (höchstens ${MAX_PEERS} im Browser).` }); return ws.close(); }
          if (discordId) {
            const vm = guild.members.cache.get(discordId);
            if (meeting.channelId && vm?.voice.channelId === meeting.channelId) { send(ws, { t: 'error', code: 'discord', text: 'Du bist schon im Discord-Sprachkanal dieses Meetings. Bleib dort oder verlasse ihn zuerst.' }); return ws.close(); }
            if ([...room.peers.values()].some((p) => p.discordId === discordId)) { send(ws, { t: 'error', code: 'double', text: 'Du bist mit diesem Konto schon im Meeting (anderer Tab oder Gerät).' }); return ws.close(); }
          }
          me = { id: randomBytes(5).toString('hex'), ws, name, discordId, avatar: discordId ? guild.members.cache.get(discordId)?.displayAvatarURL({ size: 128, extension: 'png' }) ?? null : null };
          room.peers.set(me.id, me); room.emptySince = 0;
          send(ws, { t: 'welcome', id: me.id, name: meeting.name, peers: peersOut(room).filter((p) => p.id !== me.id), bridge: !!room.bridge, discord: meeting.channelId ? discordNames(guild, meeting) : null });
          broadcast(room, { t: 'peer-join', id: me.id, name, avatar: me.avatar }, me.id);
          return;
        }
        if (msg.t === 'signal') { const to = room.peers.get(String(msg.to)); if (to && JSON.stringify(msg.data ?? '').length < 30_000) send(to.ws, { t: 'signal', from: me.id, data: msg.data }); }
        else if (msg.t === 'chat') {
          const text = clean(msg.text, 500), now = Date.now();
          chatAt = chatAt.filter((x) => now - x < 10_000);
          if (!text || chatAt.length >= 8) return;
          chatAt.push(now);
          broadcast(room, { t: 'chat', from: me.id, name: me.name, text, at: now });
        } else if (msg.t === 'state') broadcast(room, { t: 'state', from: me.id, mic: !!msg.mic, cam: !!msg.cam, screen: !!msg.screen }, me.id);
      } catch { /* kaputte Nachricht: ignorieren */ }
    });
    ws.on('close', () => {
      if (!me) return;
      room.peers.delete(me.id);
      broadcast(room, { t: 'peer-leave', id: me.id });
      if (!room.peers.size) room.emptySince = Date.now();
    });
    ws.on('error', () => {});
  });
  // Leere Meetings (niemand im Browser, niemand im Discord-Kanal) enden nach 15 Minuten, Meetings ohne Besuch nach 6 Stunden
  setInterval(() => {
    for (const [id, m] of Object.entries(state.meets)) {
      if (m.ended) continue;
      const r = rooms.get(id), idle = !r || !r.peers.size, nobody = !m.channelId || !discordNames(guild, m).length;
      if (idle && nobody && Date.now() - (r?.emptySince || m.at) > (r ? 15 : 360) * 60_000) endMeeting(guild, id).catch(console.error);
    }
  }, 60_000).unref();
}

// ---------- /meeting ----------
export async function meetCommand(i) {
  if (!meetEnabled()) return i.reply(ephemeral('Meet ist aus: MEET_URL fehlt in der .env des Bots.'));
  if (!teamCheck(i.member)) return i.reply(ephemeral('Meetings legt das Team an.'));
  await i.deferReply({ flags: 64 });
  const sub = i.options.getSubcommand();
  if (sub === 'ende') {
    const list = Object.values(state.meets).filter((m) => !m.ended && (m.by === i.user.id || i.memberPermissions?.has(P.ManageChannels)));
    for (const m of list) await endMeeting(i.guild, m.id);
    return i.editReply(list.length ? `${list.length} Meeting(s) beendet.` : 'Du hast gerade kein offenes Meeting.');
  }
  const m = await createMeeting(i.guild, i.member, { name: i.options.getString('name'), open: i.options.getBoolean('alle') ?? false, discord: true });
  const url = meetUrl(m.id);
  await i.channel.send(card({
    sections: [`### Meeting: ${m.name}\nGestartet von <@${i.user.id}>.\n**Im Browser:** ${url}\n${m.channelId ? `**In Discord:** <#${m.channelId}>\nBeide Seiten hören sich. Wer im Discord-Kanal ist, kann nicht zusätzlich im Browser sein und umgekehrt.` : 'Nur im Browser.'}\nDer Browser-Link funktioniert für alle, auch ohne Discord und ohne Team.`],
    rows: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Im Browser beitreten').setURL(url))],
  })).catch(console.error);
  return i.editReply(`Das Meeting läuft: ${url}`);
}
