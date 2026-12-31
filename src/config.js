// Server-Aufbau als Daten: Rollen, Kategorien, Kanäle, Rechte, Ticket-Kategorien.
// Änderungen hier und danach /setup erneut ausführen. Bestehendes wird aktualisiert, nicht doppelt angelegt.
import { PermissionFlagsBits as P } from 'discord.js';

export const OWNER_ID = '1325861926663880769';   // Inhaber von Ayvo: bekommt die Rolle Founder
export const MANAGER_ID = '1227890622153883668'; // Discord Manager: bekommt die Rolle Discord Manager, darf als Einziger /setup
// Rechtliches im Team-Panel (Verträge, Verschwiegenheitserklärungen): nur diese Personen sehen es. Weitere IDs hier ergänzen.
export const LEGAL_IDS = [MANAGER_ID];
// Bereiche für Aufgaben im Entwickler-Dashboard (auch die KI wählt daraus)
export const TASK_AREAS = ['App', 'Website', 'Cloud', 'Home Assistant', 'Discord', 'Bot', 'Design', 'Sonstiges'];
export const GUILD_ID = '1579506402114670612';

// ---------- Rechte-Bausteine ----------
// Erkennungszeichen der Rolle „Ayvo Team“, damit Discord Team-Befehle nur dem Team anzeigt (src/commands.js). Ohne Soundboard-Recht hat es keine Wirkung.
export const TEAM_MARK = P.UseExternalSounds;
const BASE = [ // normale Mitglieder (ohne Nickname ändern: das Team heißt mit Vornamen, siehe Teamdaten)
  P.ViewChannel, P.ReadMessageHistory, P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads,
  P.EmbedLinks, P.AttachFiles, P.AddReactions, P.UseExternalEmojis, P.UseExternalStickers,
  P.UseApplicationCommands, P.CreateInstantInvite, P.SendVoiceMessages, P.SendPolls,
  P.Connect, P.Speak, P.Stream, P.UseVAD,
];
const MOD = [ // Moderation
  P.KickMembers, P.BanMembers, P.ModerateMembers, P.ManageMessages, P.ManageThreads,
  P.ManageNicknames, P.ViewAuditLog, P.MuteMembers, P.DeafenMembers, P.MoveMembers,
];
const LEAD = [...BASE, ...MOD, // Server verwalten, ohne Administrator
  P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageWebhooks, P.ManageGuildExpressions,
  P.CreateGuildExpressions, P.ManageEvents, P.CreateEvents, P.MentionEveryone, P.PrioritySpeaker];
const READ = [P.ViewChannel, P.ReadMessageHistory];
const WRITE = [P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads, P.CreatePrivateThreads];

