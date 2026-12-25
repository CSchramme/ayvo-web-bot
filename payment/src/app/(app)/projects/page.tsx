import Link from 'next/link';
import { Boxes, ChevronRight, Plus } from 'lucide-react';
import { auth, projects } from '@/server';
import { ProjectForm } from '@/components/catalog-forms';
import { Modal } from '@/components/modal';
import { ProjectLogo } from '@/components/project-logo';
import { Empty, Pill, Toolbar } from '@/components/ui';
import { viewEnv } from '@/lib/env';
import { count } from '@/lib/format';
import { money } from '@/lib/money';
import { load } from '@/lib/load';

export const metadata = { title: 'Projekte' };
export default async function ProjectsPage() {
  const actor = await load(auth.require('projects.read'));
  const list = await projects.list(actor, await viewEnv());
  return (
    <>
      <Toolbar>
        <p className="max-w-[56ch] pt-2.5 text-muted">Jede Website und App ist ein eigenes Projekt mit eigenen Schlüsseln, Kunden und eigener Bezahlseite.</p>
        {actor.permissions.includes('projects.write') && <Modal trigger={<><Plus className="ic" aria-hidden />Projekt anlegen</>} triggerClass="btn btn-main" title="Projekt anlegen"><ProjectForm /></Modal>}
      </Toolbar>
      {list.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {list.map((p) => (
            <li key={p.id} className="card relative grid min-w-0 grid-cols-[minmax(0,1fr)] content-between gap-6 p-5 transition-colors sm:p-6 has-[a:hover]:bg-raise">
              <div className="flex items-center gap-4">
                <ProjectLogo name={p.name} url={p.logoUrl} className={p.active ? 'bg-blue text-ink' : 'bg-raise text-muted'} />
                <div className="min-w-0 flex-1"><h2 className="truncate"><Link href={`/projects/${p.id}`} className="row-link after:!rounded-[24px]">{p.name}</Link></h2><p className="truncate text-[14px] text-muted">{p.description || p.slug}</p></div>
                <ChevronRight className="ic text-muted" aria-hidden />
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div><p className="num text-[26px] leading-none font-bold tracking-[-0.02em]">{money(p.stats.paidMinor)}</p><p className="mt-1.5 text-[14px] text-muted">{count(p.stats.payments)} Zahlungen, {count(p.stats.customers)} Kunden</p></div>
                <span className="flex gap-1.5">{p.isDemoData && <Pill>Beispiel</Pill>}{!p.active && <Pill>Pausiert</Pill>}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : <div className="card"><Empty icon={Boxes} title="Noch kein Projekt">{actor.permissions.includes('projects.write') ? 'Leg oben dein erstes Projekt an, zum Beispiel deinen Online-Shop. Danach bekommt es einen API-Schlüssel.' : 'Dir ist noch kein Projekt zugewiesen. Owner und Admins können das in den Einstellungen ändern.'}</Empty></div>}
    </>
  );
}
