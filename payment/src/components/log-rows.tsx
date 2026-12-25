import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import type { RequestLogRow } from '@/server/contract';
import { when } from '@/lib/format';
import { errorHelp, statusHelp } from '@/lib/errors-help';
import { Pill, Row, RowHead, Rows, Tile } from './ui';
export function RequestRows({ items, explain }: { items: RequestLogRow[]; explain?: boolean }) {
  return (
    <>
      {!explain && <div className="c3 px-2 pt-2"><RowHead cols={['Anfrage', 'Projekt', 'Schlüssel', 'Dauer', 'Antwort']} /></div>}
      <Rows cols={explain ? 0 : 3} className={explain ? '' : '!pt-0'}>
        {items.map((r) => {
          const ok = r.status < 400;
          return <Row key={r.id} tile={<Tile icon={ok ? CircleCheck : r.status >= 500 ? CircleX : TriangleAlert} tone={ok ? 'green' : r.status >= 500 ? 'danger' : 'yellow'} />} title={<><span className="font-mono text-[13px] text-muted">{r.method}</span> <span className="font-mono text-[14px]">{r.path}</span></>}
            sub={explain ? <span className="whitespace-normal">{errorHelp(r.errorCode)?.fix ?? statusHelp(r.status)}</span> : `${when(r.createdAt)}${r.errorCode ? `, ${r.errorCode}` : ''}`}
            cols={explain ? [] : [r.project?.name ?? 'Ohne Projekt', r.keyDisplay ? <code key="k">{r.keyDisplay}</code> : 'Keiner', `${r.durationMs} ms`]}
            end={<Pill tone={ok ? 'green' : r.status >= 500 ? 'danger' : 'yellow'} className="num">{r.status}</Pill>} />;
        })}
      </Rows>
    </>
  );
}