// ---------- Rollen, von oben nach unten (= Hierarchie) ----------
// Nur Founder hat Administrator. Team-Rollen bringen die Mitglieds-Rechte selbst mit.
// Status-Rollen (Partner, Beta, Besitzer) haben keine eigenen Rechte, nur Kanal-Zugänge.
// color2: zweite Farbe für einen Verlauf (nur wenn der Server Verlaufsfarben freigeschaltet hat, sonst nur color).
// icon: Rollen-Icon aus assets/emojis (nur ab Boost-Stufe 2 sichtbar).
const DEV = [...BASE, P.MentionEveryone, P.ManageEvents, P.CreateEvents, P.PrioritySpeaker];
// Farben: jede Abteilung eine Farbfamilie (alle mit Verlauf, seit Boost-Stufe 3; Leitung kräftiger), abgestimmt auf das dunkle Discord-Design.
export const ROLES = [
  { key: 'founder',      name: 'Founder',              color: 0xFFFFFF, color2: 0xA7B0BD, hoist: true, icon: 'ayvo', perms: [P.Administrator] },
  // Co-Founder: gleiche Rechte wie der Founder; bekommt MANAGER_ID automatisch bei /setup
  { key: 'coFounder',    name: 'Co-Founder',           color: 0xE5E7EB, color2: 0x8B95A5, hoist: true, icon: 'ayvo', perms: [P.Administrator] },
  { key: 'manager',      name: 'Discord Manager',    color: 0x818CF8, color2: 0x6366F1, hoist: true, icon: 'einstellungen', perms: LEAD },
  // Leitet Discord-Bot und Team-Website. Bekommt MANAGER_ID automatisch, kann aber auch weiteren vergeben werden.
  { key: 'botWeb',       name: 'Bot & Website Lead',  color: 0x93C5FD, color2: 0x3B82F6, hoist: true, icon: 'automation', perms: DEV },
  { key: 'management',   name: 'Management',         color: 0xC084FC, color2: 0xA855F7, hoist: true, icon: 'status', perms: LEAD },
  { key: 'social',       name: 'Social Media Leitung', color: 0xF472B6, color2: 0xDB2777, hoist: true, icon: 'ankuendigung', perms: [...BASE, P.MentionEveryone, P.ManageEvents, P.CreateEvents] },
  // id: von Hand angelegte Rolle übernehmen; Team der Social Media Leitung
  { key: 'socialTeam',   id: '1581303463281950831', name: 'Social Media', color: 0xF9A8D4, color2: 0xBE185D, hoist: true, icon: 'ankuendigung', perms: BASE },
  // Moderation steht über der Entwicklung: So gelten Verwarnungen, Timeouts und Kicks auch für Devs (Discord erlaubt sie nur gegenüber niedrigeren Rollen)
  { key: 'modLead',      name: 'Moderations-Leitung', color: 0xFB7185, color2: 0xE11D48, hoist: true, icon: 'sicherheit', perms: [...BASE, ...MOD] },
  { key: 'moderator',    name: 'Moderator',          color: 0xF43F5E, color2: 0xBE123C, hoist: true, icon: 'sicherheit', perms: [...BASE, ...MOD] },
  { key: 'devLead',      name: 'Lead Developer',     color: 0x5EEAD4, color2: 0x0D9488, hoist: true, icon: 'chip', perms: DEV },
  { key: 'developer',    name: 'Developer',          color: 0x2DD4BF, color2: 0x0F766E, hoist: true, icon: 'chip', perms: DEV },
  // id: von Hand angelegte Rolle übernehmen statt eine neue anzulegen
  { key: 'devTrial',     id: '1580214553315123340', name: 'Dev Trainee', color: 0x8ECFC6, color2: 0x4B9C91, hoist: true, icon: 'chip', perms: BASE },
  { key: 'robotLead',    name: 'Robotik-Leader',     color: 0xFDE68A, color2: 0xCA8A04, hoist: true, icon: 'automation', perms: DEV },
  { key: 'robotTeam',    name: 'Robotik-Team',       color: 0xFEF3C7, color2: 0xA16207, hoist: true, icon: 'automation', perms: BASE },
  // Sicherheit von Server, Bot, Websites und App. Sieht Moderationsprotokoll und App-Meldungen, hat aber bewusst keine Admin- oder Bann-Rechte
  { key: 'securityLead', name: 'Security Lead',      color: 0x22D3EE, color2: 0x0E7490, hoist: true, icon: 'schloss', perms: DEV },
  { key: 'security',     name: 'Cyber Security',     color: 0x67E8F9, color2: 0x0891B2, hoist: true, icon: 'schloss', perms: BASE },
  // Beobachtung: offen sichtbare Rolle. Wer sie trägt, dessen Aktivität protokolliert der Bot für den Discord Manager (siehe src/beobachtung.js). Vergabe nur über dessen Dashboard, nie über die Team-Rollenvergabe (manual).
  { key: 'observe',      name: 'Beobachtung',        color: 0x9CA3AF, color2: 0x6B7280, icon: 'schloss', manual: true, perms: [] },
  { key: 'supportLead',  name: 'Support-Leitung',    color: 0x86EFAC, color2: 0x16A34A, hoist: true, icon: 'support', perms: [...BASE, P.MoveMembers, P.MuteMembers] },
  { key: 'support',      name: 'Support',            color: 0x4ADE80, color2: 0x15803D, hoist: true, icon: 'support', perms: BASE },
  { key: 'supportTrial', name: 'Support Trainee',    color: 0x9BCFB0, color2: 0x5E9E78, hoist: true, icon: 'support', perms: BASE },
  // Bekommt jedes Teammitglied automatisch (Founder und alle Team-Rollen), wird nie von Hand vergeben.
  // Chrom-Silber: färbt @Ayvo Team-Erwähnungen. Der Name im Chat zeigt die Farbe der höchsten Rolle (Support, Moderator ...).
  { key: 'team',         name: 'Ayvo Team',          color: 0xC9D1DC, color2: 0x7C8796, auto: true, perms: [TEAM_MARK] },
  { key: 'bots',         name: 'Bots',               color: 0x8B95A5, color2: 0x4B5563, hoist: true, icon: 'automation', perms: [] },
  { key: 'partner',      name: 'Partner',            color: 0xFCD34D, color2: 0xD97706, hoist: true, icon: 'link', perms: [] },
  { key: 'og',           name: 'OG',                 color: 0xFDBA74, color2: 0xEA580C, icon: 'erfolg', perms: [] },
  { key: 'vip',          name: 'VIP',                color: 0xF0ABFC, color2: 0xC026D3, icon: 'community', perms: [] },
  { key: 'beta',         name: 'Beta-Tester',        color: 0x7DD3FC, color2: 0x0284C7, icon: 'beta', perms: [] },
  { key: 'customer',     name: 'Ayvo Besitzer',      color: 0xCBD5E1, color2: 0x64748B, icon: 'display', perms: [] },
  // Level-Rollen: vergibt das Level-System selbst (nur die höchste erreichte), nie von Hand
  { key: 'lvl5',         name: 'Aktiv',              color: 0xA5B4FC, color2: 0x818CF8, auto: true, perms: [] },
  { key: 'lvl15',        name: 'Stammgast',          color: 0x818CF8, color2: 0x4F46E5, auto: true, perms: [] },
  { key: 'lvl30',        name: 'Legende',            color: 0xE0E7FF, color2: 0x6366F1, auto: true, perms: [] },
  { key: 'member',       name: 'Mitglied',           color: 0, perms: BASE },
  { key: 'pingNews',     name: 'Ankündigungen',      color: 0, perms: [], ping: { label: 'Ankündigungen', emoji: 'ankuendigung' } },
  { key: 'pingUpdates',  name: 'Updates',            color: 0, perms: [], ping: { label: 'Updates', emoji: 'update' } },
];
// Teams: Die Leitung darf (über /teamupdate und das Team-Panel) die Rollen ihres Teams vergeben und entziehen.
// Wer die Leitung bekommt, erhält die erste Team-Rolle automatisch mit (Ticket-Pings, Gruppierung).
export const TEAMS = [
  { lead: 'social', roles: ['socialTeam'] },
  { lead: 'devLead', roles: ['developer', 'devTrial'] },
  { lead: 'robotLead', roles: ['robotTeam'] },
  { lead: 'securityLead', roles: ['security'] },
  { lead: 'modLead', roles: ['moderator'] },
  { lead: 'supportLead', roles: ['support', 'supportTrial'] },
];
// Wen man als Nächstes fragt (Liste in #team-liste): die Teams fragen ihre Leitung (TEAMS), Leitungen das Management, das Management die Gründer.
export const ASK_NEXT = [
  ['Leitungen der Teams', TEAMS.map((t) => t.lead), ['management']],
  ['Management, Discord Manager und Bot & Website', ['management', 'manager', 'botWeb'], ['founder', 'coFounder']],
];
// Rollen, die über Bot und Panel vergeben werden können (Mitglied kommt über die Regeln, Pings über #rollen).
export const ASSIGNABLE = ROLES.filter((r) => !r.ping && !r.auto && !r.manual && r.key !== 'member').map((r) => r.key);
export const STAFF = ['manager', 'botWeb', 'management', 'social', 'socialTeam', 'devLead', 'developer', 'devTrial', 'robotLead', 'robotTeam', 'securityLead', 'security', 'modLead', 'moderator', 'supportLead', 'support', 'supportTrial'];
// Diese Rollen vergibt über Bot und Panel nur der Inhaber (OWNER_ID) oder wer eine der genannten Rollen hat, sonst niemand, auch nicht mit Administrator.
export const RESTRICTED_GRANTS = { securityLead: [], security: ['securityLead'] };
export const TEAM_KEYS = ['founder', 'coFounder', ...STAFF]; // wer eine dieser Rollen hat, bekommt "Ayvo Team"
export const DEV_ROLES = ['devLead', 'developer', 'devTrial'];
// Diese Rollen werden bei neuen Tickets und Sprach-Support-Anrufen gepingt (Leitungen haben die Team-Rolle mit).
export const TICKET_PING = ['supportLead', 'support', 'supportTrial', 'moderator', 'management']; // alle davon werden gepingt, sobald ein Ticket das Team braucht
// Level-System: ab diesem Level gibt es diese Rolle.
export const LEVEL_ROLES = [[5, 'lvl5'], [15, 'lvl15'], [30, 'lvl30']];
// Verwarnungen (AutoMod und /verwarnung) gelten so viele Tage. Ab [Anzahl] aktiven Verwarnungen: Timeout in Minuten.
export const WARN_DAYS = 30;
export const WARN_STEPS = [[3, 60], [5, 24 * 60], [7, 7 * 24 * 60]];
// Wer Teammitglieder ohne Grund markiert (außerhalb von Tickets): beim 1. Mal Verwarnung, ab dem 2. Mal zusätzlich so viele Minuten Timeout.
export const PING_TIMEOUT = 60;
// Wer ist wofür zuständig: steht so auf der Website unter /befehle. Neue Team-Rolle: hier eintragen.
export const DUTIES = [
  ['Leitung', [
    ['founder', 'Gründer von Ayvo. Geschäftliches, Partnerschaften und die letzte Entscheidung.'],
    ['coFounder', 'Mitgründer von Ayvo. Führt Ayvo zusammen mit dem Founder.'],
    ['manager', 'Server, Rollen, Kanäle und Bot. Ansprechpartner, wenn am Discord etwas nicht stimmt.'],
    ['botWeb', 'Entwickelt und betreibt den Ayvo-Bot und die Team-Website mit Team-Panel. Ansprechpartner bei Fehlern daran.'],
    ['management', 'Organisiert das Team, bearbeitet Teambeschwerden, stimmt die Bereiche untereinander ab.'],
    ['social', 'TikTok, Instagram, Kooperationen mit Creatorn und Inhalte für Ankündigungen.'],
  ]],
  ['Social Media', [
    ['socialTeam', 'Erstellt Inhalte für TikTok, Instagram und Ankündigungen, gemeinsam mit der Social Media Leitung.'],
  ]],
  ['Entwicklung', [
    ['devLead', 'Leitet die Entwicklung, entscheidet technische Fragen, nimmt Developer ins Team.'],
    ['developer', 'Entwickelt Ayvo, bearbeitet Fehler- und Technik-Tickets, schreibt Changelogs.'],
    ['devTrial', 'Neu im Entwickler-Team, hilft bei Fehler- und Technik-Tickets.'],
  ]],
  ['Robotik', [
    ['robotLead', 'Leitet das Robotik-Team und die Roboterentwicklung, nimmt neue Mitglieder ins Robotik-Team auf.'],
    ['robotTeam', 'Entwickelt Roboter im Robotik-Team.'],
  ]],
  ['Cyber Security', [
    ['securityLead', 'Leitet Cyber Security, bewertet Sicherheitsvorfälle und entscheidet zusammen mit dem Founder über Bewerbungen für den Bereich.'],
    ['security', 'Prüft Server, Bot, Websites und App auf Sicherheitslücken, bewertet Meldungen dazu und berät das Team bei Zugängen, Passwörtern und Vorfällen.'],
  ]],
  ['Moderation', [
    ['modLead', 'Leitet die Moderation, entscheidet über Sperren und Banns, nimmt Moderatoren ins Team.'],
    ['moderator', 'Achtet auf die Regeln, verwarnt, schlichtet Streit, gibt Timeouts.'],
  ]],
  ['Support', [
    ['supportLead', 'Leitet den Support, übernimmt schwierige Fälle, arbeitet Trainees ein.'],
    ['support', 'Beantwortet Tickets und hilft im Sprach-Support.'],
    ['supportTrial', 'Neu im Support, beantwortet Tickets mit Unterstützung.'],
  ]],
];
// An wen wende ich mich bei ...? [Anliegen, Weg]
export const CONTACTS = [
  ['Frage zu Ayvo oder Hilfe bei der Einrichtung', 'Ticket „Allgemeine Frage“ oder „Technischer Support“ in #support, oder Sprach-Support im Warteraum'],
  ['Fehler in Ayvo gefunden', 'Ticket „Fehler melden“ in #support. Das landet direkt bei der Entwicklung'],
  ['Sicherheitslücke gefunden, Konto gehackt oder verdächtiger Link', 'Ticket „Fehler melden“ in #support, bitte nichts davon öffentlich posten. Das Team holt Cyber Security mit /call dazu'],
  ['Jemand hält sich nicht an die Regeln', 'Moderation ansprechen oder ein Ticket öffnen'],
  ['Ärger mit einem Teammitglied', 'Button „Teambeschwerde“ in #support. Nur Founder, Discord Manager und Management lesen mit'],
  ['Partnerschaft, Presse, Kooperation', 'Ticket „Partnerschaft & Presse“ in #support'],
  ['Ins Team kommen', 'Bewerbung über /bewerben auf dieser Website'],
  ['Problem mit dem Discord-Server oder dem Bot', 'Ticket in #support, das Team holt den Discord Manager mit /call dazu'],
];
// Einzelne Personen (Discord-IDs), die zusätzlich alle Bewerbungen sehen und die PDFs herunterladen dürfen (#team-bewerbungen, /bewerbungen)
export const APPLY_VIEWERS = [];
// Büro (#rezeption): wer mindestens eine dieser Rollen hat, kann dort besucht werden.
export const OFFICE = ['founder', 'coFounder', 'manager', 'social', 'devLead'];
// Kategorie Robotik: wer sie sieht
export const SECURITY_SEE = ['founder', 'coFounder', 'securityLead', 'security']; // Kategorie Security, bewusst ohne Management
// Zusätzlich zum Discord Manager dürfen Träger dieser (von Hand angelegten) Rollen das Beobachtungs-Dashboard sehen. Reine Discord-Rollen-IDs.
export const OBSERVE_SEE = ['1579547796690837647'];
/** Eingereichte Formulare (#team-fälle, Gesetz-Seite unter Fälle): wer sie sieht und entscheidet */
export const CASE_SEE = ['founder', 'coFounder', 'manager', 'management', 'modLead', 'moderator'];
/** Kategorie Entwicklung und Dev-Dateien */
export const DEV_SEE = ['founder', 'coFounder', 'manager', 'management', 'botWeb', 'devLead', 'developer', 'devTrial'];
export const ROBOT_SEE = ['founder', 'coFounder', 'manager', 'management', 'robotLead', 'robotTeam'];
// Kategorie Leitung: wer sie sieht
export const LEADERSHIP = ['founder', 'coFounder', 'manager', 'management', 'botWeb', 'social', 'devLead', 'modLead', 'supportLead'];
// /call: wen das Team dazuholen kann und wofür. Der Text steht so in der Auswahl (höchstens 100 Zeichen).
export const CALLS = [
  ['manager', 'Discord Manager: Server, Rollen, Bot und Discord-Probleme'],
  ['founder', 'Founder: Geschäftliches, Partnerschaften, letzte Entscheidung'],
  ['botWeb', 'Bot & Website: Fehler am Bot, Team-Panel oder an der Website'],
  ['management', 'Management: Beschwerden, Organisation, Absprachen'],
  ['social', 'Social Media: TikTok, Instagram, Kooperationen, Content'],
  ['devLead', 'Lead Developer: Fehler und Technik, die der Support nicht lösen kann'],
  ['security', 'Cyber Security: Sicherheitslücken, gehackte Konten, verdächtige Links'],
  ['modLead', 'Moderations-Leitung: Regelverstöße, Sperren, Streit'],
  ['supportLead', 'Support-Leitung: schwierige Support-Fälle, Eskalation'],
];

