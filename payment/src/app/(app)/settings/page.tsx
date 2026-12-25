import { redirect } from 'next/navigation';
import { CircleAlert, FlaskConical, KeyRound, RefreshCw, Store, TestTube, Trash2 } from 'lucide-react';
import { auth, provider } from '@/server';
import type { Env, ProviderState } from '@/server/contract';
import { checkProvider, removeProviderKey, setMode } from '@/app/_actions/technik';
import { ActionButton, ActionForm, FormEnd, TextField } from '@/components/form';
import { Modal } from '@/components/modal';
import { ProviderKeyForm } from '@/components/provider-key-form';
import { Card, Pill, Row, Rows, Tile } from '@/components/ui';
import { dateTime, ENV_INFO, when } from '@/lib/format';

export const metadata = { title: 'Zahlungsanbieter' };
const MODE: Record<Env, { title: string; text: string; icon: typeof Store }> = {
  DEMO: { title: 'Demo', text: 'Alles wird simuliert. Braucht keinen Schlüssel.', icon: FlaskConical },
  TEST: { title: 'Test', text: 'Echte Mollie-Oberfläche, aber ohne Geld. Braucht einen Testschlüssel.', icon: TestTube },
  LIVE: { title: 'Live', text: 'Echte Zahlungen. Braucht einen Live-Schlüssel und die Freigabe durch einen Owner.', icon: Store },
};
export default async function ProviderPage() {
  const actor = await auth.require();
  if (!actor.permissions.includes('provider.manage')) redirect('/settings/account');
  const s = await provider.state();
  const owner = actor.permissions.includes('provider.live');
  const locked = s.source === 'env';
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card title="Womit laufen neue Zahlungen?" flush>
        <ul className="grid gap-2 p-3 pt-2 sm:px-4 sm:pb-4">
          {(['DEMO', 'TEST', 'LIVE'] as const).map((m) => {
            const active = s.mode === m;
            const Icon = MODE[m].icon;
            const ready = m === 'DEMO' || (m === 'TEST' ? s.test.configured : s.live.configured);
            return (
              <li key={m} className={`flex flex-wrap items-center gap-4 rounded-[20px] p-4 ${active ? 'bg-raise' : ''}`}>
                <Tile icon={Icon} tone={active ? ENV_INFO[m].tone : 'none'} className={active ? '' : '!bg-raise'} />
                <div className="min-w-0 flex-1 basis-52"><h3 className="flex flex-wrap items-center gap-2">{MODE[m].title}{active && <Pill tone="green">Aktiv</Pill>}</h3><p className="text-[14px] text-muted">{MODE[m].text}</p></div>
                {!active && <div className="max-sm:ml-15 empty:hidden"><ModeSwitch totp={actor.totpEnabled} mode={m} state={s} ready={ready} owner={owner} /></div>}
              </li>
            );
          })}
        </ul>
        <p className="px-6 pb-6 text-[14px] text-muted">Ein Wechsel gilt nur für neue Zahlungen. Bestehende behalten Anbieter und Umgebung für immer.</p>
      </Card>
      <div className="grid gap-4">
        <Card title="Mollie-Schlüssel" flush>
          <Rows>
            <KeyRow which="TEST" title="Testschlüssel" k={s.test} locked={locked} />
            <KeyRow which="LIVE" title="Live-Schlüssel" k={s.live} locked={locked} />
          </Rows>
          <div className="grid gap-4 px-5 pb-5 sm:px-6 sm:pb-6">
            {locked
              ? <p className="note"><KeyRound aria-hidden /><span>Der Schlüssel kommt aus den Umgebungsvariablen des Servers und lässt sich nur dort ändern.</span></p>
              : <ProviderKeyForm />}
          </div>
        </Card>
        <Card title="Verbindung">
          {!s.healthy && <p className="note bad mb-4"><CircleAlert aria-hidden /><span>{s.error ?? 'Mollie antwortet nicht.'} Es wird nicht automatisch auf Demo umgeschaltet. Das entscheidest du links.</span></p>}
          <p className="mb-4 text-text-2">{s.mode === 'DEMO' ? 'Im Demo-Modus gibt es keine Verbindung nach außen.' : s.healthy ? `Mollie antwortet, zuletzt geprüft ${when((s.mode === 'LIVE' ? s.live : s.test).checkedAt)}.` : `Zuletzt geprüft ${when((s.mode === 'LIVE' ? s.live : s.test).checkedAt)}.`}{s.mode === 'LIVE' && s.live.approvedAt ? ` Live freigegeben am ${dateTime(s.live.approvedAt)}.` : ''}</p>
          {(s.test.configured || s.live.configured) && <ActionButton action={checkProvider}><RefreshCw className="ic" aria-hidden />Verbindung testen</ActionButton>}
        </Card>
      </div>
    </div>
  );
}

