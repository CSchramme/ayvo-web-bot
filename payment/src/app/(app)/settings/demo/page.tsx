import { RotateCcw } from 'lucide-react';
import { auth, demo } from '@/server';
import { resetDemo, seedDemo } from '@/app/_actions/technik';
import { ActionButton, ActionForm, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { Card, Pill } from '@/components/ui';
import { load } from '@/lib/load';

export const metadata = { title: 'Demo-Daten' };
export default async function DemoPage() {
  await load(auth.require('demo.manage'));
  const loaded = await demo.seeded();
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Card title="Beispieldaten" action={<Pill tone={loaded ? 'green' : 'none'}>{loaded ? 'Geladen' : 'Nicht geladen'}</Pill>}>
        <p className="mb-5 text-text-2">3 Projekte, 12 Kunden, 25 Zahlungen, 4 Abos, dazu Erstattungen, Webhooks und API-Protokolle. Alles ist als Beispieldaten gekennzeichnet und liegt nur in DEMO.</p>
        {!loaded && <ActionButton action={seedDemo} className="btn btn-main">Beispieldaten laden</ActionButton>}
      </Card>
      <Card title="Demo zurücksetzen">
        <p className="mb-5 text-text-2">Räumt die Demo-Umgebung auf. Test- und Live-Daten werden dabei nie angefasst.</p>
        <Modal trigger={<><RotateCcw className="ic" aria-hidden />Zurücksetzen</>} triggerClass="btn btn-danger" title="Demo-Daten zurücksetzen?" text="Demo-Zahlungen, Demo-Kunden und Demo-Abos werden gelöscht. Das lässt sich nicht zurücknehmen."><ActionForm action={resetDemo}><FormEnd submit="Demo zurücksetzen" danger /></ActionForm></Modal>
      </Card>
    </div>
  );
}