// ---------- Kategorien und Kanäle ----------
// perms: { everyone | <rollen-key>: { allow: [...], deny: [...] } }. Kanal-Rechte ergänzen die der Kategorie.
// @everyone (nicht freigeschaltet) sieht nur #willkommen und #regeln. Alles andere kommt über "Mitglied".
const staffSee = Object.fromEntries(STAFF.map((k) => [k, { allow: [P.ViewChannel] }]));
// Wer in den Info-Kanälen selbst schreiben darf (Bot-Befehle wie /ankündigung posten unabhängig davon über den Bot).
const writers = (...keys) => Object.fromEntries(keys.map((k) => [k, { allow: [P.SendMessages] }]));
const posters = writers('manager', 'management', 'social', 'devLead', 'developer');
// Bühnen-Moderation (Discord: Kanäle verwalten + Stummschalten + Verschieben): darf Leute auf die Bühne holen und runternehmen.
const stageMods = Object.fromEntries(['manager', 'management', 'social', 'devLead', 'developer', 'modLead', 'moderator']
  .map((k) => [k, { allow: [P.ManageChannels, P.MuteMembers, P.MoveMembers] }]));

// Einheitliches Schema: "<emoji>│<name>" (setup.js setzt beides zusammen). Textkanäle klein, mit Bindestrich; in geschlossenen Bereichen mit dem Bereich als Präfix
// (team-…, beta-…). Sprachkanäle groß geschrieben. Themen immer "Wofür. Wer schreibt bzw. was zu tun ist."
// Die Reihenfolge hier ist die Reihenfolge im Server; /server update benennt bestehende Kanäle um und sortiert sie neu.
export const CATEGORIES = [
  // Ganz oben, damit Spam-Bots ihn zuerst finden. Sichtbar wie die Community-Kanäle (Mitglied).
  { key: 'catHoneypot', name: 'Wichtig', channels: [
    // Falle für Spam-Bots: Menschen lesen die Warnung, Bots schreiben trotzdem und werden gebannt (src/automod.js onHoneypot)
    { key: 'honeypot', emoji: '⛔', name: 'nicht-schreiben', topic: 'Hier bitte NICHT schreiben. Wer hier schreibt, wird automatisch gebannt. Das ist eine Falle für Spam-Bots.' },
  ] },
  { key: 'catInfo', name: 'Information', perms: { everyone: { deny: WRITE } }, channels: [
    { key: 'welcome', emoji: '👋', name: 'willkommen', topic: 'Willkommen bei Ayvo. Hier findest du alles Wichtige auf einen Blick.', perms: { everyone: { allow: READ } } },
    { key: 'joins', emoji: '🚪', name: 'kommen-und-gehen', topic: 'Wer neu dazukommt und wer uns verlässt. Nur der Bot schreibt hier.' },
    { key: 'rules', emoji: '📜', name: 'regeln', topic: 'Die Regeln des Servers. Einmal bestätigen, dann ist alles freigeschaltet.', perms: { everyone: { allow: READ } } },
    // Der volle Wortlaut der Regeln für alle (AyGB, src/teamgesetz.js). #regeln bleibt mit Kurzfassung und Knopf, Discord verlangt den Kanal für Community-Server.
    { key: 'law', emoji: '⚖️', name: 'gesetzbuch', topic: 'Das Ayvo Gesetzbuch (AyGB) für alle auf dem Server, mit allen Paragraphen. Nur der Bot schreibt hier.', perms: { everyone: { allow: READ } } },
    { key: 'links', emoji: '🔗', name: 'wichtige-links', topic: 'Alle wichtigen Links rund um Ayvo. Nur das Team schreibt hier.' },
    { key: 'faq', emoji: '❓', name: 'faq', topic: 'Häufige Fragen: Hilfe, Vorschläge, Beta und wie du ins Team kommst. Nur der Bot schreibt hier.' },
    { key: 'news', emoji: '📢', name: 'ankündigungen', announcement: true, topic: 'Offizielle Neuigkeiten zu Ayvo. Nur das Team schreibt hier.', perms: writers('manager', 'management', 'social') },
    { key: 'changelog', emoji: '🔄', name: 'updates', announcement: true, topic: 'Neue Ayvo-Versionen und Änderungen. Nur das Team schreibt hier.', perms: posters },
    { key: 'teamUpdates', emoji: '🎉', name: 'team-updates', announcement: true, topic: 'Neu im Team und Beförderungen. Nur das Team schreibt hier.', perms: writers('manager', 'management') },
    { key: 'giveaways', emoji: '🎁', name: 'giveaways', topic: 'Gewinnspiele: per Button mitmachen, der Bot lost aus. Nur das Team startet Giveaways.', perms: writers('manager', 'management', 'social') },
    { key: 'roles', emoji: '🔔', name: 'rollen', topic: 'Benachrichtigungen auswählen. Einfach per Button an- und abmelden.' },
  ] },
  { key: 'catCommunity', name: 'Community', channels: [
    { key: 'general', emoji: '💬', name: 'allgemein', topic: 'Der Treffpunkt rund um Ayvo und Smart Home. Alle schreiben hier.' },
    { key: 'counting', emoji: '🔢', name: 'zählen', topic: 'Gemeinsam hochzählen: abwechselnd die nächste Zahl schreiben. Der Bot passt auf, dass sich niemand verzählt oder zweimal hintereinander schreibt.' },
    { key: 'setups', emoji: '🏠', name: 'setups', topic: 'Smart-Home-Setups zeigen: Bilder, Automationen, Ideen. Alle schreiben hier.' },
    { key: 'ideas', emoji: '💡', name: 'vorschläge', topic: 'Ideen und Wünsche für Ayvo. Einfach schreiben: Der Bot macht daraus eine Abstimmung, diskutiert wird im Thread.' },
    { key: 'offtopic', emoji: '🎲', name: 'off-topic', topic: 'Alles, was nicht zu Ayvo gehört. Alle schreiben hier.' },
    { key: 'lounge', emoji: '☕', name: 'Lounge', voice: true },
    // Wer hier beitritt, bekommt einen eigenen Kanal „Zu Hause von …“ (src/zuhause.js)
    { key: 'homeCreate', emoji: '➕', name: 'Zuhause erstellen', voice: true, perms: { everyone: { deny: [P.Speak, P.Stream, P.SendMessages, P.UseSoundboard] } } },
    // Bühne: Das Team spricht, alle anderen hören zu und melden sich per Hand heben. Braucht Community (setzt /setup).
    { key: 'stage', emoji: '🎤', name: 'Bühne', stage: true, perms: stageMods },
    // Wer 15 Minuten still in einem Sprachkanal sitzt, landet hier (Servereinstellung AFK).
    { key: 'afk', emoji: '💤', name: 'AFK', voice: true, perms: { everyone: { deny: [P.Speak, P.Stream] } } },
  ] },
  { key: 'catSupport', name: 'Support', channels: [
    { key: 'support', emoji: '🎫', name: 'support', topic: 'Ticket eröffnen: Kategorie wählen, Anliegen beschreiben. Die Antwort kommt in deinem privaten Thread.',
      perms: { everyone: { deny: [P.SendMessages, P.CreatePublicThreads, P.CreatePrivateThreads] },
               // Support-Team, Developer und Cyber Security (Fehler-Tickets) verwalten Tickets; Moderation kann es über ihre Server-Rechte.
               ...Object.fromEntries(['supportLead', 'support', 'supportTrial', 'securityLead', 'security', ...DEV_ROLES]
                 .map((k) => [k, { allow: [P.ManageThreads, P.ManageMessages] }])) } },
    // Wartende hören nur die Ansage. Das Team holt sie per "Annehmen" in einen privaten Raum.
    { key: 'waitingRoom', emoji: '📞', name: 'Warteraum', voice: true,
      perms: { everyone: { deny: [P.Speak, P.Stream, P.SendMessages, P.UseSoundboard] } } },
  ] },
  { key: 'catBeta', name: 'Beta', perms: { everyone: { deny: [P.ViewChannel] }, beta: { allow: [P.ViewChannel] }, ...staffSee }, channels: [
    // Bewerben als Beta-Tester: sehen alle, auch ohne Beta-Rolle (Button und Formular, Entscheidung in #team-beta-anfragen)
    { key: 'betaApply', emoji: '📝', name: 'beta-bewerbung', topic: 'Beta-Tester werden: per Button bewerben, das Team meldet sich per Direktnachricht.', perms: { everyone: { allow: [P.ViewChannel], deny: WRITE } } },
    { key: 'betaNews', emoji: '🧪', name: 'beta-infos', topic: 'Infos zu Beta-Versionen. Nur das Team schreibt hier.', perms: { everyone: { deny: WRITE }, ...posters } },
    { key: 'betaFeedback', emoji: '📝', name: 'beta-feedback', topic: 'Feedback und Fehler aus der Beta. Version bitte immer mit angeben.' },
  ] },
  // Team: was alle im Team brauchen. Leitung und Protokolle haben eigene Kategorien darunter.
  { key: 'catTeam', name: 'Team', perms: { everyone: { deny: [P.ViewChannel] }, ...staffSee }, channels: [
    { key: 'teamInfo', emoji: '📌', name: 'team-info', topic: 'So läuft die Arbeit im Team: Tickets, Bewerbungen, Team-Panel und die wichtigsten Links. Nur der Bot schreibt hier.',
      perms: { everyone: { deny: WRITE } } },
    { key: 'teamLaw', emoji: '⚖️', name: 'team-gesetzbuch', topic: 'Das Ayvo Team-Gesetzbuch (AyTGB), nur fürs Team. Nur der Bot schreibt hier.',
      perms: { everyone: { deny: WRITE } } },
    { key: 'elections', emoji: '🗳️', name: 'team-wahlen', topic: 'Freie Stellen im Team: Ausschreibung, Kandidaturen und Ergebnis. Nur fürs Team, gewählt wird geheim auf der Website. Nur der Bot schreibt hier.',
      perms: { everyone: { deny: WRITE } } },
    { key: 'teamRequests', emoji: '🗂️', name: 'team-anträge', topic: 'Anträge auf Rechte, Zugänge und Ausnahmen. Stellen über den Knopf ganz oben, die zuständige Stelle entscheidet hier. Nur der Bot schreibt.',
      perms: { everyone: { deny: WRITE } } },
    { key: 'lawCases', emoji: '🚨', name: 'team-fälle', topic: 'Eingereichte Formulare: Einsprüche, Meldungen und Auskünfte mit Vorprüfung durch Ayvo AI. Entschieden wird auf der Website. Nur Moderation und Leitung.',
      perms: { everyone: { deny: WRITE }, ...Object.fromEntries(STAFF.filter((k) => !CASE_SEE.includes(k)).map((k) => [k, { deny: [P.ViewChannel] }])) } },
    // Wer im Team wofür zuständig ist, mit Namen (früher oben in #team-info). Der Bot hält die Liste aktuell.
    { key: 'teamList', emoji: '👥', name: 'team-liste', topic: 'Wer im Team wofür zuständig ist und an wen sich Mitglieder wenden. Der Bot hält die Liste aktuell.',
      perms: { everyone: { deny: WRITE } } },
    { key: 'teamDocs', emoji: '📚', name: 'team-docs', topic: 'Wichtige Links und Dokumente fürs Team. Oben die Links vom Bot, darunter posten Leitungen und Management Anleitungen und Dateien.',
      perms: { everyone: { deny: WRITE }, ...writers('founder', 'coFounder', 'manager', 'management', 'devLead', 'modLead', 'supportLead') } },
    { key: 'teamNews', emoji: '📰', name: 'team-news', topic: 'Neuigkeiten und neue Aufgaben fürs Team, z.B. für die Entwicklung. Founder, Leitungen und Management schreiben hier, Partner lesen mit.',
      perms: { everyone: { deny: WRITE }, partner: { allow: READ }, ...Object.fromEntries(['founder', 'coFounder', 'manager', 'management', 'devLead', 'modLead', 'supportLead'].map((k) => [k, { allow: [P.SendMessages] }])) } },
    // Partner sehen von der Team-Kategorie nur diesen Kanal und schreiben mit
    { key: 'teamChat', emoji: '💬', name: 'team-chat', topic: 'Interner Austausch des Ayvo Teams. Alle im Team und unsere Partner schreiben hier.',
      perms: { partner: { allow: [...READ, ...WRITE] } } },
    { key: 'teamVoice', emoji: '🎧', name: 'Team-Besprechung', voice: true },
  ] },
  // Leitung: nur Founder, Discord Manager, Management und die Leitungen (Bot & Website, Social Media, Entwicklung, Moderation, Support)
  // Robotik: nur das Robotik-Team und Founder, Discord Manager, Management. Bewerbungen dafür sieht im Team nur der Robotik-Leader.
  { key: 'catRobot', name: 'Robotik', perms: { everyone: { deny: [P.ViewChannel] }, ...Object.fromEntries(ROBOT_SEE.map((k) => [k, { allow: [P.ViewChannel] }])) }, channels: [
    { key: 'robotInfo', emoji: '📌', name: 'robotik-infos', topic: 'Wichtiges, Ziele und Absprachen des Robotik-Teams. Nur der Robotik-Leader schreibt hier.', perms: { everyone: { deny: WRITE }, ...writers('robotLead', 'manager', 'management') } },
    { key: 'robotChat', emoji: '🤖', name: 'robotik-chat', topic: 'Austausch im Robotik-Team. Alle im Robotik-Team schreiben hier.' },
    { key: 'robotDev', emoji: '🛠️', name: 'robotik-entwicklung', topic: 'Fortschritt, Bauteile, Code und Probleme der Roboterentwicklung. Alle im Robotik-Team schreiben hier.' },
    { key: 'robotApps', emoji: '📄', name: 'robotik-bewerbungen', topic: 'Bewerbungen fürs Robotik-Team als PDF. Nur Robotik-Leader, Founder, Discord Manager und Management.',
      perms: { everyone: { deny: WRITE }, robotTeam: { deny: [P.ViewChannel] } } },
    { key: 'robotVoice', emoji: '🔊', name: 'Robotik-Besprechung', voice: true },
    { key: 'robotLab', emoji: '🔧', name: 'Robotik-Werkstatt', voice: true },
  ] },
  // Entwicklung: Austausch, Dateien und Besprechung. Große Dateien liegen auf der Website (src/devdateien.js), hier landet der Link.
  { key: 'catDev', name: 'Entwicklung', perms: { everyone: { deny: [P.ViewChannel] }, ...Object.fromEntries(DEV_SEE.map((k) => [k, { allow: [P.ViewChannel] }])) }, channels: [
    { key: 'devInfo', emoji: '📌', name: 'dev-infos', topic: 'Ziele, Absprachen und Wichtiges für die Entwicklung. Lead Developer und Leitung schreiben hier.', perms: { everyone: { deny: WRITE }, ...writers('founder', 'coFounder', 'manager', 'management', 'botWeb', 'devLead') } },
    { key: 'devChat', emoji: '💻', name: 'dev-chat', topic: 'Austausch in der Entwicklung. Der Bot prüft Nachrichten und Dateien auf Passwörter und Schlüssel.' },
    { key: 'devHelp', emoji: '🧩', name: 'dev-hilfe', topic: 'Du hängst fest oder brauchst ein zweites Paar Augen? Frag hier, am besten mit Code und Fehlermeldung.' },
    { key: 'devFiles', emoji: '📦', name: 'dev-dateien', topic: 'Geteilte Dateien mit Prüfergebnis. Hochladen bis 2 GB über den Knopf ganz oben. Nur der Bot schreibt hier.', perms: { everyone: { deny: WRITE } } },
    { key: 'devVoice', emoji: '🔊', name: 'Dev-Besprechung', voice: true },
  ] },
  // Cyber Security: nur das Security-Team und die Gründer. Bewerbungen dafür nimmt nur der Inhaber oder der Security Lead an (APPLY_ROUTES).
  { key: 'catSecurity', name: 'Cyber Security', perms: { everyone: { deny: [P.ViewChannel] }, ...Object.fromEntries(SECURITY_SEE.map((k) => [k, { allow: [P.ViewChannel] }])) }, channels: [
    { key: 'securityNews', emoji: '📢', name: 'security-news', topic: 'Sicherheitsmeldungen, Vorfälle und Aufgaben für Cyber Security. Der Bot prüft das System alle 6 Stunden und meldet Funde hier, sonst schreiben nur der Security Lead und die Gründer.', perms: { everyone: { deny: WRITE }, ...writers('securityLead') } },
    { key: 'securityChat', emoji: '🔐', name: 'security-chat', topic: 'Austausch im Security-Team. Alle von Cyber Security schreiben hier. Keine Passwörter oder Schlüssel posten.' },
    { key: 'securityApps', emoji: '📄', name: 'security-bewerbungen', topic: 'Bewerbungen für Cyber Security als PDF. Annehmen und ablehnen können nur der Inhaber und der Security Lead.',
      perms: { everyone: { deny: WRITE }, security: { deny: [P.ViewChannel] } } },
  ] },
  { key: 'catLead', name: 'Leitung', perms: { everyone: { deny: [P.ViewChannel] }, ...Object.fromEntries(LEADERSHIP.map((k) => [k, { allow: [P.ViewChannel] }])) }, channels: [
    // Chat der Leitung. Hier meldet der Bot das Ende der Testphase.
    { key: 'leadChat', emoji: '🗝️', name: 'leitung', topic: 'Austausch der Leitung. Der Bot meldet hier, wenn die Testphase eines Trainees vorbei ist.',
      perms: Object.fromEntries(['developer', 'devTrial', 'moderator', 'support', 'supportTrial'].map((k) => [k, { deny: [P.ViewChannel] }])) },
    // Nur Founder, Discord Manager und Management, ohne die Team-Leitungen
    { key: 'managementChat', emoji: '🏛️', name: 'management', topic: 'Austausch von Founder, Discord Manager und Management.',
      perms: Object.fromEntries(['botWeb', 'social', 'devLead', 'modLead', 'supportLead'].map((k) => [k, { deny: [P.ViewChannel] }])) },
    // Bewerbungen sehen nur Leitungen, Management, Discord Manager, Founder und APPLY_VIEWERS (einzelne Personen, auch PDFs und /bewerbungen).
    { key: 'applications', emoji: '📄', name: 'team-bewerbungen', topic: 'Eingegangene Bewerbungen als PDF. Nur Leitungen und Management.',
      perms: { everyone: { deny: WRITE }, ...Object.fromEntries(APPLY_VIEWERS.map((id) => [id, { allow: [P.ViewChannel] }])), ...Object.fromEntries(['social', 'developer', 'devTrial', 'moderator', 'support', 'supportTrial'].map((k) => [k, { deny: [P.ViewChannel] }])) } },
    // Teambeschwerden sehen nur Founder, Discord Manager und Management (nie das betroffene Teammitglied).
    { key: 'complaints', emoji: '📮', name: 'team-beschwerden', topic: 'Beschwerden über Teammitglieder. Nur Founder, Discord Manager und Management. Antworten gehen per DM.',
      perms: { everyone: { deny: WRITE }, ...Object.fromEntries(STAFF.filter((k) => !['manager', 'management'].includes(k)).map((k) => [k, { deny: [P.ViewChannel] }])) } },
    { key: 'betaRequests', emoji: '🧪', name: 'team-beta-anfragen', topic: 'Beta-Bewerbungen. Entscheiden dürfen alle Leitungen und wem eine Bewerbung zugeteilt ist.', // die beiden Leitungen gehören nicht zur Kategorie, entscheiden hier aber mit
      perms: { everyone: { deny: WRITE }, robotLead: { allow: [P.ViewChannel] }, securityLead: { allow: [P.ViewChannel] } } },
  ] },
  // Partner: alle mit der Rolle Partner und die Leitung. Im Chat schreiben alle davon, News nur die Leitung.
  // Die Schlüssel heißen weiter veltron…, daran hängen die bestehenden Kanäle auf dem Server samt Verlauf.
  { key: 'catVeltron', name: 'Partner', perms: { everyone: { deny: [P.ViewChannel] }, partner: { allow: READ }, ...Object.fromEntries(LEADERSHIP.map((k) => [k, { allow: [P.ViewChannel] }])) }, channels: [
    { key: 'veltronNews', emoji: '📢', name: 'partner-news', topic: 'Neuigkeiten zur Partnerschaft mit Ayvo. Nur die Leitung schreibt hier.', perms: { everyone: { deny: WRITE }, partner: { deny: WRITE } } },
    { key: 'veltronChat', emoji: '💬', name: 'partner-chat', topic: 'Austausch zwischen Partnern und der Ayvo-Leitung. Alle hier schreiben.', perms: { partner: { allow: WRITE } } },
  ] },
  // Bewerbungsgespräche: Kennenlerngespräche mit Bewerbern. Nur das Team sieht die Kanäle und holt Bewerber per Verschieben (Lounge) herein.
  { key: 'catInterview', name: 'Bewerbungsgespräche', perms: { everyone: { deny: [P.ViewChannel] }, ...staffSee }, channels: [
    { key: 'interview1', emoji: '🎙️', name: 'Gespräch 1', voice: true },
    { key: 'interview2', emoji: '🎙️', name: 'Gespräch 2', voice: true },
    { key: 'interview3', emoji: '🎙️', name: 'Gespräch 3', voice: true },
  ] },
  // Protokolle: was der Bot und Discord melden. Das ganze Team sieht sie, schreiben tut nur der Bot.
  { key: 'catLogs', name: 'Protokolle', perms: { everyone: { deny: [P.ViewChannel] }, ...staffSee }, channels: [
    { key: 'ticketLog', emoji: '📋', name: 'team-ticket-log', topic: 'Protokoll aller Tickets. Nur der Bot schreibt hier.', perms: { everyone: { deny: WRITE } } },
    // Webhooks der Ayvo-App (Webhook in den Kanal-Einstellungen unter Integrationen anlegen). Nur Entwicklung und Leitung sehen ihn.
    { key: 'appHooks', emoji: '📲', name: 'team-app-webhooks', topic: 'Automatische Meldungen der Ayvo-App per Webhook. Nur die App schreibt hier. Sichtbar für Entwicklung, Cyber Security und Leitung.',
      perms: { everyone: { deny: WRITE }, ...Object.fromEntries(STAFF.filter((k) => !['manager', 'botWeb', 'management', 'devLead', 'developer', 'devTrial', 'securityLead', 'security'].includes(k)).map((k) => [k, { deny: [P.ViewChannel] }])) } },
    { key: 'modLog', emoji: '🛡️', name: 'team-moderation', topic: 'AutoMod-Meldungen und Verwarnungen. Nur der Bot schreibt hier.', perms: { everyone: { deny: WRITE } } },
    { key: 'updates', emoji: '📡', name: 'team-hinweise', topic: 'Meldungen von Discord an die Server-Verwaltung. Nur Discord schreibt hier.', perms: { everyone: { deny: WRITE } } },
  ] },
  // Büro (nur fürs Team, ganz unten): Termin bei den hochrangigen Rollen (OFFICE). In den Büro-Warteraum, in #rezeption
  // die Person auswählen, sie bekommt in #büro-anfragen einen Ping und holt einen per "Annehmen" in einen privaten Büro-Raum.
  // Partner sehen von Büro nur Rezeption und Büro-Warteraum (büro-anfragen bleibt zu)
  { key: 'catOffice', name: 'Büro', perms: { everyone: { deny: [P.ViewChannel] }, partner: { allow: READ }, ...staffSee }, channels: [
    { key: 'reception', emoji: '🛎️', name: 'rezeption', topic: 'Termin im Büro: erst in den Büro-Warteraum, dann hier auswählen, zu wem du möchtest.',
      perms: { everyone: { deny: WRITE } } },
    { key: 'officeWait', emoji: '🪑', name: 'Büro-Warteraum', voice: true,
      perms: { everyone: { deny: [P.Speak, P.Stream, P.SendMessages, P.UseSoundboard] } } },
    { key: 'officeRequests', emoji: '📨', name: 'büro-anfragen', topic: 'Anfragen aus der Rezeption. Annehmen holt die Person in einen privaten Büro-Raum.',
      perms: { everyone: { deny: WRITE }, partner: { deny: [P.ViewChannel] }, ...Object.fromEntries(STAFF.filter((k) => !OFFICE.includes(k)).map((k) => [k, { deny: [P.ViewChannel] }])),
               ...Object.fromEntries(OFFICE.map((k) => [k, { allow: [P.ViewChannel] }])) } },
  ] },
];

