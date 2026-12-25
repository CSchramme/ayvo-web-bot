import type { Check, HealthState } from '@/server/contract';
import { Pill } from './ui';
const STATE: Record<Check['state'], { label: string; tone: 'green' | 'yellow' | 'danger' | 'none' }> = { ok: { label: 'Läuft', tone: 'green' }, warn: { label: 'Achtung', tone: 'yellow' }, down: { label: 'Gestört', tone: 'danger' }, off: { label: 'Aus', tone: 'none' } };
export function HealthList({ health }: { health: HealthState }) {
  const items: [string, Check][] = [['API', health.api], ['Datenbank', health.database], ['Zahlungsanbieter', health.provider], ['Webhooks', health.webhooks], ['Hintergrundjobs', health.jobs]];
  return (
    <ul className="grid">
      {items.map(([name, c]) => (
        <li key={name} className="flex min-h-14 items-center justify-between gap-3 border-t border-line py-2.5 first:border-0">
          <span className="min-w-0"><span className="block font-semibold">{name}</span><span className="block text-[13.5px] leading-snug text-muted">{c.detail}</span></span>
          <Pill tone={STATE[c.state].tone}>{STATE[c.state].label}</Pill>
        </li>
      ))}
    </ul>
  );
}
