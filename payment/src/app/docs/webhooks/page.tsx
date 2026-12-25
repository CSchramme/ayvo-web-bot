import { Code, CodeTabs } from '@/components/code';
import { WEBHOOK_EVENTS } from '@/server/permissions';
import { eventLabel } from '@/lib/format';
import { verifySamples } from '@/lib/samples';

export const metadata = { title: 'Webhooks' };
export default function WebhookDocs() {
  return (
    <>
      <h1>Webhooks</h1>
      <p className="lead">Sobald sich eine Zahlung oder ein Abo ändert, schicken wir deinem Server eine signierte POST-Anfrage. Darauf stützt du deine Bestellungen, nicht auf den Browser der Person.</p>
      <section>
        <h2>So sieht ein Ereignis aus</h2>
        <Code title="payment.paid" code={`POST /webhooks/ayvo
Ayvo-Signature: t=1798131892,v1=5f1c…
Ayvo-Event: payment.paid
Ayvo-Event-Id: evt_…
Ayvo-Environment: demo
Ayvo-Delivery-Attempt: 1

{
  "id": "evt_…",
  "type": "payment.paid",
  "createdAt": "2026-12-24T17:04:52.000Z",
  "environment": "demo",
  "livemode": false,
  "data": {
    "payment": {
      "paymentId": "ayvo_demo_…",
      "orderId": "ORDER-1001",
      "status": "paid",
      "amount": { "currency": "EUR", "value": "4.99" }
    }
  }
}`} />
        <p className="mt-4">data.payment und data.subscription haben denselben Aufbau wie in der Referenz.</p>
      </section>
      <section>
        <h2>Signatur prüfen</h2>
        <p>Beim Anlegen bekommst du einmalig ein Geheimnis (<code>whsec_…</code>). Bilde damit HMAC-SHA256 über den Zeitstempel, einen Punkt und den unveränderten Inhalt, und vergleich das Ergebnis mit <code>v1</code>. Lehne alles ab, was älter als fünf Minuten ist.</p>
        <CodeTabs samples={verifySamples} />
      </section>
      <section>
        <h2>Vier Regeln</h2>
        <ul className="list">
          <li>Schalte nur bei <code>livemode: true</code> echte Ware frei. Demo- und Test-Ereignisse sind sonst gleich aufgebaut.</li>
          <li>Merk dir <code>id</code>. Dasselbe Ereignis kann mehrmals ankommen.</li>
          <li>Verlass dich nicht auf die Reihenfolge. Im Zweifel fragst du die Zahlung über die API ab.</li>
          <li>Antworte innerhalb von 10 Sekunden mit einem 2xx-Status und erledige lange Arbeit danach.</li>
        </ul>
      </section>
      <section>
        <h2>Wenn dein Server nicht antwortet</h2>
        <p>Wir versuchen es bis zu acht Mal: nach 1, 5 und 30 Minuten, dann nach 2, 6, 12 und 24 Stunden. Weiterleitungen befolgen wir nicht. Jede Zustellung steht im Dashboard unter Webhooks und lässt sich dort von Hand wiederholen.</p>
      </section>
      <section>
        <h2>Alle Ereignisse</h2>
        <dl className="card px-5 py-2 sm:px-7">{WEBHOOK_EVENTS.map((e) => <div key={e} className="grid gap-x-4 border-t border-line py-3 first:border-0 sm:grid-cols-[230px_1fr]"><dt className="font-mono text-[14px]">{e}</dt><dd className="text-text-2">{eventLabel(e)}</dd></div>)}<div className="grid gap-x-4 border-t border-line py-3 sm:grid-cols-[230px_1fr]"><dt className="font-mono text-[14px]">webhook.test</dt><dd className="text-text-2">Test aus dem Dashboard, kommt nur auf Knopfdruck</dd></div></dl>
      </section>
    </>
  );
}
