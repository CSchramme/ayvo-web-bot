// Farben eines Projekts für die Bezahlseite: streng als Hex prüfen, dann auf Lesbarkeit bringen.
type Rgb = [number, number, number];
const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const mix = (a: string, b: string, t: number) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t) as Rgb);

/** Farbe so weit Richtung Weiß oder Schwarz schieben, bis sie sich mit `min`:1 vom Untergrund abhebt */
function lift(color: string, ground: string, min: number): string {
  const target = lum(ground) < 0.4 ? '#ffffff' : '#0d0e12';
  // Weiß, Grau und Schwarz ergäben beim Mischen nur ein Grau, das gesperrt aussieht: gleich die volle Gegenfarbe.
  const c = rgb(color);
  if (Math.max(...c) - Math.min(...c) < 24 && contrast(color, ground) < min) return target;
  let out = color;
  for (let t = 0; t <= 1 && contrast(out, ground) < min; t += 0.08) out = mix(color, target, t);
  return contrast(out, ground) < min ? target : out;
}
const inkOn = (color: string) => (contrast(color, '#0d0e12') >= contrast(color, '#ffffff') ? '#0d0e12' : '#ffffff');

export function brand(primary: string, accent: string, light: boolean) {
  const ground = light ? '#ffffff' : '#17181d';
  const main = lift(isHex(primary) ? primary : light ? '#0d0e12' : '#ffffff', ground, 3);
  const mark = lift(isHex(accent) ? accent : '#5dd68a', ground, 3);
  return { main, onMain: inkOn(main), mark, onMark: inkOn(mark) };
}
