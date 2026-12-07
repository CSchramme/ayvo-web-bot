// Server-Aufbau als Daten: Rollen, Kategorien, Kanäle, Rechte, Ticket-Kategorien.
// Änderungen hier und danach /setup erneut ausführen. Bestehendes wird aktualisiert, nicht doppelt angelegt.
import { PermissionFlagsBits as P } from 'discord.js';

export const OWNER_ID = '1325861926663880769';   // Inhaber von Ayvo: bekommt die Rolle Owner
export const MANAGER_ID = '1227890622153883668'; // Discord Manager: bekommt die Rolle Discord Manager, darf als Einziger /setup
export const GUILD_ID = '1579506402114670612';

// ---------- Rechte-Bausteine ----------
const BASE = [ // normale Mitglieder
  P.ViewChannel, P.ReadMessageHistory, P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads,
  P.EmbedLinks, P.AttachFiles, P.AddReactions, P.UseExternalEmojis, P.UseExternalStickers,
  P.UseApplicationCommands, P.ChangeNickname, P.CreateInstantInvite, P.SendVoiceMessages, P.SendPolls,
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
// Nur Owner hat Administrator. Team-Rollen bringen die Mitglieds-Rechte selbst mit.
// Status-Rollen (Partner, Beta, Besitzer) haben keine eigenen Rechte, nur Kanal-Zugänge.
export const ROLES = [
  { key: 'founder',    name: 'Owner',        color: 0xFFFFFF, hoist: true, perms: [P.Administrator] },
  { key: 'manager',    name: 'Discord Manager', color: 0xEEF0F2, hoist: true, perms: LEAD },
  { key: 'management', name: 'Management',   color: 0xE3E6EA, hoist: true, perms: LEAD },
  { key: 'developer',  name: 'Developer',    color: 0xC8CDD4, hoist: true, perms: [...BASE,
    P.MentionEveryone, P.ManageEvents, P.CreateEvents, P.PrioritySpeaker] },
  { key: 'moderator',  name: 'Moderator',    color: 0xADB4BD, hoist: true, perms: [...BASE, ...MOD] },
  { key: 'support',    name: 'Support',      color: 0x939AA4, hoist: true, perms: BASE },
  { key: 'bots',       name: 'Bots',         color: 0x5E656E, hoist: true, perms: [] },
  { key: 'partner',    name: 'Partner',      color: 0xB9C4CF, hoist: true, perms: [] },
  { key: 'og',         name: 'OG',           color: 0xD4D7DC, perms: [] },
  { key: 'beta',       name: 'Beta-Tester',  color: 0x96A8BA, perms: [] },
  { key: 'customer',   name: 'Ayvo Besitzer', color: 0xA7B6C5, perms: [] },
  { key: 'member',     name: 'Mitglied',     color: 0, perms: BASE },
  { key: 'pingNews',   name: 'Ankündigungen', color: 0, perms: [], ping: { label: 'Ankündigungen', emoji: 'ankuendigung' } },
  { key: 'pingUpdates', name: 'Updates',     color: 0, perms: [], ping: { label: 'Updates', emoji: 'update' } },
];
// Wer in diesem Zeitraum (deutsche Zeit) etwas schreibt, bekommt automatisch die Rolle OG. Ende ist exklusiv.
export const OG_WEEK = { from: new Date('2026-12-07T00:00:00+01:00'), until: new Date('2026-12-15T00:00:00+01:00') };
export const isOgWeek = (now = new Date()) => now >= OG_WEEK.from && now < OG_WEEK.until;
export const STAFF = ['manager', 'management', 'developer', 'moderator', 'support'];
// Diese Rollen werden bei neuen Tickets und Sprach-Support-Anrufen gepingt.
export const TICKET_PING = ['support', 'moderator'];

// ---------- Kategorien und Kanäle ----------
// perms: { everyone | <rollen-key>: { allow: [...], deny: [...] } }. Kanal-Rechte ergänzen die der Kategorie.
// @everyone (nicht freigeschaltet) sieht nur #willkommen und #regeln. Alles andere kommt über "Mitglied".
const staffSee = Object.fromEntries(STAFF.map((k) => [k, { allow: [P.ViewChannel] }]));
const posters = Object.fromEntries(['manager', 'management', 'developer'].map((k) => [k, { allow: [P.SendMessages] }]));

export const CATEGORIES = [
  { key: 'catInfo', name: 'Information', perms: { everyone: { deny: WRITE } }, channels: [
    { key: 'welcome', name: 'willkommen', topic: 'Willkommen bei Ayvo. Alles Wichtige auf einen Blick.', perms: { everyone: { allow: READ } } },
    { key: 'rules', name: 'regeln', topic: 'Regeln lesen und bestätigen, um den Server freizuschalten.', perms: { everyone: { allow: READ } } },
    { key: 'news', name: 'ankündigungen', announcement: true, topic: 'Offizielle Neuigkeiten rund um Ayvo.', perms: posters },
    { key: 'changelog', name: 'changelog', announcement: true, topic: 'Software-Updates und Änderungen an Ayvo.', perms: posters },
    { key: 'teamUpdates', name: 'team-updates', announcement: true, topic: 'Neu im Team, Beförderungen und Abschiede.', perms: posters },
    { key: 'roles', name: 'rollen', topic: 'Wähle, worüber du benachrichtigt werden möchtest.' },
  ] },
  { key: 'catCommunity', name: 'Community', channels: [
    { key: 'general', name: 'allgemein', topic: 'Der Treffpunkt für alles rund um Ayvo und Smart Home.' },
    { key: 'setups', name: 'smart-home-setups', topic: 'Zeig dein Setup: Bilder, Automationen, Ideen.' },
    { key: 'ideas', name: 'vorschläge', topic: 'Ideen und Wünsche für Ayvo. Diskussion bitte im Thread zum Vorschlag.' },
    { key: 'offtopic', name: 'off-topic', topic: 'Alles, was nicht zu Ayvo passt.' },
    { key: 'lounge', name: 'Lounge', voice: true },
  ] },
  { key: 'catSupport', name: 'Support', channels: [
    { key: 'support', name: 'support', topic: 'Ticket eröffnen: Kategorie wählen, Anliegen beschreiben. Die Antwort kommt in deinem privaten Thread.',
      perms: { everyone: { deny: [P.SendMessages, P.CreatePublicThreads, P.CreatePrivateThreads] },
               support: { allow: [P.ManageThreads, P.ManageMessages] },
               developer: { allow: [P.ManageThreads, P.ManageMessages] } } }, // Developer helfen bei Fehler-Tickets
    // Wartende hören nur die Ansage. Das Team holt sie per "Annehmen" in einen privaten Raum.
    { key: 'waitingRoom', name: 'Warteraum', voice: true,
      perms: { everyone: { deny: [P.Speak, P.Stream, P.SendMessages, P.UseSoundboard] } } },
  ] },
  { key: 'catBeta', name: 'Beta', perms: { everyone: { deny: [P.ViewChannel] }, beta: { allow: [P.ViewChannel] }, ...staffSee }, channels: [
    { key: 'betaNews', name: 'beta-news', topic: 'Infos zu Beta-Versionen. Nur für Beta-Tester.', perms: { everyone: { deny: WRITE }, ...posters } },
    { key: 'betaFeedback', name: 'beta-feedback', topic: 'Feedback und Fehler aus der Beta. Version immer mit angeben.' },
  ] },
  { key: 'catTeam', name: 'Team', perms: { everyone: { deny: [P.ViewChannel] }, ...staffSee }, channels: [
    { key: 'teamChat', name: 'team-chat', topic: 'Interner Austausch des Ayvo Teams.' },
    { key: 'ticketLog', name: 'ticket-log', topic: 'Protokoll aller Tickets. Nur der Bot schreibt hier.', perms: { everyone: { deny: WRITE } } },
    { key: 'updates', name: 'server-updates', topic: 'Hinweise von Discord an die Server-Verwaltung.' },
    { key: 'teamVoice', name: 'Team-Besprechung', voice: true },
  ] },
];

// ---------- Ticket-Kategorien (Buttons im Support-Panel) ----------
export const TICKET_TYPES = {
  general: { label: 'Allgemeine Frage', emoji: 'info' },
  tech:    { label: 'Technischer Support', emoji: 'einstellungen' },
  bug:     { label: 'Fehler melden', emoji: 'bug' },
  partner: { label: 'Partnerschaft & Presse', emoji: 'link' },
  apply:   { label: 'Bewerbung', emoji: 'community',
    subject: ['Für welche Rolle?', 'z.B. Support, Moderator oder Developer'],
    details: ['Über dich', 'Alter, Erfahrung, warum du ins Team möchtest und wie viel Zeit du hast'] },
};
// Developer ohne weitere Team-Rolle sehen im Team-Panel nur diese Ticket-Kategorien.
export const DEV_TICKET_TYPES = ['bug', 'tech'];
