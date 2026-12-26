import Link from 'next/link';
import { Bell, Check, ChevronDown, CircleAlert, CircleCheck, Info, KeyRound, LogOut, Moon, Sun, TriangleAlert } from 'lucide-react';
import type { Actor, Env, NotificationRow } from '@/server/contract';
import { ROLE_LABELS } from '@/server/permissions';
import { logout, markRead, setTheme, setViewEnv } from '@/app/_actions/shell';
import { ENV_INFO, ENVS, safePath, when } from '@/lib/format';
import type { NavItem } from '@/lib/nav';
import { ActionButton } from './form';
import { Menu } from './menu';
import { PageTitle } from './nav';
import { GlobalSearch } from './search';
import { pillTone, tileTone } from './ui';

export function EnvSwitch({ view, mode }: { view: Env; mode: Env }) {
  const info = ENV_INFO[view];
  return (
    <Menu key={view} label={`Umgebung ${info.label}, wechseln`} triggerClass={`inline-flex h-11 items-center gap-1.5 rounded-full pr-3 pl-4 text-[14px] font-bold ${tileTone[info.tone]}`} trigger={<>{info.label}<ChevronDown className="size-4" aria-hidden /></>}>
      <p className="px-3 pt-2 pb-1 text-[13.5px] text-muted">Welche Daten willst du sehen?</p>
      {ENVS.map((e) => (
        <div key={e}>
          <ActionButton action={setViewEnv} fields={{ env: e }} className="pop-item !min-h-14">
            <span className={`pill w-14 justify-center ${pillTone[ENV_INFO[e].tone]}`}>{e}</span>
            <span className="min-w-0 flex-1 text-left text-[13.5px] leading-snug whitespace-normal text-text-2">{ENV_INFO[e].text}{e === mode && <b className="block font-semibold text-text">Aktiv für neue Zahlungen</b>}</span>
            {e === view && <Check className="ic" aria-label="Angezeigt" />}
          </ActionButton>
        </div>
      ))}
    </Menu>
  );
}

const KIND = { info: { icon: Info, cls: 't-blue' }, success: { icon: CircleCheck, cls: 't-green' }, warning: { icon: TriangleAlert, cls: 't-yellow' }, error: { icon: CircleAlert, cls: 't-danger' } };
function Notifications({ unread, items }: { unread: number; items: NotificationRow[] }) {
  return (
    <Menu panelClass="pop sm:!w-[380px]" label={unread ? `Benachrichtigungen, ${unread} ungelesen` : 'Benachrichtigungen'} triggerClass="btn-icon relative" trigger={<><Bell className="ic" aria-hidden />{unread > 0 && <span className="num absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-green px-1 text-[11.5px] font-bold text-ink">{unread > 99 ? '99+' : unread}</span>}</>}>
      <div className="flex min-h-11 items-center justify-between gap-2 pl-3">
        <h2 className="text-[16px]">Benachrichtigungen</h2>
        {unread > 0 && <ActionButton action={markRead} className="min-h-11 rounded-full px-3 text-[13.5px] font-semibold text-muted hover:text-text">Alle gelesen</ActionButton>}
      </div>
      <div className="max-h-[60dvh] overflow-y-auto">
        {items.map((n) => {
          const k = KIND[n.kind] ?? KIND.info;
          const href = safePath(n.href);
          const body = (
            <>
              <span className={`tile !size-9 !rounded-xl ${n.read ? '' : k.cls}`}><k.icon className="!size-[18px]" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className={`block text-[14.5px] leading-snug ${n.read ? 'font-medium text-text-2' : 'font-semibold'}`}>{n.title}</span>{n.body && <span className="mt-0.5 block text-[13.5px] leading-snug text-muted">{n.body}</span>}<span className="mt-0.5 block text-[12.5px] text-muted">{when(n.createdAt)}</span></span>
            </>
          );
          return href ? <Link key={n.id} href={href} className="pop-item !items-start !py-2.5">{body}</Link> : <div key={n.id} className="pop-item !items-start !py-2.5 hover:!bg-transparent">{body}</div>;
        })}
        {!items.length && <p className="px-3 py-8 text-center text-muted">Noch nichts passiert. Hier landen fehlgeschlagene Abbuchungen, Anbieterfehler und Webhooks, die nicht ankommen.</p>}
      </div>
    </Menu>
  );
}

export const ThemeButton = ({ light }: { light: boolean }) => <ActionButton action={setTheme} fields={{ theme: light ? 'dark' : 'light' }} className="side-link w-full">{light ? <Moon className="ic" aria-hidden /> : <Sun className="ic" aria-hidden />}Hell / Dunkel</ActionButton>;

export function TopBar({ actor, items, view, mode, light, notes }: { actor: Actor; items: NavItem[]; view: Env; mode: Env; light: boolean; notes: { unread: number; items: NotificationRow[] } }) {
  const initials = actor.name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
  return (
    <header className="sticky top-0 z-20 bg-bg pt-[env(safe-area-inset-top)]">
      <div className="flex min-h-[68px] items-center gap-2 lg:min-h-20">
        <div className="min-w-0 flex-1"><PageTitle items={items} /></div>
        <div className="hidden sm:block"><EnvSwitch view={view} mode={mode} /></div>
        <GlobalSearch />
        <Notifications {...notes} />
        <Menu label={`Profil von ${actor.name}`} triggerClass="grid size-11 flex-none place-items-center rounded-full bg-violet text-[14.5px] font-bold text-ink" trigger={initials}>
          <div className="px-3 pt-2 pb-3"><p className="truncate font-semibold">{actor.name}</p><p className="text-[13.5px] text-muted">{ROLE_LABELS[actor.role]}</p></div>
          <Link href="/settings/account" className="pop-item"><KeyRound className="ic" aria-hidden />Konto und Sicherheit</Link>
          <ActionButton action={setTheme} fields={{ theme: light ? 'dark' : 'light' }} className="pop-item">{light ? <Moon className="ic" aria-hidden /> : <Sun className="ic" aria-hidden />}{light ? 'Dunkel anzeigen' : 'Hell anzeigen'}</ActionButton>
          <ActionButton action={logout} className="pop-item"><LogOut className="ic" aria-hidden />Abmelden</ActionButton>
        </Menu>
      </div>
      <div className="flex items-center gap-3 pb-3 sm:hidden"><EnvSwitch view={view} mode={mode} /><p className="min-w-0 text-[13.5px] leading-snug text-muted">{ENV_INFO[view].text}</p></div>
    </header>
  );
}
