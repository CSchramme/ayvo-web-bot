// Muster für Passwörter, Schlüssel und Zugangsdaten. Nutzen die Dateiprüfung (arbeiter/dateiscan.js) und die Wache in den Dev-Kanälen (devdateien.js).
// sicher: Das Muster ist so eindeutig, dass es praktisch nie etwas anderes ist. Alles andere kann auch ein Platzhalter sein und wird vorher gesiebt.
import { createHash } from 'node:crypto';

const MUSTER = [
  ['Privater Schlüssel', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/g, true],
  ['Discord-Bot-Token', /\b[MNO][A-Za-z\d_-]{23,27}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,45}\b/g, true],
  ['Discord-Webhook', /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d{17,20}\/[\w-]{60,80}/g, true],
  ['GitHub-Token', /\b(?:gh[pousr]_[A-Za-z\d]{36,255}|github_pat_[A-Za-z\d_]{60,255})\b/g, true],
  ['GitLab-Token', /\bglpat-[\w-]{20,}\b/g, true],
  ['AWS-Schlüssel', /\b(?:AKIA|ASIA)[A-Z\d]{16}\b/g, true],
  ['Anthropic-Schlüssel', /\bsk-ant-[\w-]{20,}/g, true],
  ['OpenAI-Schlüssel', /\bsk-(?:proj-|svcacct-)[\w-]{20,}|\bsk-[A-Za-z\d]{48}\b/g, true],
  ['Groq-Schlüssel', /\bgsk_[A-Za-z\d]{40,}\b/g, true],
  ['ElevenLabs-Schlüssel', /\bsk_[a-f\d]{48}\b/g, true],
  ['Hugging-Face-Token', /\bhf_[A-Za-z]{30,}\b/g, true],
  ['Google-API-Schlüssel', /\bAIza[\w-]{35}(?![\w-])/g, true],
  ['Google-OAuth-Geheimnis', /\bGOCSPX-[\w-]{28}\b/g, true],
  ['Stripe-Schlüssel', /\b[rs]k_live_[A-Za-z\d]{20,}\b|\bwhsec_[A-Za-z\d]{30,}\b/g, true],
  ['Slack-Token', /\bxox[abprs]-[\w-]{20,}|https:\/\/hooks\.slack\.com\/services\/T\w+\/B\w+\/\w{20,}/g, true],
  ['Telegram-Bot-Token', /\b\d{8,10}:AA[\w-]{33}\b/g, true],
  ['npm-Token', /\bnpm_[A-Za-z\d]{36}\b/g, true],
  ['SendGrid-Schlüssel', /\bSG\.[\w-]{22}\.[\w-]{43}\b/g, true],
  ['Zugang in einer Adresse', /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|smtps?|ftp|ssh|https?):\/\/[^\s:/@"'`<>]{1,80}:([^\s@/"'`<>]{3,200})@[\w.-]+/gi, false],
  ['Anmelde-Token (JWT)', /\beyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{20,}/g, false],
  ['Passwort oder Schlüssel im Text', /(?:pass(?:wor[dt]|wd|phrase)?|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|auth[_-]?key|private[_-]?key|encryption[_-]?key|kennwort|zugangsdaten)["'`\]]{0,2}\s{0,4}(?::|=>?|:=)\s{0,4}(?:["'`]([^"'`\r\n]{6,200})["'`]|([^\s"'`,;(){}[\]<>]{8,200}))/gi, false],
];
const PLATZHALTER = /^(?:x{3,}|\*{3,}|\.{3,}|-{3,}|(?:dein|your|my|mein|ein|the|some|insert|enter|change|replace|example|beispiel|test|dummy|sample|placeholder|todo|null|none|undefined|true|false|string|secret|password|passwort|token|changeme|geheim)(?:$|[\s_\-.]|\d{1,3}$))/i;
const CODE = /^(?:process\.env|import\.meta|os\.|env[.[(]|getenv|config\.|this\.|self\.|req\.|res\.|body\.|data\.|state\.|options?\.|await |new |function|async |\$\{|\$\(|\$[A-Z_{]|%[A-Z_]+%|<[^>]+>|\{\{|@|\/|\.\/|https?:\/\/[^:]*$)/i;
/** Wie zufällig ist der Text? Bits je Zeichen. */
export function zufall(s) { const n = {}; for (const c of s) n[c] = (n[c] ?? 0) + 1; return -Object.values(n).reduce((a, x) => a + (x / s.length) * Math.log2(x / s.length), 0); }
function echt(w, art) {
  if (PLATZHALTER.test(w) || CODE.test(w) || /^(.)\1+$/.test(w) || /\.\.\.|…|\bexample\b|beispiel/i.test(w)) return false;
  if (art === 'Zugang in einer Adresse') return !/^(?:pass(?:word|wort)?|pw|user|secret|geheim)$/i.test(w);
  if (art !== 'Passwort oder Schlüssel im Text') return true;
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(w)) return false; // Eigenschaft im Code, kein Wert
  if (/\s/.test(w)) return false; // Satz, z.B. eine Beschriftung
  return zufall(w) >= 2.6 && (/\d/.test(w) || /[^A-Za-z\d]/.test(w)) && /[A-Za-z]/.test(w);
}
/** Nur Anfang und Ende zeigen, damit man die Stelle wiederfindet, aber nichts damit anfangen kann. */
export const schwaerze = (w) => (w.length < 12 ? `${w.slice(0, 1)}•••••` : `${w.slice(0, 4)}•••••${w.length > 24 ? w.slice(-2) : ''}`);
const LANG = 100_000;

/** Rückgabe: [{ art, sicher, zeile, probe, umfeld, id }]. probe und umfeld sind geschwärzt. */
export function pruefeText(text, { nurSicher = false } = {}) {
  const out = [];
  for (const [art, re, sicher] of MUSTER) {
    if (nurSicher && !sicher) continue;
    re.lastIndex = 0;
    for (let m, n = 0; n < 100 && (m = re.exec(text)); n++) {
      const w = m.slice(1).find((x) => x !== undefined) ?? m[0];
      if (!sicher && !echt(w, art)) continue;
      if (sicher && /^(.)\1{7,}/.test(w.slice(-10))) continue; // ghp_xxxxxxxx
      if (out.some((f) => f.von < m.index + m[0].length && f.bis > m.index)) continue; // steht schon unter dem genaueren Namen
      out.push({ art, sicher, von: m.index, bis: m.index + m[0].length, w });
    }
  }
  const alle = out.map((f) => f.w);
  return out.sort((a, b) => a.von - b.von).map((f) => {
    let zeile = 1; for (let i = text.indexOf('\n'); i >= 0 && i < f.von; i = text.indexOf('\n', i + 1)) zeile++;
    const ab = text.lastIndexOf('\n', f.von - 1) + 1, ende = text.indexOf('\n', f.bis); let u = text.slice(Math.max(ab, f.von - 60), Math.min(ende < 0 ? text.length : ende, f.bis + 40, LANG + f.von));
    for (const w of alle) u = u.split(w).join(schwaerze(w));
    return { art: f.art, sicher: f.sicher, zeile, probe: f.art === 'Privater Schlüssel' ? '' : schwaerze(f.w), umfeld: u.replace(/[^\x20-\x7e\u00a0-\u024f•]/g, ' ').trim().slice(0, 160), id: createHash('sha256').update(f.w).digest('hex').slice(0, 16) };
  });
}
/** Dateien, die schon ihrem Namen nach Zugangsdaten enthalten. */
export function verdaechtigerName(pfad) {
  const n = String(pfad).split(/[\\/]/).pop().toLowerCase();
  if (/^\.env(?!.*(?:example|sample|beispiel|vorlage|template))/.test(n)) return 'Umgebungsdatei (.env)';
  if (/^id_(?:rsa|ed25519|ecdsa|dsa)$/.test(n) || /\.(?:pem|key|p12|pfx|ppk|jks|keystore)$/.test(n)) return 'Schlüsseldatei';
  if (/\.(?:kdbx|agilekeychain|1pif)$/.test(n)) return 'Passwort-Datenbank';
  if (['.npmrc', '.netrc', '.pgpass', '.git-credentials', 'credentials', 'wp-config.php'].includes(n)) return 'Datei mit Zugangsdaten';
  return null;
}
