// Beta-Portal (beta.ayvo-home.eu bzw. /beta): eigene Seite für Beta-Tester, getrennt vom Team-Panel.
// Tester melden Fehler und Ideen, sehen ihre Meldungen mit Status, bekannte Fehler und die Beta-Versionen.
// Die Entwicklung bearbeitet die Meldungen im Entwickler-Dashboard unter „Beta-Feedback“.
import { addTask, canDev } from './devboard.js';
import { betaStatusText } from './beta.js';
import { save, state } from './ui.js';

state.betaReports ??= {}; // Nummer -> { kind, title, text, version, device, status, by, byName, at, updatedAt, note, task }
export const REPORT_STATUS = { new: 'Neu', confirmed: 'Bestätigt', doing: 'In Arbeit', fixed: 'Behoben', rejected: 'Abgelehnt' };
const KINDS = { bug: 'Fehler', idea: 'Idee' };
const KNOWN = ['confirmed', 'doing']; // erscheinen für alle Tester unter „Bekannte Fehler“
const str = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);

export const isTester = (m) => m.roles.cache.has(state.roles.beta);
export const canBeta = (m) => isTester(m) || canDev(m); // die Entwicklung sieht das Portal mit

/** /api/beta (Sitzung des Portals): GET Übersicht, POST { title, text, kind, version, device } neue Meldung. */
export function betaApi(method, body, me) {
  // Noch kein Tester: sagt, wie es mit der eigenen Bewerbung steht
  if (!canBeta(me)) return [403, { error: `Das Beta-Portal ist nur für Beta-Tester. ${betaStatusText(me.id) ?? 'Bewirb dich im Discord in #beta-bewerbung.'}` }];
  if (method === 'GET') {
    const all = Object.entries(state.betaReports).map(([num, r]) => ({ num: Number(num), ...r }));
    return [200, {
      me: { name: me.displayName, avatar: me.displayAvatarURL({ size: 64 }), team: canDev(me) },
      statuses: REPORT_STATUS, kinds: KINDS,
      mine: all.filter((r) => r.by === me.id).sort((a, b) => b.at - a.at)
        .map(({ num, kind, title, text, version, device, status, at, updatedAt, note }) => ({ num, kind, title, text, version, device, status, at, updatedAt, note })),
      // Ohne Namen: andere Tester sehen nur, dass es bekannt ist
      known: all.filter((r) => r.kind === 'bug' && KNOWN.includes(r.status)).sort((a, b) => b.updatedAt - a.updatedAt)
        .map(({ num, title, version, status, updatedAt, note }) => ({ num, title, version, status, updatedAt, note })),
      versions: (state.changelogs ?? []).filter((c) => (c.channels ?? []).some((n) => n.includes('beta')) && c.fields).slice(0, 10),
    }];
  }
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  const title = str(body.title, 120);
  const text = str(body.text, 3000);
  if (title.length < 4 || text.length < 10) return [400, { error: 'Bitte Titel (ab 4 Zeichen) und Beschreibung (ab 10 Zeichen) ausfüllen.' }];
  const mine = Object.values(state.betaReports).filter((r) => r.by === me.id && Date.now() - r.at < 3_600_000).length;
  if (mine >= 10) return [429, { error: 'Du hast in der letzten Stunde schon 10 Meldungen geschickt. Bitte später weiter.' }];
  const num = (state.betaReportCount = (state.betaReportCount ?? 0) + 1);
  state.betaReports[num] = { kind: KINDS[body.kind] ? body.kind : 'bug', title, text, version: str(body.version, 30), device: str(body.device, 80),
    status: 'new', by: me.id, byName: me.displayName, at: Date.now(), updatedAt: Date.now(), note: '', task: null };
  save();
  return [200, { ok: true, num }];
}

/** Für das Entwickler-Dashboard: alle Meldungen mit Namen. */
export const betaReportsForDev = () => Object.entries(state.betaReports).map(([num, r]) => ({ num: Number(num), ...r })).sort((a, b) => b.at - a.at);

/** Entwickler-Dashboard: Status oder Hinweis setzen, oder Aufgabe daraus machen. */
export function betaReportUpdate(body, me) {
  const r = state.betaReports[Number(body.num)];
  if (!r) return 'Diese Meldung gibt es nicht mehr.';
  if (body.status !== undefined) { if (!REPORT_STATUS[body.status]) return 'Unbekannter Status'; r.status = body.status; }
  if (body.note !== undefined) r.note = str(body.note, 500);
  if (body.task && !r.task) {
    r.task = addTask({ title: `${r.kind === 'idea' ? 'Beta-Idee' : 'Beta-Fehler'} #${body.num}: ${r.title}`.slice(0, 100),
      text: `${r.text}${r.version ? `\n\nVersion: ${r.version}` : ''}${r.device ? `\nGerät: ${r.device}` : ''}`, priority: r.kind === 'bug' ? 'high' : 'medium', by: me.id, byName: me.displayName });
    if (r.status === 'new') r.status = 'confirmed';
  }
  r.updatedAt = Date.now();
  save();
  return null;
}
