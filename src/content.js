// Alle Texte der Panels. Nach Änderungen /setup erneut ausführen: die Panels werden aktualisiert.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { APPLY_EVERYONE, APPLY_REQUIREMENTS, ASK_NEXT, CONTACTS, DUTIES, GUILD_ID, LINKS, ROLES, TEAMS, TICKET_TYPES, WARN_DAYS, WARN_STEPS } from './config.js';
import { minutes } from './automod.js';
import { dateienUrl } from './devdateien.js';
import { PARAGRAF } from './teamgesetz.js';
import { button, card, em, gesetzUrl, state, webUrl } from './ui.js';

const ch = (k) => `<#${state.channels[k]}>`;
const row = (...b) => new ActionRowBuilder().addComponents(...b);

export const welcomePanel = () => card({
  header: 'willkommen',
  sections: [
    `## ${em('ayvo')} Willkommen bei Ayvo\n` +
    'Ayvo ist die ruhige Oberfläche für Home Assistant: Licht, Klima, Energie und Automatisierung an einem Ort, ' +
    'zu Hause im eigenen Netz oder unterwegs über die Cloud. Hier triffst du das Team hinter Ayvo und eine Community, die ihr Zuhause smarter macht.',
    '### So findest du dich zurecht\n' +
    `${em('regeln')} ${ch('rules')} lesen und bestätigen, um alle Kanäle freizuschalten\n` +
    `${em('link')} ${ch('links')} alle wichtigen Links\n` +
    `${em('ankuendigung')} ${ch('news')} offizielle Neuigkeiten\n` +
    `${em('update')} ${ch('changelog')} Software-Updates und Änderungen\n` +
    `${em('community')} ${ch('general')} Austausch mit der Community\n` +
    `${em('support')} ${ch('support')} persönliche Hilfe per Ticket`,
  ],
  footer: 'Ayvo Community',
});

export const RULES = [
  ['Respekt', 'Behandle alle respektvoll. Beleidigungen, Diskriminierung, Belästigung und Hassrede sind verboten.', 'm_respekt'],
  ['Kein Spam', 'Keine Werbung, Eigenwerbung, Massen-Pings oder Kettennachrichten ohne Freigabe durch das Team.', 'm_spam'],
  ['Passende Kanäle', 'Nutze jeden Kanal für seinen Zweck. Persönliche Supportanfragen gehören in ein Ticket.', 'm_kanal'],
  ['Angemessene Inhalte', 'Keine NSFW-, gewaltverherrlichenden oder illegalen Inhalte, auch nicht als Link.', 'm_inhalte'],
  ['Privatsphäre und Sicherheit', 'Teile keine persönlichen Daten, weder deine noch fremde. Das gilt besonders für Passwörter, Tokens, API-Schlüssel und Netzwerkdaten deines Smart Homes.', 'm_daten'],
  ['Team-Anweisungen', 'Folge den Anweisungen von Moderation und Team. Fragen zu einer Entscheidung klärst du per Ticket, nicht im Chat.', 'm_weisung'],
  ['Discord-Richtlinien', 'Es gelten die [Community-Richtlinien](https://discord.com/guidelines) und [Nutzungsbedingungen](https://discord.com/terms) von Discord.', 'm_discord'],
];

