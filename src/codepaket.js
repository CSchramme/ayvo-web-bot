// Ayvo Code zum Installieren: packt den Ordner ayvo-code/ beim ersten Abruf zu einem npm-Paket (.tgz).
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const DIR = new URL('../ayvo-code/', import.meta.url);
/** Ein Eintrag im tar-Format (ustar). */
export function tarDatei(name, data, mode = 0o644) {
  const h = Buffer.alloc(512), okt = (n, len) => `${n.toString(8).padStart(len - 1, '0')}\0`;
  h.write(name, 0, 100); h.write(okt(mode, 8), 100); h.write(okt(0, 8), 108); h.write(okt(0, 8), 116); h.write(okt(data.length, 12), 124); h.write(okt(499_162_500, 12), 136); // feste Zeit wie bei npm
  h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263);
  h.write(`${h.reduce((s, b) => s + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
  return Buffer.concat([h, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}
let fertig;
export const codePaket = () => (fertig ??= (async () => {
  const teile = [];
  for (const f of (await readdir(DIR)).filter((x) => /^(package\.json|README\.md|[\w-]+\.mjs)$/.test(x)).sort()) {
    teile.push(tarDatei(`package/${f}`, Buffer.from((await readFile(new URL(f, DIR), 'utf8')).replaceAll('\r\n', '\n')), f === 'ayvo-code.mjs' ? 0o755 : 0o644)); // CRLF in der ersten Zeile liefe unter Linux nicht
  }
  return gzipSync(Buffer.concat([...teile, Buffer.alloc(1024)]));
})().catch((e) => { fertig = undefined; throw e; }));
