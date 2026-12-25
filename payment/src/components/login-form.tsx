'use client';
import Link from 'next/link';
import { startTransition, useActionState } from 'react';
import { CircleAlert } from 'lucide-react';
import { login } from '@/app/_actions/auth';
import { TextField, Submit, StateBridge } from './form';

export function LoginForm() {
  const [state, dispatch, pending] = useActionState(login, null);
  const totp = !!state?.info?.totp;
  return (
    <form
      action={dispatch} className="grid gap-4" noValidate
      onSubmit={(e) => { e.preventDefault(); if (pending) return; const data = new FormData(e.currentTarget); startTransition(() => dispatch(data)); }}
    >
      <StateBridge pending={pending} fields={state?.fields}>
        {/* Bleibt im Formular, damit der zweite Schritt E-Mail und Passwort noch einmal mitschickt. */}
        <div className={totp ? 'hidden' : 'grid gap-4'}>
          <TextField label="E-Mail" name="email" type="email" autoComplete="username" inputMode="email" autoFocus />
          <TextField label="Passwort" name="password" type="password" autoComplete="current-password" />
        </div>
        {totp && <TextField label="Code aus deiner Authenticator-App" name="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus className="num text-center !text-[22px] tracking-[0.3em]" />}
        {state?.message && <p role="alert" className="note bad"><CircleAlert aria-hidden /><span>{state.message}</span></p>}
        <Submit className="btn btn-main !min-h-[50px] w-full">{totp ? 'Code prüfen' : 'Anmelden'}</Submit>
        {!totp && <Link href="/passwort-vergessen" className="mx-auto inline-flex min-h-11 items-center text-[14.5px] font-medium text-muted hover:text-text">Passwort vergessen</Link>}
        {totp && <a href="/login" className="mx-auto inline-flex min-h-11 items-center text-[14.5px] font-medium text-muted hover:text-text">Mit anderem Konto anmelden</a>}
      </StateBridge>
    </form>
  );
}
