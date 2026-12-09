// Testphase: Wer Dev oder Support Trainee wird, hat TRIAL_DAYS Tage. Danach meldet der Bot in #leitung,
// damit Discord Manager und die zuständige Leitung entscheiden (übernehmen, verlängern oder beenden).
import { TRIAL_DAYS, TRIALS } from './config.js';
import { card, em, save, state } from './ui.js';

state.trainees ??= {}; // `${userId}:${roleKey}` -> { since, told }

/** Merkt sich, seit wann jemand Trainee ist (aufgerufen bei jedem Rollen-Abgleich). */
export function noteTrainee(member) {
  let changed = false;
  for (const key of Object.keys(TRIALS)) {
    const id = `${member.id}:${key}`;
    const has = member.roles.cache.has(state.roles[key]);
    if (has && !state.trainees[id]) { state.trainees[id] = { since: Date.now() }; changed = true; }
    if (!has && state.trainees[id]) { delete state.trainees[id]; changed = true; }
  }
  if (changed) save();
}

/** Testphase vorbei: einmal in #leitung melden. */
export async function checkTrainees(guild) {
  const channel = guild.channels.cache.get(state.channels.leadChat);
  if (!channel) return;
  for (const [id, t] of Object.entries(state.trainees)) {
    if (t.told || Date.now() - t.since < TRIAL_DAYS * 86_400_000) continue;
    const [userId, key] = id.split(':');
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) { delete state.trainees[id]; save(); continue; } // nicht mehr auf dem Server
    const [full, lead] = TRIALS[key];
    const name = (k) => guild.roles.cache.get(state.roles[k])?.name ?? k;
    const pings = [state.roles.manager, state.roles[lead]].filter(Boolean);
    await channel.send(card({
      sections: [`### ${em('community')} Testphase vorbei: ${member.displayName}\n` +
        `<@${userId}> ist seit <t:${Math.floor(t.since / 1000)}:D> ${name(key)}, also seit ${TRIAL_DAYS} Tagen.\n` +
        `Bitte entscheiden: mit \`/teamupdate\` zum ${name(full)} machen, die Testphase verlängern oder beenden.\n` +
        pings.map((r) => `<@&${r}>`).join(' ')],
      mentions: { roles: pings },
    }));
    t.told = Date.now();
    save();
  }
}
