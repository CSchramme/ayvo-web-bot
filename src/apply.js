// Bewerbungen über die Website: prüfen, als PDF im Ayvo-Design erzeugen und in #team-bewerbungen posten.
import { escapeMarkdown } from 'discord.js';
import { APPLY_COOLDOWN_DAYS, APPLY_POSITIONS } from './config.js';
import { applicationPdf } from './pdf.js';
import { card, em, save, state } from './ui.js';

state.applications ??= {}; // userId -> { at, num }. Nur Zeitpunkt und Nummer, die Inhalte stehen im PDF in Discord.

/** Zeitpunkt, ab dem sich die Person wieder bewerben darf, oder null. */
export function nextApplyAt(userId, now = Date.now()) {
  const last = state.applications[userId];
  const next = last ? last.at + APPLY_COOLDOWN_DAYS * 86_400_000 : 0;
  return next > now ? next : null;
}

const text = (v, min, max) => {
  const s = String(v ?? '').trim();
  return s.length >= min && s.length <= max ? s : null;
};

/** Prüft die Formulardaten. Rückgabe: Fehlertext oder die bereinigten Angaben. */
export function validateApplication(b) {
  const age = Number(b?.age);
  const data = {
    name: text(b?.name, 2, 60),
    age: Number.isInteger(age) && age >= 13 && age <= 99 ? age : null,
    position: APPLY_POSITIONS.includes(b?.position) ? b.position : null,
    hours: text(b?.hours, 2, 120),
    about: text(b?.about, 30, 1500),
    experience: text(b?.experience, 0, 1500),
    motivation: text(b?.motivation, 30, 1500),
  };
  const missing = {
    name: 'Bitte gib deinen Namen an (2 bis 60 Zeichen).',
    age: 'Bitte gib ein gültiges Alter an (ab 13).',
    position: 'Bitte wähle eine Position.',
    hours: 'Bitte gib an, wie viel Zeit du hast.',
    about: 'Erzähl uns etwas mehr über dich (mindestens 30 Zeichen).',
    experience: 'Der Text zur Erfahrung ist zu lang (höchstens 1500 Zeichen).',
    motivation: 'Schreib uns etwas mehr zu deiner Motivation (mindestens 30 Zeichen).',
  };
  for (const [k, msg] of Object.entries(missing)) if (data[k] === null) return msg;
  if (b?.consent !== true) return 'Bitte bestätige die Einwilligung zur Verarbeitung deiner Angaben.';
  return data;
}

const slug = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Bewerber';

/** Rückgabe: Fehlertext oder null. */
export async function submitApplication(guild, member, body) {
  if (nextApplyAt(member.id)) return 'Du hast dich vor Kurzem schon beworben. Bitte warte auf unsere Antwort.';
  const channel = guild.channels.cache.get(state.channels.applications);
  if (!channel) return 'Bewerbungen sind gerade nicht möglich. Bitte versuche es später erneut.';
  const data = validateApplication(body);
  if (typeof data === 'string') return data;

  state.applicationCount = (state.applicationCount ?? 0) + 1;
  const a = { ...data, num: state.applicationCount, userId: member.id, tag: member.user.username, at: Date.now() };
  state.applications[member.id] = { at: a.at, num: a.num }; // vor dem Warten eintragen: doppeltes Absenden wird abgewiesen
  save();
  try {
    const pdf = await applicationPdf(a);
    const e = (s) => escapeMarkdown(String(s));
    await channel.send(card({
      sections: [`### ${em('community')} Bewerbung #${a.num}: ${e(a.position)}\n` +
        `**Von:** <@${member.id}> (@${e(a.tag)})\n**Name:** ${e(a.name)}\n**Alter:** ${a.age}\n**Verfügbarkeit:** ${e(a.hours)}`],
      attachments: [{ name: `Bewerbung-${String(a.num).padStart(4, '0')}-${slug(a.name)}.pdf`, data: pdf }],
      footer: `Eingegangen <t:${Math.floor(a.at / 1000)}:F> über das Bewerbungsformular`,
    }));
  } catch (err) {
    delete state.applications[member.id]; // nicht angekommen: erneut bewerben erlauben
    save();
    throw err;
  }
  return null;
}
