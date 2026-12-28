// Beitritt zu einem Sprachkanal mit klarer Diagnose: Woran hängt es, wenn die Tonverbindung nicht zustande kommt?
import { createSocket } from 'node:dgram';
import { randomBytes } from 'node:crypto';
import { VoiceConnectionStatus as S, entersState, joinVoiceChannel } from '@discordjs/voice';

// Stufen des Verbindungsaufbaus in @discordjs/voice (NetworkingStatusCode)
const STAGES = ['Sprach-Server anwählen', 'Anmeldung', 'UDP-Test', 'Verschlüsselung', 'bereit', 'Wiederaufnahme', 'geschlossen'];

/** Kommt UDP überhaupt aus dem Container heraus und zurück? Fragt dazu einen STUN-Server, wie es Browser bei Anrufen tun. */
export function udpWorks({ host = 'stun.cloudflare.com', port = 3478, ms = 3000 } = {}) {
  return new Promise((resolve) => {
    const sock = createSocket('udp4');
    let done = false;
    const end = (ok) => { if (done) return; done = true; clearInterval(again); clearTimeout(cap); sock.close(); resolve(ok); };
    const ask = () => sock.send(Buffer.concat([Buffer.from('000100002112a442', 'hex'), randomBytes(12)]), port, host, (e) => e && end(false));
    const again = setInterval(ask, ms / 3); // einzelne Pakete dürfen verloren gehen
    const cap = setTimeout(() => end(false), ms);
    sock.on('message', () => end(true));
    sock.on('error', () => end(false));
    ask();
  });
}

function attempt(options, ms) {
  const conn = joinVoiceChannel(options);
  const info = { path: [conn.state.status], stage: -1, codes: [], endpoint: '', error: '' };
  const seen = new Set();
  const watch = (net) => { // je Verbindungsaufbau ein eigenes Networking-Objekt
    if (!net || seen.has(net)) return;
    seen.add(net);
    const note = (st) => { if (st.code < 6) info.stage = st.code; info.endpoint = st.connectionOptions?.endpoint ?? info.endpoint; };
    note(net.state);
    net.on('stateChange', (_, now) => note(now));
    net.prependListener('close', (code) => info.codes.push(code));
  };
  conn.on('stateChange', (_, now) => { if (info.path.length < 40) info.path.push(now.status); watch(now.networking); });
  conn.on('error', (err) => { info.error = err.message; });
  return entersState(conn, S.Ready, ms).then(() => ({ conn, info }), () => {
    if (conn.state.status !== S.Destroyed) conn.destroy();
    return { conn: null, info };
  });
}

/** Klartext zum Fehlschlag. */
export async function explain({ stage, codes, endpoint, error }, probe = udpWorks) {
  const code = codes.at(-1);
  if (stage < 0) return 'Discord hat auf den Beitritt nicht geantwortet. Prüfe die Rechte des Bots in diesem Kanal und versuche es noch einmal.';
  if (code >= 4000) return `Discords Sprach-Server hat die Verbindung abgelehnt (Code ${code}). An der Firewall liegt es nicht.`;
  if (stage === 0) return `Der Server erreicht Discords Sprach-Server nicht (${endpoint || 'Adresse unbekannt'}). Die Firewall muss ausgehendes TCP dorthin erlauben, auch auf anderen Ports als 443.${error ? ` Fehler: ${error}` : ''}`;
  if (stage === 1) return 'Discords Sprach-Server ist erreichbar, antwortet aber nicht auf die Anmeldung. Versuche es in ein paar Minuten noch einmal.';
  if (stage === 2) {
    return await probe()
      ? 'UDP funktioniert auf dem Server allgemein, aber Discords Sprach-Server antwortet nicht. Die Firewall muss UDP zu den Ports 19294 bis 19344 und 50000 bis 65535 erlauben und die Antworten hereinlassen.'
      : 'Auf dem Server kommt gar kein UDP durch. Die Firewall (beim Anbieter oder auf dem Server) muss ausgehendes UDP erlauben und die Antworten hereinlassen.';
  }
  return `Die Verbindung steht, aber die Verschlüsselung kommt nicht zustande.${error ? ` Fehler: ${error}` : ''} An der Firewall liegt es nicht.`;
}

/** Tritt bei, bei Misserfolg ein zweites Mal mit komplett neuer Verbindung. Rückgabe: { conn } oder { why } als Satz für die Person. */
export async function joinVoice(options, { ms = 15_000, probe, tag = 'sprache' } = {}) {
  let last;
  for (let n = 1; n <= 2; n++) {
    const { conn, info } = await attempt(options, ms);
    if (conn) return { conn };
    last = info;
    console.error(`[${tag}] Beitritt zu ${options.channelId} gescheitert, Versuch ${n}: ${info.path.join(' > ')} | Stufe: ${STAGES[info.stage] ?? 'keine Antwort'}` +
      `${info.endpoint ? ` | ${info.endpoint}` : ''}${info.codes.length ? ` | Codes ${info.codes.join(', ')}` : ''}${info.error ? ` | ${info.error}` : ''}`);
  }
  const why = await explain(last, probe);
  console.error(`[${tag}] ${why}`);
  return { why };
}