// Kanäle, die es nicht mehr geben soll: /server update löscht sie, falls der Bot sie angelegt hat (Schlüssel wie oben).
export const REMOVED_CHANNELS = ['teamHelp'];

// ---------- Links in #wichtige-links (Buttons, höchstens 20) ----------
// Bewerbung und Ticket kommen automatisch dazu. Eigene Links hier eintragen, danach /server update.
// Beispiel: { label: 'Website', url: 'https://example.com', text: 'Alles über Ayvo' }
export const LINKS = [];

// ---------- Bewerbungen über die Website (/bewerben) ----------
export const APPLY_POSITIONS = ['Support', 'Moderation', 'Developer', 'Robotik', 'Cyber Security', 'Sonstiges'];
// Für #faq: ab welchem Alter und mit welchen Voraussetzungen man sich auf welche Stelle bewerben kann. Ändern, dann /server update.
export const APPLY_REQUIREMENTS = [
  { position: 'Support', minAge: 14, needs: ['Grundwissen zu Smart Home, am besten mit Home Assistant', 'Freundlich und geduldig, auch bei Anfängerfragen', 'Regelmäßig Zeit für Tickets'] },
  { position: 'Developer', minAge: 14, needs: ['Erfahrung mit Webcoding (HTML, CSS, JavaScript) oder Home Assistant', 'Eigene Projekte, die du zeigen kannst (GitHub-Profil ist Pflicht)', 'Lust, im Team an Ayvo mitzubauen'] },
  { position: 'Moderation', minAge: 14, needs: ['Kennst die Regeln und bleibst fair und ruhig', 'Regelmäßig auf dem Server aktiv'] },
  { position: 'Cyber Security', minAge: 14, needs: ['Grundwissen zu Web- und Serversicherheit', 'Du meldest Lücken vertraulich und testest nur mit Erlaubnis', 'Sorgfältig und verschwiegen'] },
];
// Gilt für alle Stellen
export const APPLY_EVERYONE = ['Du bist motiviert und hast echtes Interesse an Ayvo', 'Du hast schon ein paar eigene Projekte (egal wie groß)', 'Du bist zuverlässig und meldest dich, wenn du mal keine Zeit hast'];
// Nur bei Developer: Antworten auf "Programmierst du mit KI (Vibe Coding)?" (dazu ist das GitHub-Profil Pflicht)
export const APPLY_VIBE = ['Ja, vor allem mit KI', 'Teilweise, KI als Hilfe', 'Nein, ich schreibe selbst'];
// Testaufgabe für Developer-Bewerbungen. Daraus entstehen die Karte im Ticket und die PDF-Anleitung (src/pdf.js).
export const DEV_TASK = {
  days: 7,
  title: 'Licht-Kachel',
  hours: '2 bis 3 Stunden',
  intro: 'Baue eine kleine Web-Seite mit Kacheln für Lichter, so wie im Ayvo-Dashboard. HTML, CSS und JavaScript reichen, React, Vue oder Svelte sind auch in Ordnung.',
  must: [
    'Drei Räume aus einer kleinen JSON-Datei, je Kachel Name und Zustand (an oder aus)',
    'Klick auf die Kachel schaltet das Licht an oder aus',
    'Schieberegler für die Helligkeit von 0 bis 100 %, bei 0 ist das Licht aus',
    'Dunkles, ruhiges Design, das auch auf dem Handy funktioniert',
  ],
  readme: 'Lege alles in ein öffentliches GitHub-Repository mit einer kurzen README: wie man es startet und wofür du KI genutzt hast. KI ist erlaubt, du solltest den Code aber erklären können.',
  // Nur in der PDF-Anleitung
  example: [
    '{',
    '  "rooms": [',
    '    { "name": "Wohnzimmer", "lights": [',
    '      { "id": "decke", "name": "Deckenlicht", "on": true, "brightness": 80 },',
    '      { "id": "stehlampe", "name": "Stehlampe", "on": false, "brightness": 0 }',
    '    ] },',
    '    { "name": "Küche", "lights": [',
    '      { "id": "arbeitsplatte", "name": "Arbeitsplatte", "on": true, "brightness": 100 }',
    '    ] },',
    '    { "name": "Schlafzimmer", "lights": [',
    '      { "id": "nachttisch", "name": "Nachttisch", "on": false, "brightness": 0 }',
    '    ] }',
    '  ]',
    '}',
  ],
  steps: [
    'Lege ein öffentliches GitHub-Repository an, z.B. ayvo-testaufgabe.',
    'Speichere die Beispieldaten als lights.json und lade sie beim Start der Seite.',
    'Zeige je Raum eine Überschrift und darunter eine Kachel pro Licht mit Name, Zustand und Helligkeit.',
    'Ein Klick auf die Kachel schaltet um. Beim Einschalten ohne Helligkeit startet das Licht bei 100 %.',
    'Der Schieberegler ändert die Helligkeit. Steht er auf 0, ist das Licht aus, wird er hochgezogen, geht es an.',
    'Mach das Design dunkel und ruhig und prüfe es auf einem schmalen Bildschirm (etwa 375 Pixel breit).',
    'Schreib die README: Start in ein bis zwei Befehlen oder einfach index.html öffnen, und wofür du KI genutzt hast.',
    'Gib den Link zum Repository über den Button im Ticket ab.',
  ],
  criteria: [
    'Funktioniert alles aus der Liste, ohne Fehler in der Browser-Konsole?',
    'Ist der Code verständlich aufgebaut und kannst du ihn erklären?',
    'Sieht es ordentlich aus, auch auf dem Handy?',
    'Lässt sich das Projekt mit der README ohne Rückfragen starten?',
  ],
  bonus: [
    'Zustand bleibt nach dem Neuladen erhalten (z.B. localStorage)',
    'Bedienbar mit der Tastatur (Tab und Enter oder Leertaste)',
    'Ein Schalter "Alle aus" pro Raum',
  ],
};
DEV_TASK.text = [DEV_TASK.intro, ...DEV_TASK.must.map((m) => `- ${m}`), DEV_TASK.readme, `Rechne mit etwa ${DEV_TASK.hours}. Die ausführliche Anleitung steht im PDF.`].join('\n');
export const APPLY_COOLDOWN_DAYS = 7; // so oft darf sich dieselbe Person bewerben
// Rolle, die eine angenommene Bewerbung automatisch bekommt (Sonstiges: Rolle von Hand per /teamupdate).
// Testphase: Trainee-Rolle -> [volle Rolle, zuständige Leitung]. Nach TRIAL_DAYS Tagen meldet der Bot in #leitung.
export const TRIALS = { devTrial: ['developer', 'devLead'], supportTrial: ['support', 'supportLead'] };
export const TRIAL_DAYS = 14;

