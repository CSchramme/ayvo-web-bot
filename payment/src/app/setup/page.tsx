import { redirect } from 'next/navigation';
import { auth } from '@/server';
import { setup } from '@/app/_actions/auth';
import { AuthFrame } from '@/components/brand';
import { ActionForm, Submit, TextField } from '@/components/form';

export const metadata = { title: 'Einrichten' };
export default async function SetupPage() {
  if (await auth.isSetUp()) redirect('/login');
  return (
    <AuthFrame wide title="Ayvo Payment einrichten" text="Du legst das erste Konto an. Es bekommt die Rolle Owner und damit alle Rechte. Danach startet alles im Demo-Modus, ganz ohne Mollie.">
      <ActionForm action={setup}>
        <TextField label="Einrichtungscode" name="setupToken" type="password" autoComplete="off" hint={<>Steht als <code>SETUP_TOKEN</code> in den Umgebungsvariablen des Servers.</>} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Name" name="name" autoComplete="name" />
          <TextField label="E-Mail" name="email" type="email" autoComplete="username" />
        </div>
        <TextField label="Passwort" name="password" type="password" autoComplete="new-password" hint="Mindestens 12 Zeichen." />
        <label className="flex items-center justify-between gap-4 rounded-[18px] bg-raise px-4 py-3">
          <span><span className="block font-semibold">Mit Beispieldaten starten</span><span className="block text-[13.5px] text-muted">3 Projekte, 12 Kunden, 25 Zahlungen. Klar gekennzeichnet und jederzeit löschbar.</span></span>
          <input type="checkbox" name="demoData" defaultChecked className="switch" />
        </label>
        <Submit className="btn btn-main !min-h-[50px] w-full">Konto anlegen und starten</Submit>
      </ActionForm>
    </AuthFrame>
  );
}