export const rulesPanel = () => card({
  header: 'regeln',
  sections: [
    `## ${em('regeln')} Server-Regeln\nMit dem Beitritt akzeptierst du diese Regeln. Sie gelten in allen Kanälen, Threads und Sprachkanälen.\n${em('gesetzbuch')} Der volle Wortlaut mit allen Paragraphen steht in ${ch('law')}.`,
    RULES.map(([t, d, k], i) => `**${i + 1}. ${t}** (§ ${PARAGRAF[k]})\n${d}`).join('\n\n'),
    `${em('warnung')} Die Regeln gelten für Mitglieder und Team gleich, die Paragraphen stehen im Ayvo Gesetzbuch${gesetzUrl('/gesetzbuch') ? ` ([nachlesen](${gesetzUrl('/gesetzbuch')}))` : ''}. Verstöße führen je nach Schwere zu Verwarnung, Timeout, Kick oder Bann. Das Team entscheidet im Einzelfall.\n` +
    'AutoMod blockt Beleidigungen, Werbung für andere Server, Massen-Erwähnungen und Spam, jeder Block ist eine Verwarnung. ' +
    'Markiere das Team nicht ohne Grund, dafür gibt es den Support: beim ersten Mal gibt es eine Verwarnung, danach einen Timeout. ' +
    `Verwarnungen gelten ${WARN_DAYS} Tage: ${WARN_STEPS.map(([n, m]) => `ab ${n} gibt es ${minutes(m)} Timeout`).join(', ')}.`,
  ],
  footer: 'Bestätige die Regeln, um alle Kanäle freizuschalten.',
  rows: [row(button('rules:accept', 'Regeln akzeptieren', 'erfolg', ButtonStyle.Primary))],
});

export const rolesPanel = () => card({
  header: 'rollen',
  sections: [
    `## ${em('ankuendigung')} Benachrichtigungen\n` +
    'Entscheide selbst, wofür wir dich erwähnen dürfen. Ein erneuter Klick entfernt die Rolle wieder.\n\n' +
    `${em('ankuendigung')} **Ankündigungen**: wichtige Neuigkeiten, Releases und Events\n` +
    `${em('update')} **Updates**: jede neue Software-Version aus ${ch('changelog')}`,
  ],
  rows: [row(...ROLES.filter((r) => r.ping).map((r) => button(`role:${r.key}`, r.ping.label, r.ping.emoji)))],
});

export const supportPanel = () => card({
  header: 'support',
  sections: [
    `## ${em('support')} Support\n` +
    'Du hast eine Frage oder ein Problem mit Ayvo? Wähle unten eine Kategorie und beschreibe dein Anliegen. ' +
    'Wir öffnen dir einen privaten Thread, den nur du und das Support-Team sehen.',
    `### ${em('info')} Bevor du ein Ticket öffnest\n` +
    `- Schau in ${ch('changelog')}, ob dein Problem schon behoben ist\n` +
    '- Halte Software-Version und eine kurze Fehlerbeschreibung bereit\n' +
    '- Pro Person ist ein Ticket gleichzeitig offen',
    `### ${em('mikrofon')} Sprach-Support\n` +
    `Lieber persönlich sprechen? Komm in den ${ch('waitingRoom')}. Ein Teammitglied holt dich dort ab und spricht mit dir in einem privaten Raum.`,
    `### ${em('warnung')} Teambeschwerde\n` +
    'Ärger mit einem Teammitglied? Über **Teambeschwerde** unten meldest du es vertraulich. ' +
    'Nur Founder, Discord Manager und Management lesen mit, nicht das betroffene Teammitglied. Die Antwort kommt per DM.',
  ],
  footer: 'Bitte teile niemals Passwörter oder Zugangsdaten, auch nicht im Ticket.',
  // Zweite Zeile: höchstens 5 Buttons pro Zeile
  // Bewerbung: mit Team-Panel über das Formular auf der Website (PDF für das Team), sonst als Ticket.
  rows: [row(...Object.entries(TICKET_TYPES).filter(([, t]) => !t.web).map(([k, t]) => (k === 'apply' && webUrl('/bewerben')
    ? linkButton(t.label, webUrl('/bewerben'), t.emoji)
    : button(`ticket:open:${k}`, t.label, t.emoji)))),
    row(button('complaint:open', 'Teambeschwerde', 'warnung'))],
});

