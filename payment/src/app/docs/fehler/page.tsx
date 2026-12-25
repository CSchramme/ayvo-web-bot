import { Code } from '@/components/code';
import { API_ERRORS } from '@/lib/errors-help';

export const metadata = { title: 'Fehlercodes' };
export default function ErrorDocs() {
  return (
    <>
      <h1>Fehlercodes</h1>
      <p className="lead">Jeder Fehler hat denselben Aufbau. Werte in deinem Code <code>error.code</code> aus. <code>error.message</code> ist für Menschen und kann sich ändern.</p>
      <section>
        <h2>Aufbau</h2>
        <Code title="400 Bad Request" code={`{
  "success": false,
  "error": {
    "code": "validation_error",
    "message": "amount.value: Muss ein Text sein, z.B. \\"4.99\\"",
    "fields": { "amount.value": "Muss ein Text sein, z.B. \\"4.99\\"" }
  }
}`} />
        <p className="mt-4">Bei 429 und ab 500 lohnt sich ein neuer Versuch mit demselben Idempotency-Key. Alle anderen Fehler bleiben, bis du die Anfrage änderst.</p>
      </section>
      <section>
        <h2>Alle Codes</h2>
        <dl className="card px-5 py-2 sm:px-7">{API_ERRORS.map((e) => <div key={e.code} className="grid gap-x-6 gap-y-1 border-t border-line py-4 first:border-0 md:grid-cols-[250px_1fr]"><dt><span className="font-mono text-[14px] font-semibold break-all">{e.code}</span><span className="block text-[14px] text-muted">Status {e.status}</span></dt><dd><span className="block">{e.text}</span><span className="block text-text-2">{e.fix}</span></dd></div>)}</dl>
      </section>
    </>
  );
}
