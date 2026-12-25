import { CreditCard, Plus } from 'lucide-react';
import { auth, payments } from '@/server';
import { CopyButton } from '@/components/copy';
import { FilterForm, SearchField } from '@/components/filters';
import { Modal } from '@/components/modal';
import { PaymentForm } from '@/components/money-forms';
import { Amount, Empty, Pager, Row, RowHead, Rows, STATUS_ICON, Tile, Toolbar } from '@/components/ui';
import { providerState, viewEnv } from '@/lib/env';
import { ENV_INFO, PAYMENT_STATUS, safeUrl, when } from '@/lib/format';
import { OPEN_STATUS } from '@/lib/options';
import { productOptions, projectOptions } from '@/lib/pick';
import { listQuery, readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'Zahlungen' };
export default async function PaymentsPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('payments.read'));
  const s = await readSearch(searchParams);
  const [env, { mode }] = await Promise.all([viewEnv(), providerState()]);
  const write = actor.permissions.includes('payments.write');
  const [list, projects, products] = await Promise.all([payments.list(actor, env, { ...listQuery(s), pageSize: 15, status: OPEN_STATUS }), projectOptions(actor, env), productOptions(actor, 'ONE_TIME')]);
  const details = await Promise.all(list.items.map((p) => payments.get(actor, p.id)));
  return (
    <>
      <Toolbar>
        <FilterForm><SearchField value={s.q} placeholder="Offene Zahlung suchen" /></FilterForm>
        {write && projects.length > 0 && <Modal trigger={<><Plus className="ic" aria-hidden />Zahlung anlegen</>} triggerClass="btn btn-main" title="Zahlung anlegen" text={mode === 'LIVE' ? 'Live: Wer den Link öffnet, bezahlt mit echtem Geld.' : `Läuft in ${mode}. ${ENV_INFO[mode].text}.`}><PaymentForm projects={projects} products={products} /></Modal>}
      </Toolbar>
      <div className="card">
        {details.length ? (
          <>
            <div className="c2 wide-end tight px-2 pt-2"><RowHead cols={['Wartet auf Bezahlung', 'Projekt', 'Läuft ab', 'Betrag']} /></div>
            <Rows cols={2} className="wide-end tight !pt-0">
              {details.map((p) => {
                const link = safeUrl(p.checkoutUrl);
                return <Row key={p.id} href={`/transactions/${p.id}`} chevron={false} tile={<Tile icon={STATUS_ICON[p.status]} tone={PAYMENT_STATUS[p.status].tone} />} title={p.description} sub={p.customer?.name || p.customer?.email || `Angelegt ${when(p.createdAt)}`} cols={[p.project.name, p.expiresAt ? when(p.expiresAt) : 'Nicht begrenzt']} end={<><Amount minor={p.amountMinor} currency={p.currency} />{link && <span className="row-act"><CopyButton value={link} iconOnly label={`Link zur Bezahlseite von ${p.description} kopieren`} done="Link kopiert" className="btn-icon" /></span>}</>} />;
              })}
            </Rows>
          </>
        ) : s.q ? <Empty icon={CreditCard} title="Keine Treffer">Unter den offenen Zahlungen passt nichts. Abgeschlossene findest du unter Transaktionen.</Empty>
          : <Empty icon={CreditCard} title={`Nichts offen in ${env}`}>{!projects.length ? 'Leg zuerst ein Projekt an. Danach kannst du hier Zahlungen mit Link zur Bezahlseite erstellen.' : write ? 'Leg eine Zahlung an und schick den Link zur Bezahlseite weiter, zum Beispiel per E-Mail.' : 'Sobald eine Zahlung auf Geld wartet, steht sie hier.'}</Empty>}
        <Pager path="/payments" search={s} page={list.page} pageSize={list.pageSize} total={list.total} />
      </div>
    </>
  );
}
