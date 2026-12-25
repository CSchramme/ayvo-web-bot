import { RotateCw } from 'lucide-react';
import type { DeliveryRow } from '@/server/contract';
import { retryDelivery } from '@/app/_actions/technik';
import { DELIVERY_STATUS, eventLabel, when } from '@/lib/format';
import { ActionButton } from './form';
import { Modal } from './modal';
import { Facts, Pill, Row, RowHead, Rows, Tile } from './ui';
import { CircleCheck, CircleX, Clock, FileJson } from 'lucide-react';

const ICON = { PENDING: Clock, RETRYING: Clock, DELIVERED: CircleCheck, FAILED: CircleX };
export function DeliveryRows({ items, write }: { items: DeliveryRow[]; write: boolean }) {
  return (
    <>
      <div className="c3 wide-end tight px-2 pt-2"><RowHead cols={['Ereignis', 'Projekt', 'Antwort', 'Zeit', 'Status']} /></div>
      <Rows cols={3} className="wide-end tight !pt-0">{items.map((d) => {
        const st = DELIVERY_STATUS[d.status];
        return (
          <Row key={d.id} tile={<Tile icon={ICON[d.status]} tone={st.tone} />} title={eventLabel(d.eventType)} sub={d.url}
            cols={[d.project.name, d.responseStatus ? `${d.responseStatus}${d.responseMs !== null ? ` in ${d.responseMs} ms` : ''}` : d.error ?? 'Noch keine', when(d.createdAt)]}
            end={<div className="flex items-center gap-1">
              <span className="max-sm:sr-only"><Pill tone={st.tone}>{st.label}</Pill></span>
              <Modal wide trigger={<FileJson className="ic" aria-hidden />} triggerLabel="Zustellung ansehen" triggerClass="btn-icon btn-bare" title={eventLabel(d.eventType)}>
                <div className="grid gap-4"><Facts items={[['Status', st.label], ['Adresse', d.url], ['Versuche', String(d.attempts)], ['Antwort', d.responseStatus ? `${d.responseStatus}${d.responseMs !== null ? ` nach ${d.responseMs} ms` : ''}` : 'Keine'], d.error && ['Fehler', d.error], d.nextAttemptAt && ['Nächster Versuch', when(d.nextAttemptAt)], ['Ereignisnummer', <code key="e">{d.eventId}</code>]]} /><pre className="code max-h-80">{JSON.stringify(d.payload, null, 2)}</pre></div>
              </Modal>
              {write && d.status !== 'DELIVERED' && <ActionButton action={retryDelivery} fields={{ id: d.id }} className="btn-icon btn-bare" label="Noch einmal zustellen"><RotateCw className="ic" aria-hidden /></ActionButton>}
            </div>} />
        );
      })}</Rows>
    </>
  );
}
