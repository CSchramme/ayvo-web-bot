// Der Standalone-Build enthält statische Dateien nicht von selbst.
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './lib.mjs';

const out = join(root, '.next/standalone');
cpSync(join(root, '.next/static'), join(out, '.next/static'), { recursive: true });
if (existsSync(join(root, 'public'))) cpSync(join(root, 'public'), join(out, 'public'), { recursive: true });
// Next kopiert .env mit hinein. Geheimnisse gehören nicht in das Ergebnis, start.mjs liest sie zur Laufzeit.
for (const f of readdirSync(out).filter((x) => x.startsWith('.env'))) rmSync(join(out, f));
