// Muss als erstes importiert werden: andere Module lesen process.env schon beim Laden.
try { process.loadEnvFile(); } catch { /* keine .env: Variablen kommen aus der Umgebung (z.B. Hosting-Panel) */ }
