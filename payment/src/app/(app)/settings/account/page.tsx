import { auth } from '@/server';
import { ROLE_LABELS } from '@/server/permissions';
import { changePassword } from '@/app/_actions/auth';
import { ActionForm, Submit, TextField } from '@/components/form';
import { TotpOff, TotpSetup } from '@/components/totp';
import { Card, Facts, Pill } from '@/components/ui';

export const metadata = { title: 'Mein Konto' };
export default async function AccountPage() {
  const actor = await auth.require();
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="grid gap-4">
        <Card title="Profil"><Facts items={[['Name', actor.name], ['E-Mail', actor.email], ['Rolle', ROLE_LABELS[actor.role]], ['Projekte', actor.projectIds === null ? 'Alle' : String(actor.projectIds.length)]]} /></Card>
        <Card title="Zwei-Faktor-Anmeldung" action={<Pill tone={actor.totpEnabled ? 'green' : 'yellow'}>{actor.totpEnabled ? 'An' : 'Aus'}</Pill>}>
          <p className="mb-4 text-muted">{actor.totpEnabled ? 'Beim Anmelden fragen wir zusätzlich nach einem Code aus deiner App.' : 'Schützt dein Konto auch dann, wenn jemand dein Passwort kennt. Du brauchst eine Authenticator-App.'}</p>
          {actor.totpEnabled ? <TotpOff /> : <TotpSetup />}
        </Card>
      </div>
      <Card title="Passwort ändern">
        <ActionForm action={changePassword} resetOnDone>
          <TextField label="Jetziges Passwort" name="current" type="password" autoComplete="current-password" />
          <TextField label="Neues Passwort" name="next" type="password" autoComplete="new-password" hint="Mindestens 12 Zeichen." />
          <TextField label="Neues Passwort noch einmal" name="repeat" type="password" autoComplete="new-password" />
          <div className="flex justify-end"><Submit>Passwort ändern</Submit></div>
        </ActionForm>
      </Card>
    </div>
  );
}
