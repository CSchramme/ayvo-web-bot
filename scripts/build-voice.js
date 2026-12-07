// Erzeugt die Warteraum-Ansagen mit ElevenLabs. Braucht ELEVENLABS_API_KEY (.env) und ffmpeg im PATH.
// Aufruf: npm run voice. Ergebnis: assets/voice/*.ogg (Ogg Opus, 48 kHz), Gong vorangestellt.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

try { process.loadEnvFile(); } catch { /* keine .env: Variablen kommen aus der Umgebung */ }
const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) throw new Error('ELEVENLABS_API_KEY fehlt. In .env eintragen.');

// Deutsche Stimmen im Konto: WC Elena h8PCn0HukMaFj1sJwcjY, WC David kaGxVtjLwllv1bi2GFag,
// WC Lennard HNYELfQMgCeL9N0RGyxo, WC Helmut dFA3XRddYScy6ylAYTIO
const VOICE = process.env.ELEVENLABS_VOICE_ID || 'h8PCn0HukMaFj1sJwcjY';
const TEXTS = {
  warteraum: 'Guten Tag und willkommen beim Support. <break time="0.5s" /> Bitte haben Sie einen Moment Geduld. <break time="0.3s" /> Ein Support-Mitarbeiter ist bereits auf dem Weg zu Ihnen.',
  erinnerung: 'Vielen Dank für Ihre Geduld. <break time="0.3s" /> Sie werden in Kürze mit einem Support-Mitarbeiter verbunden.',
};

// Gong: zwei weiche Glockentöne (E5, C5) mit Oberton und Ausklang
const GONG = "aevalsrc='0.22*(sin(2*PI*659.25*t)+0.3*sin(2*PI*1318.5*t))*exp(-4.5*t)" +
  "+0.22*gte(t,0.38)*(sin(2*PI*523.25*(t-0.38))+0.3*sin(2*PI*1046.5*(t-0.38)))*exp(-4.5*(t-0.38))':s=48000:d=1.5";
const FILTER = '[0:a]aformat=sample_fmts=fltp:channel_layouts=mono[g];' +
  '[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[s];' +
  '[g][s]concat=n=2:v=0:a=1,adelay=300,apad=pad_dur=0.8,loudnorm=I=-18:TP=-2:LRA=9,aresample=48000,pan=stereo|c0=c0|c1=c0[out]';

const out = fileURLToPath(new URL('../assets/voice/', import.meta.url));
mkdirSync(out, { recursive: true });

for (const [name, text] of Object.entries(TEXTS)) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.6, similarity_boost: 0.8, style: 0.1, use_speaker_boost: true, speed: 0.95 },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`);
  const mp3 = join(tmpdir(), `ayvo-${name}.mp3`);
  writeFileSync(mp3, Buffer.from(await res.arrayBuffer()));
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', GONG, '-i', mp3,
    '-filter_complex', FILTER, '-map', '[out]', '-c:a', 'libopus', '-b:a', '96k', join(out, `${name}.ogg`)], { stdio: 'inherit' });
  console.log(`assets/voice/${name}.ogg`);
}
