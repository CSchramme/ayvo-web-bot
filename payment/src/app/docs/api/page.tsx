import { Code } from '@/components/code';
import { Pill } from '@/components/ui';
import { apiBase } from '@/lib/base';

export const metadata = { title: 'Referenz' };
type Field = [name: string, type: string, text: string, must?: boolean];
type Endpoint = { method: 'GET' | 'POST'; path: string; scope: string; title: string; text: string; body?: Field[]; query?: Field[]; request?: string; response: string };
const PAGING: Field[] = [['page', 'Zahl', 'Seite, ab 1'], ['pageSize', 'Zahl', 'Einträge je Seite, 1 bis 100, sonst 25'], ['from, to', 'Datum', 'Angelegt ab oder bis, zum Beispiel 2026-12-01']];
const PAYMENT = `{
  "success": true,
  "paymentId": "ayvo_demo_…",
  "environment": "demo",
  "livemode": false,
  "projectId": "online-shop",
  "orderId": "ORDER-1001",
  "status": "paid",
  "amount": { "currency": "EUR", "value": "4.99" },
  "amountRefunded": { "currency": "EUR", "value": "0.00" },
  "description": "Premium-Mitgliedschaft",
  "method": "creditcard",
  "customerId": "ayvo_demo_cus_…",
  "productId": null,
  "subscriptionId": null,
  "failureReason": null,
  "metadata": null,
  "returnUrl": "https://example.com/danke",
  "checkoutUrl": null,
  "createdAt": "2026-12-24T17:03:11.000Z",
  "paidAt": "2026-12-24T17:04:52.000Z",
  "expiresAt": "2026-12-25T17:03:11.000Z"
}`;
const LIST = (item: string) => `{
  "success": true,
  "environment": "demo",
  "data": [${item}],
  "pagination": { "page": 1, "pageSize": 25, "total": 1, "totalPages": 1 }
}`;
const CUSTOMER = `{
  "success": true,
  "customerId": "ayvo_demo_cus_…",
  "environment": "demo",
  "livemode": false,
  "projectId": "online-shop",
  "email": "kunde@example.com",
  "name": "Mara Beispiel",
  "phone": null,
  "company": null,
  "metadata": null,
  "createdAt": "2026-12-24T17:03:11.000Z"
}`;
const SUB = (extra = '') => `{
  "success": true,
  "subscriptionId": "ayvo_demo_sub_…",
  "environment": "demo",
  "livemode": false,
  "projectId": "online-shop",
  "customerId": "ayvo_demo_cus_…",
  "productId": null,
  "status": "${extra ? 'pending' : 'active'}",
  "amount": { "currency": "EUR", "value": "4.99" },
  "interval": "1 month",
  "description": "Premium-Mitgliedschaft",
  "nextPaymentAt": ${extra ? 'null' : '"2027-01-24T17:04:52.000Z"'},
  "createdAt": "2026-12-24T17:03:11.000Z",
  "canceledAt": null${extra}
}`;
const PROJECT = `{
  "success": true,
  "projectId": "online-shop",
  "id": "…",
  "name": "Online-Shop",
  "description": "",
  "websiteUrl": "https://example.com",
  "active": true,
  "createdAt": "2026-12-01T09:00:00.000Z"
}`;
const GROUPS: { id: string; title: string; text: string; list: Endpoint[] }[] = [
  { id: 'zahlungen', title: 'Zahlungen', text: 'Eine Zahlung ist pending, bis sie paid, failed, canceled oder expired wird. Nach Erstattungen heißt sie partially_refunded oder refunded.', list: [
    { method: 'POST', path: '/payments', scope: 'payments:write', title: 'Zahlung anlegen', text: 'Gib entweder amount oder productId an. Bei einem Produkt gilt immer der Preis, der im Dashboard steht.', body: [
      ['amount', 'Objekt', 'currency (EUR) und value ("4.99")'], ['productId', 'Text', 'Produkt statt freiem Betrag'], ['projectId', 'Text', 'Kennung deines Projekts, wird gegen den Schlüssel geprüft'], ['orderId', 'Text', 'Deine Bestellnummer, höchstens 100 Zeichen'], ['description', 'Text', 'Steht auf der Bezahlseite, höchstens 255 Zeichen'], ['customer', 'Objekt', 'email und wahlweise name. Der Kunde wird angelegt oder wiedererkannt'], ['customerId', 'Text', 'Bestehender Kunde statt customer'], ['returnUrl', 'Adresse', 'Ziel nach dem Bezahlen. Wir hängen paymentId an'], ['cancelUrl', 'Adresse', 'Ziel nach Abbruch oder Fehler'], ['metadata', 'Objekt', 'Bis zu 40 eigene Werte, kommen unverändert zurück']],
      request: `{
  "projectId": "online-shop",
  "orderId": "ORDER-1001",
  "amount": { "currency": "EUR", "value": "4.99" },
  "description": "Premium-Mitgliedschaft",
  "customer": { "email": "kunde@example.com" },
  "returnUrl": "https://example.com/danke"
}`, response: PAYMENT.replace('"status": "paid"', '"status": "pending"').replace('"method": "creditcard"', '"method": null').replace('"checkoutUrl": null', '"checkoutUrl": "https://…/checkout/…"').replace('"paidAt": "2026-12-24T17:04:52.000Z"', '"paidAt": null') },
    { method: 'GET', path: '/payments', scope: 'payments:read', title: 'Zahlungen auflisten', text: 'Neueste zuerst.', query: [['status', 'Text', 'pending, authorized, paid, failed, canceled, expired, partially_refunded, refunded. Mehrere mit Komma'], ['orderId', 'Text', 'Deine Bestellnummer'], ['customerId', 'Text', 'Nur dieser Kunde'], ['subscriptionId', 'Text', 'Nur dieses Abo'], ...PAGING], response: LIST('{ "paymentId": "ayvo_demo_…", "status": "paid" }') },
    { method: 'GET', path: '/payments/:id', scope: 'payments:read', title: 'Zahlung abfragen', text: 'Enthält zusätzlich refunds mit allen Erstattungen.', response: PAYMENT.replace(/\n}$/, ',\n  "refunds": []\n}') },
    { method: 'POST', path: '/payments/:id/cancel', scope: 'payments:write', title: 'Zahlung abbrechen', text: 'Geht nur, solange sie pending ist.', response: PAYMENT.replace('"status": "paid"', '"status": "canceled"').replace('"paidAt": "2026-12-24T17:04:52.000Z"', '"paidAt": null') },
    { method: 'POST', path: '/payments/:id/refund', scope: 'refunds:write', title: 'Geld erstatten', text: 'Ohne amount geht alles zurück, was noch nicht erstattet ist. Schick immer einen Idempotency-Key mit, damit eine Wiederholung nicht doppelt erstattet.', body: [['amount', 'Objekt', 'Teilbetrag in der Währung der Zahlung'], ['reason', 'Text', 'Grund für deine Unterlagen, höchstens 255 Zeichen']], request: `{
  "amount": { "currency": "EUR", "value": "2.00" },
  "reason": "Teil der Bestellung storniert"
}`, response: `{
  "success": true,
  "environment": "demo",
  "livemode": false,
  "refundId": "ayvo_demo_re_…",
  "paymentId": "ayvo_demo_…",
  "status": "succeeded",
  "amount": { "currency": "EUR", "value": "2.00" },
  "reason": "Teil der Bestellung storniert",
  "createdAt": "2026-12-24T18:00:00.000Z",
  "paymentStatus": "partially_refunded"
}` },
  ] },
  { id: 'kunden', title: 'Kunden', text: 'Kunden gehören zu einem Projekt und einer Umgebung. Die E-Mail ist darin eindeutig.', list: [
    { method: 'POST', path: '/customers', scope: 'customers:write', title: 'Kunde anlegen', text: 'Bei einer Zahlung mit customer.email passiert das von selbst.', body: [['email', 'Text', 'E-Mail-Adresse', true], ['name', 'Text', 'Höchstens 120 Zeichen'], ['phone', 'Text', 'Höchstens 40 Zeichen'], ['company', 'Text', 'Höchstens 120 Zeichen'], ['metadata', 'Objekt', 'Bis zu 40 eigene Werte']], request: `{ "email": "kunde@example.com", "name": "Mara Beispiel" }`, response: CUSTOMER },
    { method: 'GET', path: '/customers', scope: 'customers:read', title: 'Kunden auflisten', text: 'Neueste zuerst.', query: [['email', 'Text', 'Genau diese Adresse'], ...PAGING], response: LIST('{ "customerId": "ayvo_demo_cus_…", "email": "kunde@example.com" }') },
    { method: 'GET', path: '/customers/:id', scope: 'customers:read', title: 'Kunde abfragen', text: 'Gelöschte Kunden antworten mit 404.', response: CUSTOMER },
  ] },
  { id: 'abos', title: 'Abos', text: 'Die erste Zahlung bestätigt die Person auf der Bezahlseite. Danach wird im gewählten Abstand abgebucht, und jede Abbuchung ist eine eigene Zahlung mit subscriptionId.', list: [
    { method: 'POST', path: '/subscriptions', scope: 'subscriptions:write', title: 'Abo anlegen', text: 'Gib productId an oder amount zusammen mit interval. Leite die Person danach auf checkoutUrl weiter.', body: [['customerId', 'Text', 'Kunde, der zahlt', true], ['productId', 'Text', 'Wiederkehrendes Produkt'], ['amount', 'Objekt', 'Betrag je Abbuchung'], ['interval', 'Text', '1 month, 12 months, 14 days und ähnlich, höchstens ein Jahr'], ['description', 'Text', 'Höchstens 255 Zeichen'], ['returnUrl', 'Adresse', 'Ziel nach der ersten Zahlung']], request: `{
  "customerId": "ayvo_demo_cus_…",
  "amount": { "currency": "EUR", "value": "4.99" },
  "interval": "1 month",
  "description": "Premium-Mitgliedschaft"
}`, response: SUB(',\n  "checkoutUrl": "https://…/checkout/…"') },
    { method: 'GET', path: '/subscriptions', scope: 'subscriptions:read', title: 'Abos auflisten', text: 'Neueste zuerst.', query: [['status', 'Text', 'pending, active, past_due, canceled oder completed'], ['customerId', 'Text', 'Nur dieser Kunde'], ...PAGING], response: LIST('{ "subscriptionId": "ayvo_demo_sub_…", "status": "active" }') },
    { method: 'GET', path: '/subscriptions/:id', scope: 'subscriptions:read', title: 'Abo abfragen', text: 'past_due heißt: die letzte Abbuchung ist gescheitert.', response: SUB() },
    { method: 'POST', path: '/subscriptions/:id/cancel', scope: 'subscriptions:write', title: 'Abo kündigen', text: 'Wirkt sofort, es wird nichts mehr abgebucht.', response: SUB().replace('"active"', '"canceled"').replace(/"nextPaymentAt": "[^"]+"/, '"nextPaymentAt": null').replace('"canceledAt": null', '"canceledAt": "2026-12-28T08:00:00.000Z"') },
  ] },
  { id: 'projekte', title: 'Projekte', text: 'Ein Schlüssel sieht immer nur sein eigenes Projekt.', list: [
    { method: 'GET', path: '/projects', scope: 'projects:read', title: 'Projekte auflisten', text: 'Liefert genau das Projekt des Schlüssels.', response: LIST('{ "projectId": "online-shop", "name": "Online-Shop" }') },
    { method: 'GET', path: '/projects/:id', scope: 'projects:read', title: 'Projekt abfragen', text: 'Mit Kennung oder Nummer.', response: PROJECT },
  ] },
  { id: 'webhooks', title: 'Webhooks', text: 'Adressen lassen sich im Dashboard oder über die API anlegen.', list: [
    { method: 'POST', path: '/webhooks', scope: 'webhooks:write', title: 'Webhook anlegen', text: 'secret kommt nur in dieser Antwort. Ohne events bekommst du alle Ereignisse.', body: [['url', 'Adresse', 'Öffentliche https-Adresse', true], ['events', 'Liste', 'Zum Beispiel ["payment.paid"]']], request: `{ "url": "https://shop.example.com/webhooks/ayvo", "events": ["payment.paid", "payment.refunded"] }`, response: `{
  "success": true,
  "webhookId": "…",
  "environment": "demo",
  "livemode": false,
  "url": "https://shop.example.com/webhooks/ayvo",
  "events": ["payment.paid", "payment.refunded"],
  "secret": "whsec_…",
  "createdAt": "2026-12-24T17:03:11.000Z"
}` },
  ] },
];
function Fields({ title, items }: { title: string; items: Field[] }) {
  return (
    <div className="mt-5"><p className="mb-1 font-semibold">{title}</p>
      <dl>{items.map(([name, type, text, must]) => <div key={name} className="grid gap-x-4 border-t border-line py-2.5 text-[15px] sm:grid-cols-[170px_minmax(0,1fr)]"><dt><span className="font-mono text-[14px]">{name}</span> <span className="block text-[13.5px] text-muted">{type}{must ? ', Pflicht' : ''}</span></dt><dd className="text-text-2">{text}</dd></div>)}</dl>
    </div>
  );
}
export default function ApiReference() {
  const base = apiBase();
  return (
    <>
      <h1>Referenz</h1>
      <p className="lead">REST über HTTPS, Anfragen und Antworten in JSON. In Demo, Test und Live sind sie gleich aufgebaut.</p>
      <section id="grundlagen">
        <h2>Grundlagen</h2>
        <Code title="Basis-Adresse" code={base} />
        <ul className="list mt-5">
          <li>Anmeldung mit <code>Authorization: Bearer ayvo_demo_…</code>. Jeder Schlüssel hat eigene Rechte und gehört zu einem Projekt und einer Umgebung.</li>
          <li><code>Idempotency-Key</code> bei jeder POST-Anfrage: Wiederholst du sie mit demselben Schlüssel und Inhalt, bekommst du dieselbe Antwort, und nichts entsteht doppelt. Zu erkennen am Kopf <code>Idempotent-Replayed: true</code>.</li>
          <li>Je Schlüssel gilt ein Limit pro Minute. <code>RateLimit-Remaining</code> zeigt den Rest, bei 429 nennt <code>Retry-After</code> die Wartezeit in Sekunden.</li>
          <li>Zeiten sind UTC im ISO-Format. Unbekannte Felder werden abgelehnt, damit Tippfehler auffallen.</li>
        </ul>
        <nav aria-label="Bereiche" className="mt-6 flex flex-wrap gap-2">{GROUPS.map((g) => <a key={g.id} href={`#${g.id}`} className="btn">{g.title}</a>)}</nav>
      </section>
      {GROUPS.map((g) => (
        <section key={g.id} id={g.id}>
          <h2>{g.title}</h2><p>{g.text}</p>
          <div className="grid gap-4">
            {g.list.map((e) => (
              <article key={e.method + e.path} className="card p-5 sm:p-7">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><Pill tone={e.method === 'GET' ? 'blue' : 'green'}>{e.method}</Pill><span className="font-mono text-[15.5px] font-semibold break-all">{e.path}</span></div>
                <h3 className="!mt-3 !mb-1">{e.title}</h3>
                <p className="text-text-2">{e.text}</p><p className="mt-1 text-[14px] text-muted">Braucht das Recht <code>{e.scope}</code></p>
                {e.body && <Fields title="Felder" items={e.body} />}
                {e.query && <Fields title="Parameter in der Adresse" items={e.query} />}
                <div className="mt-5 grid gap-3">{e.request && <Code title="Anfrage" code={e.request} />}<Code title={`Antwort ${e.method === 'POST' && !/cancel$/.test(e.path) ? '201' : '200'}`} code={e.response} /></div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
