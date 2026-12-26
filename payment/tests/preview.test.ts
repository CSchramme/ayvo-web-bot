import { describe, expect, it } from 'vitest';
import { checkoutPreview } from '@/lib/preview';

const s = { status: 'CREATED', environment: 'LIVE', description: 'Ayvo Display', amountMinor: 24900, currency: 'EUR', expiresAt: null, project: { name: 'Ayvo Shop', description: '', logoUrl: null, primaryColor: '#000000', accentColor: '#000000', supportEmail: 'hilfe@example.com', websiteUrl: null } } as const;
describe('Vorschau des Bezahllinks', () => {
  it('nennt Gegenstand, Preis und Verkäufer', () => {
    expect(checkoutPreview(s)).toEqual({ siteName: 'Ayvo Payment', title: 'Ayvo Display: 249,00\u00a0€', description: 'Verkauft von Ayvo Shop. Jetzt sicher bezahlen.', image: '/mark.png' });
  });
  it('sagt, wenn schon bezahlt ist oder nichts abgebucht wird', () => {
    expect(checkoutPreview({ ...s, status: 'PAID' }).description).toContain('Schon bezahlt.');
    expect(checkoutPreview({ ...s, environment: 'DEMO' }).description).toMatch(/^Demo, es wird nichts abgebucht/);
  });
  it('kürzt lange Namen und nimmt nur Bilder, die Discord zeigen kann', () => {
    expect(checkoutPreview({ ...s, description: 'x'.repeat(300) }).title.length).toBeLessThan(140);
    const logo = (logoUrl: string) => checkoutPreview({ ...s, project: { ...s.project, logoUrl } }).image;
    expect([logo('https://x.de/a.png'), logo('https://x.de/a.svg'), logo('http://x.de/a.png'), logo('javascript:1')]).toEqual(['https://x.de/a.png', '/mark.png', '/mark.png', '/mark.png']);
  });
});
