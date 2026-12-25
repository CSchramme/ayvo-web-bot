import { CodeTabs } from '@/components/code';
import { apiBase } from '@/lib/base';
import { createSamples, refundSamples, statusSamples, verifySamples } from '@/lib/samples';

export const metadata = { title: 'Beispiele' };
export default function ExampleDocs() {
  const base = apiBase();
  return (
    <>
      <h1>Beispiele</h1>
      <p className="lead">Zum Kopieren in sechs Sprachen. Deine Auswahl gilt für alle Beispiele auf dieser Seite.</p>
      <section><h2>Zahlung anlegen</h2><CodeTabs samples={createSamples(base)} /></section>
      <section><h2>Stand abfragen</h2><p>Zum Beispiel, wenn jemand auf deiner returnUrl ankommt: dort steht die Zahlungsnummer als <code>paymentId</code> in der Adresse.</p><CodeTabs samples={statusSamples(base)} /></section>
      <section><h2>Teilbetrag erstatten</h2><CodeTabs samples={refundSamples(base)} /></section>
      <section><h2>Webhook prüfen</h2><CodeTabs samples={verifySamples} /></section>
    </>
  );
}
