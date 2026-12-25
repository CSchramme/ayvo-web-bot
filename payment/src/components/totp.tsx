'use client';
import { useActionState } from 'react';
import { disableTotp, enableTotp, startTotp } from '@/app/_actions/auth';
import { CopyButton } from './copy';
import { ActionForm, FormEnd, Submit, TextField, useCsrf } from './form';
import { Modal } from './modal';

export function TotpSetup() {
  const [state, dispatch, pending] = useActionState(startTotp, null);
  const csrf = useCsrf();
  const secret = state?.ok ? state.info?.secret : undefined;
  if (!secret) return (
    <form action={dispatch} className="grid gap-3">
      <input type="hidden" name="csrf" value={csrf} />
      {state && !state.ok && <p role="alert" className="note bad"><span>{state.message}</span></p>}
      <div><button className="btn btn-main" disabled={pending}>Einrichten</button></div>
    </form>
  );
  return (
    <div className="grid gap-4">
      <ol className="grid list-decimal gap-1 pl-5 text-text-2"><li>Öffne deine Authenticator-App und wähl „Schlüssel eingeben“.</li><li>Trag den Schlüssel ein, Art: zeitbasiert.</li><li>Gib den Code ein, den die App anzeigt.</li></ol>
      <div className="grid gap-2"><span className="font-semibold">Geheimer Schlüssel</span><code className="codeline text-[16px] tracking-[0.08em]">{secret.replace(/(.{4})/g, '$1 ').trim()}</code>
        <div className="flex flex-wrap gap-2"><CopyButton value={secret} label="Schlüssel kopieren" />{state?.info?.uri && <a className="btn sm:hidden" href={state.info.uri}>In App öffnen</a>}</div></div>
      {state?.info?.uri && <details><summary className="inline-flex min-h-11 items-center text-[14.5px] font-medium text-text-2">Als otpauth-Adresse, zum Beispiel für einen Passwortmanager</summary><code className="codeline">{state.info.uri}</code><div className="mt-2"><CopyButton value={state.info.uri} label="Adresse kopieren" /></div></details>}
      <ActionForm action={enableTotp}><TextField label="Code aus der App" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus className="num" /><div><Submit>Einschalten</Submit></div></ActionForm>
    </div>
  );
}
export function TotpOff() {
  return <Modal trigger="Ausschalten" triggerClass="btn btn-danger" title="Zwei-Faktor-Anmeldung ausschalten?" text="Danach reicht dein Discord-Konto allein für die Anmeldung."><ActionForm action={disableTotp}><TextField label="Code aus der App" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="num" /><FormEnd submit="Ausschalten" danger /></ActionForm></Modal>;
}
