const LABEL: Record<string, string> = {
  'setup.completed': 'Ayvo Payment eingerichtet', 'login.ok': 'Angemeldet', 'login.failed': 'Anmeldung fehlgeschlagen', 'login.locked': 'Anmeldung gesperrt',
  'password.changed': 'Passwort geändert', 'password.reset': 'Passwort zurückgesetzt', 'password.reset_requested': 'Neues Passwort angefordert', 'totp.enabled': 'Zwei-Faktor-Anmeldung eingeschaltet', 'totp.disabled': 'Zwei-Faktor-Anmeldung ausgeschaltet',
  'user.created': 'Person angelegt', 'user.updated': 'Person geändert', 'user.removed': 'Person entfernt',
  'payment.created': 'Zahlung angelegt', 'payment.canceled': 'Zahlung abgebrochen', 'payments.exported': 'Zahlungen als CSV geladen', 'refund.created': 'Geld erstattet',
  'customer.created': 'Kunde angelegt', 'customer.updated': 'Kunde geändert', 'customer.erased': 'Personendaten gelöscht',
  'subscription.created': 'Abo angelegt', 'subscription.canceled': 'Abo gekündigt', 'subscription.simulated': 'Abbuchung simuliert',
  'product.created': 'Produkt angelegt', 'product.updated': 'Produkt geändert', 'product.removed': 'Produkt gelöscht', 'project.created': 'Projekt angelegt', 'project.updated': 'Projekt geändert', 'project.removed': 'Projekt gelöscht',
  'apikey.created': 'API-Schlüssel angelegt', 'apikey.rotated': 'API-Schlüssel erneuert', 'apikey.enabled': 'API-Schlüssel freigegeben', 'apikey.disabled': 'API-Schlüssel gesperrt', 'apikey.removed': 'API-Schlüssel gelöscht',
  'webhook.created': 'Webhook angelegt', 'webhook.updated': 'Webhook geändert', 'webhook.removed': 'Webhook gelöscht', 'webhook.retried': 'Zustellung wiederholt', 'webhook.secret_rotated': 'Signaturgeheimnis erneuert',
  'provider.key_saved': 'Mollie-Schlüssel gespeichert', 'provider.key_removed': 'Mollie-Schlüssel entfernt', 'provider.checked': 'Verbindung zu Mollie geprüft', 'provider.mode': 'Modus gewechselt', 'provider.live_approved': 'Echte Zahlungen freigegeben', 'provider.live_denied': 'Live-Freigabe abgelehnt',
  'demo.seeded': 'Beispieldaten geladen', 'demo.reset': 'Demo zurückgesetzt',
};
export const auditLabel = (action: string) => LABEL[action] ?? action;
/** Details kurz als Text. Beträge liegen in Cent vor, Listen werden aufgezählt. */
export function auditDetails(details: unknown): string {
  if (!details || typeof details !== 'object') return typeof details === 'string' ? details : '';
  const d = details as Record<string, unknown>;
  const parts: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (k === 'waehrung' || v === null || v === undefined) continue;
    if (k === 'betrag' && typeof v === 'number') parts.push(`${(v / 100).toFixed(2).replace('.', ',')} ${typeof d.waehrung === 'string' ? d.waehrung : ''}`.trim());
    else if (Array.isArray(v)) { if (v.length) parts.push(`${k}: ${v.map(String).join(', ')}`); } else if (typeof v === 'boolean') parts.push(`${k}: ${v ? 'ja' : 'nein'}`);
    else if (typeof v === 'string' || typeof v === 'number') parts.push(k === 'name' || k === 'environment' ? String(v) : `${k}: ${v}`);
  }
  return parts.slice(0, 4).join(', ');
}
