// Macht aus Knöpfen, Menüs, Befehlen und Panel-Aufrufen lesbare Einträge für die Beobachtung (beobachtung.js).
// Festgehalten wird, was die Person bedient hat. Inhalte von Formularen, Passwörter und Texte aus dem Panel stehen hier bewusst nie.
import { ROLES, TICKET_TYPES } from './config.js';
import { state } from './ui.js';

const kurz = (s, n = 100) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
/** Überschriften ohne Markdown, Discord-Emojis und Erwähnungs-Codes */
const schlicht = (s) => kurz(String(s ?? '').split('\n').find((z) => z.trim())?.replace(/<a?:\w+:\d+>/g, '').replace(/<[@#][!&]?\d+>/g, '').replace(/^[#>\s-]+/, '').replace(/[*_`~|]/g, ''), 80);
const personName = (guild, id) => guild?.members?.cache?.get(id)?.displayName ?? null;
const rollenName = (guild, x) => guild?.roles?.cache?.get(x)?.name ?? ROLES.find((r) => r.key === x)?.name ?? null;

// ---------- Discord ----------
const FORMULARE = [
  [/^beta:submit/, 'Beta-Tester werden'], [/^complaint:reply:(\w+)/, (m) => `Antwort auf Beschwerde #${m[1]}`], [/^announce/, 'Ankündigung'], [/^changelog/, 'Changelog'],
  [/^antrag:ja:(\w+)/, (m) => `Antrag ${m[1]} genehmigen`], [/^antrag:nein:(\w+)/, (m) => `Antrag ${m[1]} ablehnen`], [/^devtask:submit/, 'Testaufgabe abgeben'], [/^teamform:submit/, 'Team-Update'], [/^ticket:create:(\w+)/, (m) => `Neues Ticket: ${TICKET_TYPES?.[m[1]]?.label ?? m[1]}`],
];
/** Erste Textzeile der Nachricht, an der ein Knopf hängt */
function titelDer(msg) {
  const such = (liste) => { for (const c of liste ?? []) { const t = typeof c.content === 'string' ? schlicht(c.content) : ''; if (t) return t; const innen = such(c.components); if (innen) return innen; } return ''; };
  return such(msg?.components) || schlicht(msg?.embeds?.[0]?.title) || schlicht(msg?.content);
}
/** Person, um die es bei einem Knopf geht: viele Kennungen enden auf deren Discord-ID */
const betrifft = (i) => { const id = String(i.customId ?? '').match(/\d{17,20}/)?.[0]; return id && id !== i.user?.id ? personName(i.guild, id) : null; };
const optionen = (i, liste) => (liste ?? []).flatMap((o) => (o.options ? optionen(i, o.options) : [`${o.name}: ${kurz(o.member?.displayName ?? o.user?.displayName ?? o.user?.username ?? o.role?.name ?? (o.channel?.name ? `#${o.channel.name}` : o.attachment?.name) ?? (o.value === true ? 'ja' : o.value === false ? 'nein' : o.value), 120)}`]));

/** Interaktion -> { art, text, ort, detail, link, id }. null: gehört nicht ins Protokoll (Vorschläge beim Tippen). */
export function lesbareInteraktion(i) {
  if (i.isAutocomplete?.()) return null;
  const link = i.channelId && i.guildId ? `https://discord.com/channels/${i.guildId}/${i.channelId}${i.message?.id ? `/${i.message.id}` : ''}` : null;
  const basis = { ort: i.channel?.name ? `#${i.channel.name}` : null, link, id: i.customId ?? null }, k = i.component ?? null;
  // Teambeschwerden sind vertraulich zugesagt: nur dass etwas bedient wurde, nicht was
  if (/^complaint:(open|submit)/.test(i.customId ?? '')) return { art: i.isModalSubmit?.() ? 'Formular' : 'Knopf', text: i.isModalSubmit?.() ? 'Vertrauliches Formular abgeschickt' : 'Vertraulichen Knopf gedrückt' };
  const detail = (...teile) => teile.filter(Boolean).join(' · ') || null, auf = titelDer(i.message), wen = betrifft(i), bei = [auf && `bei „${auf}“`, wen && `betrifft ${wen}`];
  if (i.isChatInputCommand?.()) {
    let d = i.options?.data ?? []; const name = [i.commandName]; while (d[0]?.options && (d[0].type === 1 || d[0].type === 2)) { name.push(d[0].name); d = d[0].options; }
    return { ...basis, art: 'Befehl', text: `Befehl /${name.join(' ')}`, detail: detail(...optionen(i, d)), id: `/${name.join(' ')}` };
  }
  if (i.isContextMenuCommand?.()) return { ...basis, art: 'Befehl', text: `Rechtsklick-Befehl „${i.commandName}“`, id: i.commandName };
  if (i.isButton?.()) { const name = kurz(k?.label) || k?.emoji?.name || i.customId; return { ...basis, art: 'Knopf', text: `Knopf „${name}“ gedrückt`, detail: detail(...bei) }; }
  if (i.isModalSubmit?.()) { const f = FORMULARE.find(([r]) => r.test(i.customId)), m = f && i.customId.match(f[0]); return { ...basis, art: 'Formular', text: `Formular „${f ? (typeof f[1] === 'function' ? f[1](m) : f[1]) : i.customId}“ abgeschickt`, detail: detail(wen && `betrifft ${wen}`) }; }
  if (i.isAnySelectMenu?.()) {
    const namen = (i.values ?? []).map((v) => k?.options?.find?.((o) => o.value === v)?.label ?? i.members?.get?.(v)?.displayName ?? i.users?.get?.(v)?.username ?? i.roles?.get?.(v)?.name ?? (i.channels?.get?.(v)?.name ? `#${i.channels.get(v).name}` : v));
    return { ...basis, art: 'Auswahl', text: namen.length ? `Ausgewählt: ${namen.map((n) => `„${kurz(n, 60)}“`).join(', ')}` : 'Auswahl geleert', detail: detail(k?.placeholder && `Menü „${kurz(k.placeholder)}“`, ...bei) };
  }
  return { ...basis, art: 'Interaktion', text: 'Interaktion' };
}

// ---------- Panel ----------
const ticket = (id) => { const t = state.tickets?.[id]; return t?.num ? `Ticket #${t.num}` : 'Ticket'; };
const datei = (id) => { const f = state.drive?.files?.[id] ?? state.drive?.folders?.[id]; return f?.name ? `„${kurz(f.name, 60)}“` : 'Datei'; };
const wahl = (o, k, sonst) => o[k ?? ''] ?? sonst;
// [Muster, Bereich, (Treffer, POST?) -> Text]. Der erste Treffer gilt.
const PANEL = [
  [/^\/api\/tickets\/(\d+)(?:\/([\w-]+))?/, 'Tickets', (m) => `${ticket(m[1])} ${wahl({ '': 'angesehen', reply: 'beantwortet', claim: 'übernommen', unclaim: 'abgegeben', close: 'geschlossen', 'close-request': 'zum Schließen angefragt', assign: 'zugewiesen' }, m[2], m[2])}`],
  [/^\/api\/drive\/upload/, 'Drive', () => 'Datei hochgeladen'],
  [/^\/api\/drive\/(folder|newfile)/, 'Drive', (m) => (m[1] === 'folder' ? 'Ordner angelegt' : 'Neue Datei angelegt')],
  [/^\/api\/drive\/(\w+)\/(\w+)/, 'Drive', (m) => `${datei(m[1])} ${wahl({ share: 'geteilt oder Freigabe beendet', delete: 'gelöscht', download: 'heruntergeladen', rename: 'umbenannt', move: 'verschoben', text: 'gelesen', save: 'bearbeitet und gespeichert' }, m[2], m[2])}`],
  [/^\/api\/drive$/, 'Drive', () => 'Drive geöffnet'],
  [/^\/api\/vault\/\w+\/(reveal|delete)/, 'Passwörter', (m) => (m[1] === 'reveal' ? 'Passwort angezeigt' : 'Passwort-Eintrag gelöscht')],
  [/^\/api\/vault/, 'Passwörter', (m, p) => (p ? 'Passwort-Eintrag gespeichert' : 'Passwortliste geöffnet')],
  [/^\/api\/legal\/\w+\/(download|delete)/, 'Rechtliches', (m) => (m[1] === 'download' ? 'Dokument heruntergeladen' : 'Dokument gelöscht')],
  [/^\/api\/legal(?:\/(upload|email|nda))?/, 'Rechtliches', (m) => wahl({ '': 'Rechtliches geöffnet', upload: 'Dokument hochgeladen', email: 'Dokument per E-Mail geschickt', nda: 'Geheimhaltungsvereinbarung geöffnet' }, m[1])],
  [/^\/api\/mail(?:\/([\w/-]+))?/, 'Mail', (m, p) => (p ? `Mail-Aktion: ${m[1] ?? 'speichern'}` : wahl({ '': 'Postfach geöffnet', html: 'E-Mail gelesen', file: 'E-Mail-Anhang geöffnet', contacts: 'Kontakte geöffnet' }, m[1], `Postfach: ${m[1]}`))],
  [/^\/api\/messages(?:\/(\w+))?/, 'Nachrichten', (m) => wahl({ '': 'Nachrichten geöffnet', send: 'Nachricht über den Bot geschickt', load: 'Nachricht zum Bearbeiten geladen', edit: 'Bot-Nachricht geändert', texts: 'Textvorlagen geändert' }, m[1])],
  [/^\/api\/automod(?:\/(\w+))?/, 'AutoMod', (m) => wahl({ '': 'AutoMod geöffnet', rule: 'AutoMod-Regel geändert', words: 'Gesperrte Wörter geändert', unwarn: 'Verwarnung entfernt', raid: 'Raid-Schutz geändert', raidend: 'Raid-Schutz beendet', spam: 'Spam-Schutz geändert' }, m[1])],
  [/^\/api\/giveaways(?:\/\w+\/(\w+))?/, 'Giveaways', (m, p) => wahl({ end: 'Giveaway ausgelost', stop: 'Giveaway abgebrochen', reroll: 'Neue Gewinner gezogen' }, m[1], p ? 'Giveaway gestartet' : 'Giveaways geöffnet')],
  [/^\/api\/team\/data(?:\.csv|\/(\w+))?/, 'Teamdaten', (m) => (m[0].endsWith('.csv') ? 'Teamdaten als CSV exportiert' : wahl({ '': 'Teamdaten geöffnet', edit: 'Teamdaten geändert', request: 'Alle um Prüfung der Teamdaten gebeten' }, m[1]))],
  [/^\/api\/team\/role/, 'Team', () => 'Team-Rolle geändert'],
  [/^\/api\/team\/away(\/end)?/, 'Team', (m) => (m[1] ? 'Abwesenheit beendet' : 'Abwesenheit eingetragen')],
  [/^\/api\/team$/, 'Team', () => 'Teamliste geöffnet'],
  [/^\/api\/server\/update/, 'Team', () => 'Server-Update gestartet'],
  [/^\/api\/zugang\/(\w+)/, 'Rechte', (m) => wahl({ start: 'E-Mail-Zugang: Code verschickt', code: 'E-Mail-Zugang: Code bestätigt', setzen: 'E-Mail-Zugang: Einmalpasswort gesetzt' }, m[1], 'E-Mail-Zugang')],
  [/^\/api\/access/, 'Rechte', (m, p) => (p ? 'Rechte geändert' : 'Rechte geöffnet')],
  [/^\/api\/updates(?:\/(\w+))?/, 'Updates', (m, p) => wahl({ templates: 'Update-Vorlagen geöffnet', ai: 'Update-Text von der KI schreiben lassen' }, m[1], p ? 'Update veröffentlicht' : 'Updates geöffnet')],
  [/^\/api\/ai\/(\w+)/, 'Ayvo AI', (m) => wahl({ chat: 'Ayvo AI etwas gefragt', image: 'Bild mit Ayvo AI erstellt' }, m[1], `Ayvo AI: ${m[1]}`)],
  [/^\/api\/applications/, 'Bewerbungen', (m, p) => (p ? 'Bewerbung bearbeitet' : 'Bewerbungen geöffnet')],
  [/^\/api\/beta\/nda/, 'Beta', () => 'Beta-Geheimhaltungsvereinbarung geöffnet'],
  [/^\/api\/beta/, 'Beta', (m, p) => (p ? 'Beta-Bewerbung bearbeitet' : 'Beta geöffnet')],
  [/^\/api\/devices/, 'App und Geräte', (m, p) => (p ? 'Gerät verwaltet' : 'Geräte geöffnet')],
  [/^\/api\/appstatus/, 'App und Geräte', (m, p) => (p ? 'App-Status geändert' : 'App-Status geöffnet')],
  [/^\/api\/demo\/access/, 'Demo', () => 'Demo-Zugang geöffnet oder erstellt'],
  [/^\/api\/demo/, 'Demo', (m, p) => (p ? 'Demo geändert' : 'Demo geöffnet')],
  [/^\/api\/waitlist(?:\.csv|\/(\w+))?/, 'Warteliste', (m) => (m[0].endsWith('.csv') ? 'Warteliste als CSV exportiert' : wahl({ '': 'Warteliste geöffnet', preview: 'Wartelisten-Mail angesehen', send: 'Wartelisten-Mail verschickt', resend: 'Bestätigung erneut verschickt' }, m[1]))],
  [/^\/api\/hub(?:\/(.+))?/, 'KI-Hub', (m, p) => (p ? `KI-Hub geändert${m[1] ? `: ${m[1]}` : ''}` : 'KI-Hub geöffnet')],
  [/^\/api\/verwaltung(?:\/(.+))?/, 'Verwaltung', (m, p) => `${p ? 'Verwaltung geändert' : 'Verwaltung geöffnet'}${m[1] ? `: ${m[1]}` : ''}`],
  [/^\/api\/storage/, 'Speicher', (m, p) => (p ? 'Speicher geändert' : 'Speicher geöffnet')],
  [/^\/api\/dev$/, 'Entwicklung', (m, p) => (p ? 'Aufgabe der Entwicklung geändert' : 'Entwicklung geöffnet')],
];
/** Aufruf im Panel -> { art, text, ort, id } */
export function lesbarerAufruf(method, path) {
  const post = method !== 'GET', z = PANEL.find(([r]) => r.test(path)), m = z && path.match(z[0]);
  const art = /\/download$|\.csv$|\/nda$/.test(path) && !post ? 'Download' : post ? 'Aktion' : 'Seite';
  return { art, text: z ? z[2](m, post) ?? `${z[1]}: ${path}` : `${post ? 'Aktion' : 'Seite'} ${path.replace(/^\/api\//, '')}`, ort: z?.[1] ?? 'Panel', id: `${method} ${path}` };
}
// Nur diese Angaben einer Aktion kommen dazu, nie Texte, Codes oder Passwörter
const ANGABEN = { action: 'Aktion', type: 'Art', role: 'Rolle', roleId: 'Rolle', userId: 'Person', status: 'Status', name: 'Name', version: 'Version' };
const WORTE = { add: 'hinzufügen', remove: 'entfernen', create: 'anlegen', delete: 'löschen', update: 'aktualisieren', accept: 'annehmen', decline: 'ablehnen', remind: 'erinnern', assign: 'zuteilen', reply: 'antworten', command: 'Befehl', save: 'speichern', edit: 'ändern', end: 'beenden', true: 'ja', false: 'nein' };
export function lesbareAngaben(body, guild) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return Object.entries(ANGABEN).flatMap(([k, name]) => { const v = body[k]; if (!['string', 'number', 'boolean'].includes(typeof v) || v === '') return []; const s = k === 'userId' ? personName(guild, String(v)) ?? v : name === 'Rolle' ? rollenName(guild, v) ?? v : WORTE[v] ?? v; return [`${name}: ${kurz(s, 80)}`]; }).join(' · ') || null;
}

// ---------- Anzeige, auch für ältere Einträge ohne diese Angaben ----------
const ALT = [[/^Befehl \//, 'Befehl'], [/^Knopf gedrückt$/, 'Knopf'], [/^Formular abgeschickt$/, 'Formular'], [/^Auswahl getroffen$/, 'Auswahl'], [/^Interaktion$/, 'Interaktion']];
/** Eintrag für Anzeige und Export. Gespeichertes bleibt unverändert, ältere Einträge werden nur beim Anzeigen übersetzt. */
export function aufbereitet(v) {
  const basis = { at: v.at, bis: v.bis ?? null, mal: v.mal ?? 1, area: v.area, art: v.art ?? null, text: v.text, ort: v.ort ?? null, detail: v.detail ?? null, link: v.link ?? null, id: v.id ?? null };
  if (v.art) return basis;
  if (v.area === 'web') { const m = v.text.match(/^([A-Z]+) (\/\S*)$/); return m ? { ...basis, ...lesbarerAufruf(m[1], m[2]) } : { ...basis, art: 'Seite' }; }
  if (v.area === 'voice') return { ...basis, art: 'Sprachkanal' };
  if (v.area === 'status') return { ...basis, art: /^Rolle/.test(v.text) ? 'Rolle' : 'Status' };
  const a = ALT.find(([r]) => r.test(v.text));
  if (a) return { ...basis, art: a[1], ...(['Knopf', 'Formular', 'Auswahl'].includes(a[1]) ? { detail: 'Älterer Eintrag: Was genau es war, wurde damals noch nicht gespeichert' } : {}) };
  const m = v.text.match(/^(#\S+|Kanal): ([\s\S]*)$/); return m ? { ...basis, art: 'Nachricht', text: m[2], ort: m[1] === 'Kanal' ? null : m[1] } : { ...basis, art: 'Discord' };
}
