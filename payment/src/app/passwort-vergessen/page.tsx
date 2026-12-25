import Link from 'next/link';
import { requestReset } from '@/app/_actions/auth';
import { AuthFrame } from '@/components/brand';
import { ActionForm, Submit, TextField } from '@/components/form';
import { mailReady } from '@/server/mail';

export const metadata = { title: 'Passwort vergessen' };
export const dynamic = 'force-dynamic';
export default function ForgotPage() {
  if (!mailReady()) return (
    <AuthFrame title="Passwort vergessen" text="Auf diesem Server ist noch kein E-Mail-Versand eingerichtet, deshalb können wir keinen Link schicken." foot={<Link href="/login" className="textlink">Zurück zur Anmeldung</Link>}>
      <p className="text-text-2">Wer Zugriff auf den Server hat, erzeugt dir den Link mit diesem Befehl:</p>
      <code className="codeline mt-3">node scripts/reset-password.mjs deine@adresse.de</code>
    </AuthFrame>
  );
  return (
    <AuthFrame title="Passwort vergessen" text="Du bekommst einen Link, mit dem du ein neues Passwort setzt." foot={<Link href="/login" className="textlink">Zurück zur Anmeldung</Link>}>
      <ActionForm action={requestReset} inlineSuccess>
        <TextField label="E-Mail" name="email" type="email" autoComplete="username" autoFocus />
        <Submit className="btn btn-main !min-h-[50px] w-full">Link schicken</Submit>
      </ActionForm>
    </AuthFrame>
  );
}
