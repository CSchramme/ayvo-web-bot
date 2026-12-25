import Link from 'next/link';
import { Code, CodeTabs } from '@/components/code';
import { apiBase } from '@/lib/base';
import { createSamples } from '@/lib/samples';

export default function DocsHome() {
  const base = apiBase();
  return (
    <>
      <h1>Eine Zahlung in drei Schritten</h1>
      <p className="lead">Dein Server legt eine Zahlung an, du schickst die Person auf die Bezahlseite, und ein Webhook sagt dir, wann das Geld da ist. Das geht sofort im Demo-Modus, ohne Vertrag und ohne echtes Geld.</p>
      <section id="schluessel">
        <h2>1. Schlüssel holen</h2>
        <p>Leg im Dashboard ein Projekt an und darin einen API-Schlüssel. Er steckt im Kopf jeder Anfrage. Die Umgebung ergibt sich aus dem Schlüssel, nicht aus der Adresse:</p>
        <ul className="list">
          <li><code>ayvo_demo_…</code> simuliert alles. Kann niemals echtes Geld bewegen.</li>
          <li><code>ayvo_test_…</code> läuft über die Mollie-Testumgebung.</li>
          <li><code>ayvo_live_…</code> legt echte Zahlungen an und funktioniert erst nach der Freigabe durch einen Owner.</li>
        </ul>
        <p>Der Schlüssel gehört auf deinen Server, nie in eine App oder in Browser-Code.</p>
      </section>
      <section id="anlegen">
        <h2>2. Zahlung anlegen und weiterleiten</h2>
        <p>Beträge sind Text mit genau zwei Nachkommastellen, zum Beispiel <code>&quot;4.99&quot;</code>. Nimm den Preis immer aus deiner Datenbank, nie aus dem Browser.</p>
        <CodeTabs samples={createSamples(base)} />
        <h3>Antwort</h3>
        <Code title="201 Created" code={`{
  "success": true,
  "environment": "demo",
  "paymentId": "ayvo_demo_k3v9x2m7q4w8",
  "status": "pending",
  "checkoutUrl": "https://…/checkout/…"
}`} />
        <p className="mt-4">Leite die Person auf <code>checkoutUrl</code> weiter. Im Demo-Modus wählt sie dort selbst, ob die Zahlung klappt, scheitert oder offen bleibt.</p>
      </section>
      <section id="ergebnis">
        <h2>3. Ergebnis per Webhook</h2>
        <p>Schalte eine Bestellung erst frei, wenn <code>payment.paid</code> bei dir angekommen ist und <code>livemode</code> stimmt. Dass jemand auf deiner <code>returnUrl</code> landet, beweist nichts: diese Adresse kann jeder aufrufen.</p>
        <p><Link className="textlink" href="/docs/webhooks">Webhooks einrichten und Signatur prüfen</Link></p>
      </section>
    </>
  );
}
