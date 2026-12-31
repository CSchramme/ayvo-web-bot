// /setup: baut den Server nach config.js auf. Mehrfach ausführbar, bestehende Elemente werden aktualisiert.
import { readdirSync } from 'node:fs';
import {
  ChannelType, OverwriteType, GuildDefaultMessageNotifications as Notify, GuildExplicitContentFilter as Filter,
  GuildFeature, GuildVerificationLevel as Verify,
} from 'discord.js';
import { CATEGORIES, MANAGER_ID, OWNER_ID, REMOVED_CHANNELS, ROLES } from './config.js';
import { refreshSuggestions } from './suggestions.js';
import { lawPanels, publicLawPanels } from './teamgesetz.js';
import { antragPanel } from './antraege.js';
import { devPanel } from './devdateien.js';
import { askPanel, dutiesPanel, faqPanel, honeypotPanel, linksPanel, rolesPanel, rulesPanel, supportPanel, teamInfoPanel, teamLinksPanel, welcomePanel } from './content.js';
import { ensureAutoMod } from './automod.js';
import { receptionPanel, syncOffices } from './office.js';
import { checkAi } from './triage.js';
import { betaPanel } from './beta.js';
import { asset, ours, save, state, upsert } from './ui.js';

const REASON = 'Ayvo Server-Setup';
const kind = (t) => (t === ChannelType.GuildAnnouncement ? ChannelType.GuildText : t);

/** Löscht alle Kanäle und Kategorien außer `keep`. Gibt zurück, was Discord nicht löschen ließ. */
async function purge(guild, keep = new Set()) {
  await guild.channels.fetch();
  const failed = [];
  for (const c of [...guild.channels.cache.values()]) {
    if (keep.has(c.id) || c.isThread()) continue;
    await c.delete(REASON).catch(() => failed.push(`#${c.name}`)); // z.B. Pflichtkanäle eines Community-Servers
  }
  return failed;
}

/** Alte Rolle in eine andere überführen: erst bekommen alle die neue, dann wird die alte gelöscht. Klappt das bei jemandem nicht, bleibt die alte stehen. */
export async function mergeRole(guild, from, to, notes) {
  const id = state.roles[from];
  if (!id) return;
  const old = guild.roles.cache.get(id);
  if (old) {
    const all = await guild.members.fetch().catch(() => null); // ohne vollständige Liste wüsste der Bot nicht, wer die Rolle hat
    if (!all) return void notes.push(`Rolle „${old.name}“ noch nicht zusammengelegt: Mitgliederliste nicht lesbar. Bitte /server update später erneut ausführen.`);
    const missed = [];
    for (const m of all.values()) {
      if (!m.roles.cache.has(id) || m.roles.cache.has(state.roles[to])) continue;
      await m.roles.add(state.roles[to], REASON).catch(() => missed.push(m.displayName));
    }
    const gone = !missed.length && await old.delete(REASON).then(() => true, () => false);
    if (!gone) return void notes.push(`Rolle „${old.name}“ noch nicht gelöscht${missed.length ? `, neue Rolle fehlt bei: ${missed.join(', ')}` : ''}. Bot-Rolle nach oben ziehen und /server update erneut ausführen.`);
  }
  delete state.roles[from];
  save();
}

/** Rollen in die Reihenfolge aus config.js bringen. Getauscht wird nur auf Plätzen, die unsere Rollen schon haben: Fremde Rollen (Büros, andere Bots, Booster)
 *  behalten ihren Platz, und nichts landet auf oder über der Bot-Rolle. Mit frischen Daten von Discord, nicht aus dem Zwischenspeicher. */
export async function ordneRollen(guild) {
  const alle = [...(await guild.roles.fetch()).values()], ich = await guild.members.fetchMe({ force: true }), oben = ich.roles.highest;
  const hoeher = (a, b) => b.position - a.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1); // gleicher Platz: die ältere Rolle steht höher, wie bei Discord
  const unter = alle.filter((r) => r.id !== guild.id && r.id !== oben.id && hoeher(oben, r) < 0).sort(hoeher), da = new Map(unter.map((r) => [r.id, r]));
  const soll = [...new Set(ROLES.map((r) => state.roles[r.key]))].filter((id) => da.has(id)), unsere = new Set(soll);
  let n = 0;
  const plan = unter.map((r) => (unsere.has(r.id) ? da.get(soll[n++]) : r)).map((role, i) => ({ role, position: Math.max(1, oben.position - 1 - i) }));
  const neu = plan.filter((x) => x.role.position !== x.position);
  if (plan.some((x, i) => x.role.id !== unter[i].id) && neu.length) await guild.roles.setPositions(neu);
  return { bot: oben.name, drueber: ROLES.filter((r) => state.roles[r.key] && !da.has(state.roles[r.key])).map((r) => r.name) };
}