function KeyRow({ which, title, k, locked }: { which: 'TEST' | 'LIVE'; title: string; k: ProviderState['test']; locked: boolean }) {
  return (
    <Row tile={<Tile icon={KeyRound} tone={!k.configured ? 'none' : k.error ? 'danger' : ENV_INFO[which].tone} />} title={title}
      sub={<span className="whitespace-normal">{k.configured ? <>{which.toLowerCase()}_••••{k.last4}{k.error ? `, ${k.error}` : k.checkedAt ? `, geprüft ${when(k.checkedAt)}` : ''}</> : 'Nicht hinterlegt'}</span>}
      end={k.configured && !locked && (
        <Modal trigger={<Trash2 className="ic" aria-hidden />} triggerLabel={`${title} entfernen`} triggerClass="btn-icon btn-bare" title={`${title} entfernen?`} text="Neue Zahlungen laufen danach im Demo-Modus, falls dieser Schlüssel gerade benutzt wird. Bisherige Zahlungen bleiben unverändert.">
          <ActionForm action={removeProviderKey} fields={{ which }}><FormEnd submit="Schlüssel entfernen" danger /></ActionForm>
        </Modal>
      )} />
  );
}

function ModeSwitch({ mode, state, ready, owner, totp }: { totp: boolean; mode: Env; state: ProviderState; ready: boolean; owner: boolean }) {
  if (!ready) return <span className="text-[14px] text-muted">{mode === 'LIVE' ? 'Live-Schlüssel fehlt' : 'Testschlüssel fehlt'}</span>;
  if (mode === 'LIVE') {
    if (!owner) return <span className="text-[14px] text-muted">Gibt ein Owner frei</span>;
    if (!state.canActivateLive) return <span className="max-w-52 text-[14px] text-muted">{state.live.error ?? 'Erst die Verbindung prüfen'}</span>;
    return (
      <Modal trigger="Live freigeben" triggerClass="btn btn-main" title="Echte Zahlungen freigeben?">
        <ActionForm action={setMode} fields={{ mode }}>
          <p className="note bad"><CircleAlert aria-hidden /><span><b>Ab dann fließt echtes Geld.</b> Jede neue Zahlung über die Bezahlseite oder die API wird bei Mollie wirklich abgerechnet. Demo- und Testschlüssel deiner Projekte legen danach keine Live-Zahlungen an, dafür brauchst du Live-Schlüssel.</span></p>
          {totp ? <TextField label="Code aus deiner Authenticator-App" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="num" /> : <p className="text-[14.5px] text-muted">Dafür darf deine Anmeldung höchstens zehn Minuten alt sein. <a href="/auth/discord?ziel=/settings" className="textlink">Neu mit Discord anmelden</a></p>}
          <TextField label="Tippe LIVE zur Bestätigung" name="confirm" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          <FormEnd submit="Echte Zahlungen freigeben" danger cancel="Noch nicht" />
        </ActionForm>
      </Modal>
    );
  }
  const text = state.mode === 'LIVE' ? 'Danach werden keine echten Zahlungen mehr angelegt. Laufende echte Zahlungen werden weiter verarbeitet.' : mode === 'DEMO' ? 'Neue Zahlungen werden nur noch simuliert.' : 'Neue Zahlungen laufen über die Mollie-Testumgebung.';
  return <Modal trigger="Aktivieren" title={`${MODE[mode].title}-Modus aktivieren?`} text={text}><ActionForm action={setMode} fields={{ mode }}><FormEnd submit={`${MODE[mode].title} aktivieren`} /></ActionForm></Modal>;
}
