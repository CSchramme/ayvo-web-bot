import { Repeat } from 'lucide-react';
import type { SubscriptionRow } from '@/server/contract';
import { date, interval, SUBSCRIPTION_STATUS } from '@/lib/format';
import { Amount, Row, RowHead, Rows, Tile } from './ui';
export function SubscriptionRows({ items, compact }: { items: SubscriptionRow[]; compact?: boolean }) {
  return (
    <>
      {!compact && <div className="c3 px-2 pt-2"><RowHead cols={['Abo', 'Projekt', 'Abstand', 'Nächste Abbuchung', 'Betrag']} /></div>}
      <Rows cols={compact ? 0 : 3} className={compact ? '' : '!pt-0'}>
        {items.map((s) => <Row key={s.id} href={`/subscriptions/${s.id}`} tile={<Tile icon={Repeat} tone={SUBSCRIPTION_STATUS[s.status].tone} />} title={s.description} sub={compact ? `${interval(s.interval)}${s.nextPaymentAt ? `, nächste Abbuchung ${date(s.nextPaymentAt)}` : ''}` : <>{s.customer.name || s.customer.email}<span className="narrow">, {interval(s.interval)}</span></>} cols={compact ? [] : [s.project.name, interval(s.interval), s.nextPaymentAt ? date(s.nextPaymentAt) : 'Keine']} end={<Amount minor={s.amountMinor} currency={s.currency} below={<span className="text-[13px] text-muted">{SUBSCRIPTION_STATUS[s.status].label}</span>} />} />)}
      </Rows>
    </>
  );
}