export async function runSetup(guild, { wipe = false } = {}) {
  const notes = [];
  if (process.env.PUBLIC_URL_ERROR) notes.push(`PUBLIC_URL „${process.env.PUBLIC_URL_ERROR}“ ist keine gültige Adresse, darum fehlen die Website-Buttons. In .env z.B. PUBLIC_URL=https://team.ayvo-home.eu eintragen und den Bot neu starten.`);
  const ai = await checkAi(); // fragt Ayvo AI einmal kurz, damit Schlüssel- oder Verbindungsprobleme hier auffallen
  if (ai) notes.push(ai);
  const step = (s) => console.log(`[setup] ${s}`);

  // 0. Optional: kompletter Reset. Kanäle, Rollen und Emojis löschen.
  // Kanäle, die Discord jetzt noch nicht löschen lässt, entfernt Schritt 4b.
  if (wipe) {
    step('Kanäle, Rollen und Emojis löschen');
    for (const k of ['channels', 'messages', 'tickets', 'voiceRooms', 'roles', 'emojis']) state[k] = {};
    save();
    await purge(guild);
    await guild.roles.fetch();
    const stuck = [];
    for (const r of [...guild.roles.cache.values()]) {
      if (r.id === guild.id || r.managed) continue; // @everyone, Bot- und Booster-Rollen verwaltet Discord
      if (!r.editable) { stuck.push(r.name); continue; } // steht über der Bot-Rolle
      await r.delete(REASON).catch(() => stuck.push(r.name));
    }
    if (stuck.length) notes.push(`Rollen nicht gelöscht (stehen über der Bot-Rolle): ${stuck.join(', ')}`);
    // Eigene ayvo-Emojis bleiben: Neu hochladen ergäbe dieselben Bilder, und Discord sperrt Emoji-Uploads schnell.
    for (const e of (await guild.emojis.fetch()).values()) {
      if (ours(e.name)) continue;
      await e.delete(REASON).catch(console.error);
      guild.emojis.cache.delete(e.id); // ohne Emoji-Intent bekommt der Cache das Löschen nicht mit
    }
  }

  // 1. Emojis hochladen (fehlende ergänzen)
  step('Emojis');
  const existing = await guild.emojis.fetch(); // frisch von Discord, nicht aus dem Cache
  for (const file of readdirSync(asset('emojis'))) {
    const name = file.replace(/\.png$/, '');
    try {
      const e = existing.find((x) => x.name === name)
        ?? (await guild.emojis.create({ attachment: asset(`emojis/${file}`), name, reason: REASON }));
      state.emojis[name] = e.id;
    } catch (err) {
      if (err.name?.startsWith('RateLimitError')) { // Name lautet RateLimitError[route]
        notes.push(`Discord lässt gerade keine Emoji-Uploads zu (Sperre für ${Math.ceil(Math.max(err.retryAfter, err.sublimitTimeout ?? 0) / 60_000)} min). Fehlende Emojis: /setup danach erneut ausführen.`);
        break;
      }
      notes.push(`Emoji ${name} fehlt: ${err.message}`);
    }
  }
  save();

  // 2. Rollen anlegen/aktualisieren und in Reihenfolge bringen
  step('Rollen');
  await guild.roles.fetch();
  // Verlaufsfarben und Rollen-Icons gibt es nur auf Servern, die Discord dafür freigeschaltet hat (Boosts).
  const gradients = guild.features.includes(GuildFeature.EnhancedRoleColors);
  const icons = guild.features.includes(GuildFeature.RoleIcons);
  // Administrator reicht nicht: Discord lässt Bots nur Rollen unterhalb ihrer eigenen höchsten Rolle bearbeiten.
  const me = (guild.members.me ?? await guild.members.fetchMe()).roles.highest;
  const blocked = [];
  for (const r of ROLES) {
    const existing = guild.roles.cache.get(state.roles[r.key] ?? r.id) ?? guild.roles.cache.find((x) => x.name === r.name && !x.managed);
    if (existing && !existing.editable) { // steht über (oder auf) der Bot-Rolle: unverändert lassen statt abzubrechen
      blocked.push(existing.name);
      state.roles[r.key] = existing.id;
      continue;
    }
    const colors = { primaryColor: r.color, ...(gradients ? { secondaryColor: r.color2 ?? null } : {}) };
    const icon = icons && r.icon && !existing?.icon ? { icon: asset(`emojis/${r.icon === 'ayvo' ? 'ayvo' : `ayvo_${r.icon}`}.png`) } : {};
    const data = { name: r.name, colors, hoist: !!r.hoist, permissions: r.perms, mentionable: false, ...icon, reason: REASON };
    const role = existing ? await existing.edit(data) : await guild.roles.create(data);
    state.roles[r.key] = role.id;
  }
  save();
  if (!gradients || !icons) notes.push('Rollen sind einfarbig und ohne Icon: Verlaufsfarben und Rollen-Icons schaltet Discord erst mit Server-Boosts frei. Danach /server update ausführen.');
  await guild.roles.everyone.setPermissions([], REASON); // Nicht freigeschaltete sehen nur, was Kanäle explizit erlauben
  if (blocked.length) {
    notes.push(`Die Bot-Rolle „${me.name}“ steht nicht ganz oben: ${blocked.map((n) => `„${n}“`).join(', ')} liegt darüber und wurde nicht angepasst. ` +
      `Ziehe „${me.name}“ in Servereinstellungen > Rollen ganz nach oben und führe /server update erneut aus.`);
  }
  const reihe = await ordneRollen(guild).catch((err) => ({ err }));
  if (reihe.err) notes.push(`Discord hat das Sortieren der Rollen abgelehnt (${reihe.err.message}, Code ${reihe.err.code ?? 'keiner'}). Alles andere ist eingerichtet.`);
  const owner = await guild.members.fetch(OWNER_ID).catch(() => null);
  if (owner) await owner.roles.add([state.roles.founder, state.roles.member], REASON).catch((e) => notes.push(`Founder-Rollen nicht vergeben: ${e.message}`));
  else notes.push(`Der Founder (${OWNER_ID}) ist noch nicht auf dem Server. /setup erneut ausführen, sobald er beigetreten ist.`);
  const manager = await guild.members.fetch(MANAGER_ID).catch(() => null);
  if (manager) {
    await manager.roles.add([state.roles.manager, state.roles.coFounder, state.roles.botWeb, state.roles.modLead, state.roles.member].filter(Boolean), REASON).catch((e) => notes.push(`Manager-Rollen nicht vergeben: ${e.message}`));
    if (MANAGER_ID !== OWNER_ID) await manager.roles.remove(state.roles.founder, REASON).catch(() => {}); // Founder-Rolle nur für den Founder
  }

  await mergeRole(guild, 'veltron', 'partner', notes); // frühere Veltron-Rolle gehört jetzt zu Partner

  // 3. Kategorien und Kanäle mit Rechten
  step('Kanäle');
  await guild.channels.fetch();
  const overwrites = (...sets) => {
    const m = {};
    // Spätere Sets (Kanal) überschreiben frühere (Kategorie): ein Recht steht nie gleichzeitig in allow und deny.
    for (const s of sets) for (const [k, v] of Object.entries(s ?? {})) {
      const allow = v.allow ?? [];
      const deny = v.deny ?? [];
      m[k] = {
        allow: [...(m[k]?.allow ?? []).filter((p) => !deny.includes(p)), ...allow],
        deny: [...(m[k]?.deny ?? []).filter((p) => !allow.includes(p)), ...deny],
      };
    }
    // Schlüssel sind Rollen aus config.js, oder Discord-IDs einzelner Personen (z.B. APPLY_VIEWERS)
    return Object.entries(m).filter(([k]) => !/^[0-9]{17,20}$/.test(k) || guild.members.cache.has(k)) // Personen nur, wenn sie auf dem Server sind
      .map(([k, v]) => (/^\d{17,20}$/.test(k) ? { id: k, type: OverwriteType.Member, ...v }
      : { id: k === 'everyone' ? guild.id : state.roles[k], ...v }));
  };
  const ensure = async (key, data) => {
    const found = guild.channels.cache.get(state.channels[key])
      ?? guild.channels.cache.find((c) => c.name === data.name && kind(c.type) === data.type);
    const { type, ...edit } = data;
    const channel = found ? await found.edit(edit) : await guild.channels.create(data);
    state.channels[key] = channel.id;
    return channel;
  };

  await guild.members.fetch().catch(() => {}); // für Kanalrechte einzelner Personen (APPLY_VIEWERS)
  const categories = [];
  for (const cat of CATEGORIES) {
    const parent = await ensure(cat.key, { name: cat.name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites(cat.perms), reason: REASON });
    categories.push(parent);
    for (const c of cat.channels) {
      await ensure(c.key, {
        name: c.emoji ? `${c.emoji}│${c.name}` : c.name,
        type: c.voice ? ChannelType.GuildVoice : c.stage ? ChannelType.GuildStageVoice : ChannelType.GuildText,
        parent: parent.id,
        ...(c.topic ? { topic: c.topic } : {}),
        permissionOverwrites: overwrites(cat.perms, c.perms),
        reason: REASON,
      }).catch((err) => { // Bühne geht erst mit Community, die Schritt 4 einschaltet
        if (!c.stage) throw err;
        notes.push(`${c.name} nicht angelegt (${err.message}). Führe /server update noch einmal aus, sobald Community an ist.`);
      });
    }
  }
  // Aus config.js entfernte Kanäle löschen (nur die, die der Bot selbst angelegt hat)
  for (const key of REMOVED_CHANNELS) {
    const old = guild.channels.cache.get(state.channels[key]);
    if (old) await old.delete(REASON).catch((err) => notes.push(`#${old.name} nicht gelöscht (${err.message}). Bitte von Hand entfernen.`));
    delete state.channels[key];
  }
  save();
  // Kategorien und die Kanäle darin in die Reihenfolge aus config.js bringen (auch bestehende nach /server update)
  await guild.channels.setPositions([
    ...categories.map((channel, position) => ({ channel, position })),
    ...CATEGORIES.flatMap((cat) => cat.channels.map((c, position) => ({ channel: state.channels[c.key], position }))).filter((x) => x.channel),
  ]);
  const get = (k) => guild.channels.cache.get(state.channels[k]);

  step('AutoMod');
  await ensureAutoMod(guild, notes);

  // 4. Server-Einstellungen und Community (für Ankündigungskanäle)
  step('Server-Einstellungen');
  await guild.edit({
    verificationLevel: Verify.Medium,
    explicitContentFilter: Filter.AllMembers,
    defaultMessageNotifications: Notify.OnlyMentions,
    systemChannel: get('welcome'),
    preferredLocale: 'de',
    afkChannel: get('afk'),
    afkTimeout: 900,
    ...(guild.icon ? {} : { icon: asset('avatar.png') }),
    reason: REASON,
  });
  try {
    await guild.edit({
      features: [...new Set([...guild.features, GuildFeature.Community])],
      rulesChannel: get('rules'),
      publicUpdatesChannel: get('updates'),
      safetyAlertsChannel: get('updates'),
      reason: REASON,
    });
    for (const c of CATEGORIES.flatMap((x) => x.channels).filter((x) => x.announcement)) {
      const channel = get(c.key);
      if (channel.type === ChannelType.GuildText) await channel.setType(ChannelType.GuildAnnouncement, REASON);
    }
  } catch (err) {
    notes.push(`Community/Ankündigungskanäle nicht aktiviert (${err.message}). #ankündigungen und #updates bleiben normale Textkanäle.`);
  }

  // 4b. Nach dem Umstellen der Community-Pflichtkanäle: alte Reste entfernen
  if (wipe) {
    const left = await purge(guild, new Set(Object.values(state.channels)));
    if (left.length) notes.push(`Nicht löschbar: ${left.join(', ')}. Bitte manuell entfernen.`);
  }

  // 5. Panels posten bzw. aktualisieren
  step('Panels');
  await upsert(get('welcome'), 'welcome', welcomePanel());
  await upsert(get('rules'), 'rules', rulesPanel());
  await upsert(get('links'), 'links', linksPanel());
  await upsert(get('faq'), 'faq', faqPanel());
  await upsert(get('honeypot'), 'honeypot', honeypotPanel());
  await upsert(get('roles'), 'roles', rolesPanel());
  await upsert(get('support'), 'support', supportPanel());
  await upsert(get('betaApply'), 'betaApply', betaPanel());
  // Vorschlagskarten auf den aktuellen Aufbau bringen (Status-Knopf), liegengebliebene Vorschläge zu Karten machen
  const ideas = await refreshSuggestions(guild).catch((e) => { notes.push(`Vorschläge nicht aktualisiert: ${e.message}`); return null; });
  if (ideas?.failed) notes.push(`${ideas.failed} Vorschläge ließen sich nicht aktualisieren (Details im Log).`);
  await guild.members.fetch().catch(() => {}); // für Rezeption und Zuständigkeiten (braucht den Server Members Intent)
  await syncOffices(guild).catch((e) => notes.push(`Büros nicht vollständig angelegt: ${e.message}`));
  await upsert(get('reception'), 'reception', receptionPanel(guild));
  // Team-Infos stehen jetzt in #team-info (früher oben in #team-news): alte Karte dort entfernen
  if (state.messages.teamNews) {
    await get('teamNews')?.messages.delete(state.messages.teamNews).catch(() => {});
    delete state.messages.teamNews;
  }
  // Zuständigkeiten stehen jetzt in #team-liste (früher oben in #team-info): alte Nachricht dort entfernen
  if (state.messages.duties) {
    await get('teamInfo')?.messages.delete(state.messages.duties).catch(() => {});
    delete state.messages.duties;
  }
  await upsert(get('teamList'), 'teamList', dutiesPanel(guild));
  await upsert(get('teamList'), 'askList', askPanel(guild));
  await upsert(get('teamInfo'), 'teamInfo', teamInfoPanel());
  for (const [key, law] of [['law', publicLawPanels()], ['teamLaw', lawPanels()]]) { // zwei Gesetzbücher: für alle und fürs Team
    for (const [n, panel] of law.entries()) await upsert(get(key), `${key}${n}`, panel);
    for (let n = law.length; state.messages[`${key}${n}`]; n++) { // Gesetzbuch ist kürzer geworden: übrige Seiten entfernen
      await get(key).messages.delete(state.messages[`${key}${n}`]).catch(() => {});
      delete state.messages[`${key}${n}`];
    }
  }
  await upsert(get('teamRequests'), 'teamRequests', antragPanel());
  await get('teamRequests').messages.pin(state.messages.teamRequests).catch(() => {}); // neue Anträge schieben die Karte nach oben
  await upsert(get('devFiles'), 'devPanel', devPanel());
  await get('devFiles').messages.pin(state.messages.devPanel).catch(() => {});
  const links = teamLinksPanel();
  if (links) {
    await upsert(get('teamInfo'), 'teamLinks', links); // ganz unten in #team-info
    if (get('teamDocs')) await upsert(get('teamDocs'), 'teamDocs', teamLinksPanel());
  }
  save();

  // 6. Bot-Profil (Avatar/Banner nur, wenn noch keins gesetzt ist: Discord limitiert Profiländerungen stark)
  step('Bot-Profil');
  try {
    const me = await guild.client.user.fetch();
    const edit = { ...(me.avatar ? {} : { avatar: asset('avatar.png') }), ...(me.banner ? {} : { banner: asset('banner.png') }) };
    if (Object.keys(edit).length) await guild.client.user.edit(edit);
  } catch (err) {
    notes.push(`Bot-Profil nicht geändert (${err.message}). Avatar/Banner kannst du im Developer Portal hochladen.`);
  }

  step('fertig');
  for (const n of notes) console.warn(`[setup] Hinweis: ${n}`); // auch ins Protokoll, die Antwort auf Discord sieht nur, wer den Befehl ausführt
  return notes;
}
