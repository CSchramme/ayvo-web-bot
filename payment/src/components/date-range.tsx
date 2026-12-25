import { FilterDate, FilterForm } from './filters';
/** Eigener Zeitraum: zwei Datumsfelder, lädt beim Ändern */
export function DateRange({ from, to, project }: { from: string; to: string; project?: string }) {
  return <div className="mb-4 max-w-md"><FilterForm keep={{ zeitraum: 'eigen', projekt: project }}><FilterDate name="von" label="Von" value={from} /><FilterDate name="bis" label="Bis" value={to} /></FilterForm></div>;
}
