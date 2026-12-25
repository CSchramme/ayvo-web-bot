'use client';
import { startTransition, useActionState } from 'react';
import { CircleAlert } from 'lucide-react';
import { finishTotp } from '@/app/_actions/auth';
import { StateBridge, Submit, TextField } from './form';

/** Nach Discord: Code aus der Authenticator-App */
export function CodeForm() {
  const [state, dispatch, pending] = useActionState(finishTotp, null);
  return (
    <form action={dispatch} className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); if (pending) return; const data = new FormData(e.currentTarget); startTransition(() => dispatch(data)); }}>
      <StateBridge pending={pending} fields={state?.fields}>
        <TextField label="Code aus deiner Authenticator-App" name="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus className="num text-center !text-[22px] tracking-[0.3em]" />
        {state?.message && <p role="alert" className="note bad"><CircleAlert aria-hidden /><span>{state.message}</span></p>}
        <Submit className="btn btn-main !min-h-[50px] w-full">Code prüfen</Submit>
        <a href="/auth/discord" className="mx-auto inline-flex min-h-11 items-center text-[14.5px] font-medium text-muted hover:text-text">Mit anderem Konto anmelden</a>
      </StateBridge>
    </form>
  );
}