// Aktivitäts-Check fürs Team. plan: Standard, solange mit /aktivcheck nichts anderes eingestellt ist (Wochentage mit 0 = Sonntag, deutsche Uhrzeit, Frist in Tagen).
// misses: beim wievielten Verpassen in Folge die Team-Rollen weg sind.
export const ACTIVITY = { plan: { days: [1], time: '00:02', limit: 3 }, misses: 2 };
export const APPLY_ROLES = { Support: 'supportTrial', Moderation: 'moderator', Developer: 'devTrial', Robotik: 'robotTeam', 'Cyber Security': 'security' };
// Stellen mit eigenem Bewerbungskanal und eigenen Zuständigen (statt #team-bewerbungen und APPLY_PING).
// deciders: nur diese Rollen und der Inhaber (OWNER_ID) entscheiden, sonst niemand, auch nicht Co-Founder, Management oder Administratoren.
export const APPLY_ROUTES = { Robotik: { channel: 'robotApps', ping: ['robotLead', 'management'] }, 'Cyber Security': { channel: 'securityApps', ping: ['founder', 'securityLead'], deciders: ['securityLead'] } };
// Wer über Bewerbungen entscheidet: alle mit "Rollen verwalten" und die Team-Leitungen. Sie werden im Bewerbungs-Ticket gepingt.
export const APPLY_PING = ['management', 'devLead', 'modLead', 'supportLead'];