// Steht in #team-info: wie im Team alles läuft.
// Oben in #team-info: wer wofür zuständig ist (gleiche Texte wie auf der Website unter /befehle).
/** guild: zeigt zu jeder Rolle, wer sie hat (Mitglieder-Cache). Ohne guild nur die Rollen. */
export function dutiesPanel(guild) {
  const page = webUrl('/befehle');
  const footer = page ? `Alles auch auf der Website, mit allen Bot-Befehlen: ${page}` : undefined;
  // max: so viele Namen je Rolle, der Rest als Anzahl
  const build = (max) => {
    const holders = (k) => {
      if (!guild) return '';
      const ids = [...(guild.roles.cache.get(state.roles[k])?.members.keys() ?? [])], rest = ids.length - max;
      if (!ids.length) return ': noch niemand';
      if (!max) return `: ${ids.length} ${ids.length === 1 ? 'Person' : 'Personen'}`;
      return `: ${ids.slice(0, max).map((id) => `<@${id}>`).join(', ')}${rest > 0 ? ` und ${rest} weitere` : ''}`;
    };
    return [
      `## ${em('community')} Wer ist wofür zuständig?\n` +
      'Weißt du nicht weiter, frag die zuständige Rolle. Im Ticket holst du sie mit `/call` dazu.',
      ...DUTIES.map(([area, list]) => `### ${area}\n${list.map(([k, text]) => `<@&${state.roles[k]}>${holders(k)}\n-# ${text}`).join('\n')}`),
      `### ${em('info')} Mitglieder fragen dich, an wen sie sich wenden?\n${CONTACTS.map(([q, a]) => `- **${q}:** ${a}`).join('\n')}`,
    ];
  };
  // Discord erlaubt 4000 Zeichen je Nachricht: bei vielen Leuten im Team weniger Namen je Rolle zeigen
  const fits = (sections) => sections.join('').length + (footer?.length ?? 0) + 3 <= 4000;
  const sections = [25, 10, 5, 3, 2, 1, 0].map(build).find(fits) ?? build(0);
  return card({ sections, footer });
}

/** #team-liste, zweite Karte: wer wen fragt. Jede Person im Team steht bei ihrer Leitung, wer höher steht, nur weiter unten. */
export function askPanel(guild) {
  const people = (keys) => [...new Set(keys.flatMap((k) => [...(guild.roles.cache.get(state.roles[k])?.members.values() ?? [])].filter((m) => !m.user.bot).map((m) => m.id)))];
  const [leads, top] = ASK_NEXT, bosses = people(top[2]), above = [...bosses, ...people(top[1])];
  const build = (max) => {
    const names = (ids) => (!ids.length ? 'noch niemand' : !max ? `${ids.length} ${ids.length === 1 ? 'Person' : 'Personen'}`
      : ids.slice(0, max).map((id) => `<@${id}>`).join(', ') + (ids.length > max ? ` und ${ids.length - max} weitere` : ''));
    const block = (title, from, to, higher, nobody) => {
      const chiefs = people(to);
      return `### ${title}\n**Leitung:** ${chiefs.length ? names(chiefs) : nobody}\n**Fragen dort:** ${names(people(from).filter((id) => !chiefs.includes(id) && !higher.includes(id)))}`;
    };
    return [
      `## ${em('community')} Wer fragt wen?\nHast du eine Frage, geh zuerst zu deiner Leitung. Ist sie nicht da, frag das Management.`,
      TEAMS.map((t) => block(DUTIES.find(([, list]) => list.some(([k]) => k === t.roles[0]))[0], t.roles, [t.lead], above, 'gerade frei, bitte das Management fragen')).join('\n'),
      [block(...leads, above, 'gerade frei, bitte die Gründer fragen'), block(...top, bosses, 'gerade frei')].join('\n'),
    ];
  };
  const sections = [25, 10, 5, 3, 2, 1, 0].map(build).find((x) => x.join('').length <= 3950) ?? build(0); // Discord: höchstens 4000 Zeichen
  return card({ sections });
}

export function teamInfoPanel() {
  const panel = webUrl('/');
  const apply = webUrl('/bewerben');
  const data = webUrl('/teamdaten');
  return card({
    header: 'team',
    sections: [
      `## ${em('community')} Willkommen im Ayvo Team\n` +
      'Hier steht alles, was du für deine Arbeit im Team brauchst. Neuigkeiten fürs Team posten Leitungen und Management in diesem Kanal.',
      `### ${em('ticket')} Tickets\n` +
      `- Tickets entstehen in ${ch('support')} als private Threads. Neue Tickets pingen Support und Moderation.\n` +
      '- `/claim` übernimmt ein Ticket, erst dann kannst du darin schreiben. `/unclaim` gibt es wieder frei. Freigeben kann nur, wer es hat, oder das Management.\n' +
      '- `/call` holt Leitung oder Management dazu, im Ticket und in jedem anderen Kanal. `/reopen` öffnet ein geschlossenes Ticket wieder. In der Auswahl steht, wer wofür da ist (je Rolle höchstens alle 10 Minuten).\n' +
      `- Alles wird in ${ch('ticketLog')} protokolliert. Developer bekommen vor allem Fehler- und Technik-Tickets.`,
      `### ${em('mikrofon')} Sprach-Support\n` +
      `Wer in ${ch('waitingRoom')} wartet, erscheint mit Ping in ${ch('ticketLog')}. Mit **Annehmen** öffnet der Bot einen privaten Raum für euch beide.`,
      `### ${em('status')} Team-Panel\n` +
      (panel ? `Unter ${panel} meldest du dich mit Discord an. ` : '') +
      'Dort liest und beantwortest du Tickets im Browser, siehst den Sprach-Support live und Leitungen verwalten ihr Team.' +
      (webUrl('/befehle') ? `\nWer wofür zuständig ist und alle Bot-Befehle erklärt: ${webUrl('/befehle')}` : ''),
      `### ${em('community')} Bewerbungen\n` +
      (apply ? `Interessierte bewerben sich über das Formular: ${apply}\n` : 'Bewerbungen kommen als Ticket in der Kategorie Bewerbung.\n') +
      `Jede Bewerbung landet als PDF in ${ch('applications')} (nur Leitungen und Management) und öffnet ein Ticket mit der Person. ` +
        (webUrl('/bewerbungen') ? `Ohne Download lesen: ${webUrl('/bewerbungen')} ` : '') +
      'Mit **Annehmen** bekommt sie ihre Rolle samt Ankündigung, mit **Ablehnen** eine freundliche Absage im Ticket. Pro Person geht eine Bewerbung alle 7 Tage.',
      `### ${em('regeln')} Teamdaten\n` +
      (data ? `Bitte halte deine Angaben aktuell: ${data}\n` : '') +
      'Vorname, Alter und Verfügbarkeit sehen nur Founder, Discord Manager und Management (`/teamdaten liste`). Wer das Team verlässt, dessen Daten werden gelöscht.',
      `### ${em('kalender')} Aktivitäts-Check\n` +
      `Der Bot fragt regelmäßig in ${ch('teamNews')}, wer noch dabei ist. Drück bis zur Frist auf den Knopf. Einmal verpasst: DM. Zweimal hintereinander: Team-Rollen weg. Keine Zeit? Vorher \`/abwesend\`.`,
      `### ${em('verbessert')} Rollen und Posts\n` +
      `- \`/teamupdate formular\` ändert Team-Rollen und verkündet Aufnahme, Rollenwechsel und Abschied mit Grund in ${ch('teamUpdates')}. Leitungen vergeben die Rollen ihres Teams im Team-Panel.\n` +
      '- Die Rolle Ayvo Team kommt automatisch mit jeder Team-Rolle.\n' +
      `- \`/ankündigung\` und \`/changelog\` posten im Ayvo-Design in ${ch('news')} und ${ch('changelog')}. Updates schreiben Founder, Discord Manager und Management auch im Team-Panel unter Updates.`,
      `### ${em('schloss')} Vertraulich\n` +
      'Tickets, Bewerbungen und alles aus dem Team-Bereich bleiben im Team. Frag nie nach Passwörtern oder Zugangsdaten und gib keine persönlichen Daten weiter.\n' +
      `Alle Regeln fürs Team stehen in ${ch('teamLaw')}. Rechte und Ausnahmen beantragst du in ${ch('teamRequests')}.`,
    ],
    footer: `Ayvo Team · Fragen? Einfach in ${ch('teamChat')} melden.`,
    rows: [panel, apply].some(Boolean) ? [row(...[
      panel && linkButton('Team-Panel', panel, 'status'),
      data && linkButton('Teamdaten', data, 'regeln'),
      apply && linkButton('Bewerbungsformular', apply, 'community'),
    ].filter(Boolean))] : [],
  });
}

/** Wichtige Links fürs Team als Knöpfe: unten in #team-info und oben in #team-docs. Subdomains aus DEV_URL und DRIVE_URL (.env), sonst die Panel-Adressen. */
export function teamLinksPanel() {
  const dev = process.env.DEV_URL || webUrl('/panel/entwicklung');
  const drive = process.env.DRIVE_URL || null; // erst, wenn die Drive-Subdomain eingerichtet ist
  const links = [
    ['Team-Panel', webUrl('/'), 'status', 'Tickets, Bewerbungen, Team, Updates, AutoMod'],
    ['Entwickler-Dashboard', dev, 'chip', 'Aufgaben und wer woran arbeitet'],
    ...(drive ? [['Drive', drive, 'display', 'Alte Dateien ansehen und herunterladen, nichts Neues mehr']] : []),
    ['Website', webUrl('/mitmachen'), 'community', 'Öffentliche Seite des Teams, ohne Anmeldung'],
    ['Erste Schritte', webUrl('/erste-schritte'), 'pfeil', 'Für Neue im Team: erste Woche, Werkzeuge, Tickets'],
    ['Wer macht was', webUrl('/befehle'), 'info', 'Zuständigkeiten und alle Bot-Befehle'],
    ['Teamdaten', webUrl('/teamdaten'), 'regeln', 'Deine Angaben fürs Team prüfen'],
    ['Eigene Stimme', webUrl('/stimme'), 'mikrofon', 'Text vorlesen, danach kann Ayvo mit deiner Stimme sprechen'],
    ['Gesetz', gesetzUrl('/recht'), 'gesetzbuch', 'Gesetzbuch, Strafen, Fälle und Wahlen, mit Suche'],
    ['Antrag stellen', gesetzUrl('/formulare'), 'antrag', 'Rechte, Zugänge und Ausnahmen beantragen, mit Archiv'],
    ['Wahlen', gesetzUrl('/wahlen'), 'wahl', 'Kandidieren, geheim abstimmen und Ergebnisse ansehen'],
    ['Dev-Dateien', dateienUrl(), 'datei', 'Für die Entwicklung: Dateien bis 2 GB prüfen und teilen'],
    ['Bewerbungsformular', webUrl('/bewerben'), 'link', 'Für Leute, die ins Team wollen'],
  ].filter(([, url]) => url);
  if (!links.length) return null;
  const buttons = links.map(([label, url, emoji]) => linkButton(label, url, emoji));
  return card({
    sections: [`### ${em('link')} Wichtige Links\n${links.map(([label, url, , text]) => `- **[${label}](${url})** · ${text}`).join('\n')}`],
    rows: [0, 5, 10].filter((n) => buttons.length > n).map((n) => row(...buttons.slice(n, n + 5))),
  });
}

/** #nicht-schreiben: deutliche Warnung für Menschen. Bots lesen sie nicht. */
export function honeypotPanel() {
  return card({
    sections: [`## ${em('warnung')} Hier bitte nicht schreiben
Dieser Kanal ist eine Falle für Spam-Bots. **Wer hier schreibt, wird sofort und automatisch gebannt.**
Zum Reden geht es in ${ch('general')}, für Hilfe in ${ch('support')}.`],
  });
}

/** #faq: häufige Fragen, vor allem: ab wann und mit welchen Voraussetzungen man sich bewerben kann. */
export function faqPanel() {
  const apply = webUrl('/bewerben');
  return card({
    header: 'bewerbung',
    sections: [
      `## ${em('info')} Häufige Fragen\nHier findest du die Antworten auf die Fragen, die wir am häufigsten bekommen.`,
      `### ${em('community')} Kann ich mich fürs Team bewerben?\nJa. Das brauchst du für die einzelnen Stellen:\n` +
        APPLY_REQUIREMENTS.map((r) => `**${r.position}** · ab ${r.minAge} Jahren\n${r.needs.map((n) => `- ${n}`).join('\n')}`).join('\n\n'),
      `### ${em('erfolg')} Was gilt für alle Stellen?\n${APPLY_EVERYONE.map((n) => `- ${n}`).join('\n')}`,
      `### ${em('link')} Wie bewerbe ich mich?\n${apply ? `Über das Formular: ${apply}` : 'Über ein Ticket in der Kategorie Bewerbung.'}\n` +
        'Nach dem Absenden meldet sich das Team in einem privaten Ticket. Pro Person geht eine Bewerbung alle 7 Tage.',
      `### ${em('support')} Ich brauche Hilfe mit Ayvo\nÖffne ein Ticket in ${ch('support')}. Zuerst antwortet dort der KI-Assistent. Kommt er nicht weiter oder möchtest du mit einem Menschen sprechen, holt er das Team.`,
      `### ${em('licht')} Ich habe eine Idee für Ayvo\nSchreib sie in ${ch('ideas')}. Die Community stimmt ab, angenommene Vorschläge gehen direkt an die Entwicklung.`,
      `### ${em('beta')} Wie werde ich Beta-Tester?\nBewirb dich in ${ch('betaApply')} per Button.`,
    ],
    footer: 'Frage nicht dabei? Öffne einfach ein Ticket.',
    rows: apply ? [row(linkButton('Jetzt bewerben', apply, 'community'))] : [],
  });
}

export function linksPanel() {
  const apply = webUrl('/bewerben');
  const channel = (k) => `https://discord.com/channels/${GUILD_ID}/${state.channels[k]}`;
  const links = [
    { label: 'Ticket eröffnen', url: channel('support'), text: 'Persönliche Hilfe vom Team', emoji: 'support' },
    { label: 'Regeln', url: channel('rules'), text: 'Die Regeln des Servers', emoji: 'regeln' },
    { label: 'Gesetzbuch', url: channel('law'), text: 'Alle Paragraphen für den Server im Wortlaut', emoji: 'gesetzbuch' },
    ...(apply ? [{ label: 'Bewerben', url: apply, text: 'Werde Teil des Ayvo Teams', emoji: 'community' }] : []),
    ...LINKS.map((l) => ({ emoji: 'link', ...l })),
  ];
  const buttons = links.map((l) => linkButton(l.label, l.url, l.emoji));
  return card({
    header: 'links',
    sections: [
      `## ${em('link')} Wichtige Links\nAlles, was du rund um Ayvo brauchst, an einem Ort.\n\n` +
      links.map((l) => `${em(l.emoji)} **${l.label}**: ${l.text}`).join('\n'),
    ],
    footer: 'Ayvo Community',
    rows: Array.from({ length: Math.ceil(buttons.length / 5) }, (_, i) => row(...buttons.slice(i * 5, i * 5 + 5))),
  });
}

function linkButton(label, url, emoji) {
  const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
  if (state.emojis[`ayvo_${emoji}`]) b.setEmoji({ id: state.emojis[`ayvo_${emoji}`] });
  return b;
}
