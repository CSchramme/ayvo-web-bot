import { Package, Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import { auth, products, projects as projectService } from '@/server';
import { removeProduct, toggleProduct } from '@/app/_actions/catalog';
import { ProductForm } from '@/components/catalog-forms';
import { FilterForm, FilterSelect, SearchField } from '@/components/filters';
import { ActionForm, ActionSwitch, FormEnd } from '@/components/form';
import { Modal } from '@/components/modal';
import { Empty, Pager, Pill, Row, RowHead, Rows, Tile, Toolbar } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { interval, plural } from '@/lib/format';
import { money } from '@/lib/money';
import { listQuery, readSearch, type Search } from '@/lib/query';
import { load } from '@/lib/load';

export const metadata = { title: 'Produkte' };
export default async function ProductsPage({ searchParams }: { searchParams: Search }) {
  const actor = await load(auth.require('products.read'));
  const s = await readSearch(searchParams);
  const [list, all] = await Promise.all([products.list(actor, listQuery(s)), projectService.list(actor, await viewEnv())]);
  const projects = all.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }));
  const write = actor.permissions.includes('products.write');
  return (
    <>
      <Toolbar>
        <FilterForm><SearchField value={s.q} placeholder="Produkt suchen" />{projects.length > 1 && <FilterSelect name="projekt" label="Projekt" value={s.projekt} all="Alle Projekte" options={projects} />}</FilterForm>
        {write && projects.length > 0 && <Modal trigger={<><Plus className="ic" aria-hidden />Produkt anlegen</>} triggerClass="btn btn-main" title="Produkt anlegen" text="Zahlungen und Abos zu einem Produkt übernehmen den Preis vom Server, nie aus dem Browser."><ProductForm projects={projects} /></Modal>}
      </Toolbar>
      <div className="card">
        {list.items.length ? <>
          <div className="c3 wide-end px-2 pt-2"><RowHead cols={['Produkt', 'Projekt', 'Preis', 'Verkauft', write ? 'Kaufbar' : 'Status']} /></div>
          <Rows cols={3} className="wide-end !pt-0">{list.items.map((p) => (
            <Row key={p.id} tile={<Tile icon={p.type === 'RECURRING' ? Repeat : Package} tone={p.active ? 'violet' : 'none'} />} title={p.name}
              sub={<><span className="narrow">{money(p.amountMinor, p.currency)} {interval(p.interval)}</span><span className="max-[899px]:hidden">{p.description || (p.type === 'RECURRING' ? 'Wiederkehrend' : 'Einmalig')}</span></>}
              cols={[p.project.name, `${money(p.amountMinor, p.currency)} ${interval(p.interval)}`, plural(p.paymentCount, 'Zahlung', 'Zahlungen')]}
              end={write ? (
                <div className="flex items-center gap-1">
                  <Modal trigger={<Pencil className="ic" aria-hidden />} triggerLabel={`${p.name} bearbeiten`} triggerClass="btn-icon btn-bare" title="Produkt bearbeiten"><ProductForm product={{ id: p.id, name: p.name, description: p.description, type: p.type, amountMinor: p.amountMinor, currency: p.currency, interval: p.interval }} /></Modal>
                  <Modal trigger={<Trash2 className="ic" aria-hidden />} triggerLabel={`${p.name} löschen`} triggerClass="btn-icon btn-bare" title={`„${p.name}“ löschen?`} text="Es kann nicht mehr gekauft werden. Bisherige Zahlungen bleiben unverändert."><ActionForm action={removeProduct} fields={{ id: p.id }}><FormEnd submit="Produkt löschen" danger /></ActionForm></Modal>
                  <ActionSwitch action={toggleProduct} fields={{ id: p.id }} on={p.active} label={`${p.name} kaufbar`} />
                </div>
              ) : <Pill tone={p.active ? 'green' : 'none'}>{p.active ? 'Kaufbar' : 'Pausiert'}</Pill>} />
          ))}</Rows>
        </> : <Empty icon={Package} title={s.q || s.projekt ? 'Keine Treffer' : 'Noch keine Produkte'}>{!(s.q || s.projekt) && (projects.length ? 'Ein Produkt hält Name und Preis fest, einmalig oder wiederkehrend.' : 'Produkte gehören zu einem Projekt. Leg zuerst ein Projekt an.')}</Empty>}
        <Pager path="/products" search={s} page={list.page} pageSize={list.pageSize} total={list.total} />
      </div>
    </>
  );
}