// ---------- Ticket-Kategorien (Buttons im Support-Panel) ----------
// bot: Hier antwortet zuerst der Bot, das Team wird erst gepingt, wenn er nicht weiterkommt. Ohne diese Angabe sofort.
export const TICKET_TYPES = {
  general: { label: 'Allgemeine Frage', emoji: 'info', bot: true },
  tech:    { label: 'Technischer Support', emoji: 'einstellungen', bot: true },
  bug:     { label: 'Fehler melden', emoji: 'bug', bot: true },
  partner: { label: 'Partnerschaft & Presse', emoji: 'link' },
  online:  { label: 'Online-Support', emoji: 'info', web: true }, // kommt von der Website, nie aus dem Discord-Panel
  beta:    { label: 'Beta-Gespräch', emoji: 'beta', web: true }, // Zuständige und Beta-Bewerber (src/beta.js), nie aus dem Discord-Panel
  apply:   { label: 'Bewerbung', emoji: 'community',
    subject: ['Für welche Rolle?', 'z.B. Support, Moderator oder Developer'],
    details: ['Über dich', 'Alter, Erfahrung, warum du ins Team möchtest und wie viel Zeit du hast'] },
};
// Developer ohne weitere Team-Rolle sehen im Team-Panel nur diese Ticket-Kategorien.
export const DEV_TICKET_TYPES = ['bug', 'tech'];
