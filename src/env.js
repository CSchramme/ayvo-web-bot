// Muss als erstes importiert werden: andere Module lesen process.env schon beim Laden.
try { process.loadEnvFile(); } catch { /* keine .env: Variablen kommen aus der Umgebung (z.B. Hosting-Panel) */ }

// Website-Adressen tolerant lesen: Anführungszeichen, Leerzeichen, fehlendes https://, Pfad am Ende, mehrere Adressen mit Komma.
// Discord lehnt Buttons mit kaputter Adresse ab, und dann bricht /server update ab.
export const parseUrls = (v) => String(v ?? '').split(/[,\s]+/).map((u) => u.replace(/^["']+|["']+$/g, '')).filter(Boolean).map((u) => {
  u = u.replace(/^(https?):?\/*/i, '$1://'); // auch "https//..." oder "https:/..."
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    // Nur echte Adressen: Domain mit Punkt, IP oder localhost
    return /\.|^localhost$|^\[/.test(url.hostname) ? url.origin : null;
  } catch { return null; }
});

const raw = process.env.PUBLIC_URL;
const [main, ...more] = parseUrls(raw);
if (raw?.trim() && !main) {
  process.env.PUBLIC_URL_ERROR = raw.trim(); // setup.js meldet das bei /server update
  console.warn(`PUBLIC_URL "${raw.trim()}" ist keine gültige Adresse, z.B. https://team.ayvo-home.eu. Website-Buttons bleiben weg.`);
}
if (main) process.env.PUBLIC_URL = main;
else delete process.env.PUBLIC_URL;
// Weitere Adressen der Website (je mit eigenem Login). Ohne WEB_URLS: beide Ayvo-Adressen.
process.env.WEB_URLS = [...more, ...parseUrls(process.env.WEB_URLS ?? 'https://team.ayvo-home.eu,https://ayvoteam.spawnport.eu')]
  .filter(Boolean).join(',');
