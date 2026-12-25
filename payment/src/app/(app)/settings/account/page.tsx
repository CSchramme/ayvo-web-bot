import { auth } from '@/server';
import { ROLE_LABELS } from '@/server/permissions';
import { TotpOff, TotpSetup } from '@/components/totp';
import { Card, Facts, Pill } from '@/components/ui';

export const metadata = { title: 'Mein Konto' };
export default async function AccountPage() {
  const actor = await auth.require();
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="grid gap-4">
        <Card title="Profil"><Facts items={[['Name', actor.name], ['Discord-ID', actor.discordId], ['Rolle', ROLE_LABELS[actor.role]], ['Projekte', actor.projectIds === null ? 'Alle' : String(actor.projectIds.length)]]} /></Card>
        <Card title="Zwei-Faktor-Anmeldung" action={<Pill tone={actor.totpEnabled ? 'green' : 'yellow'}>{actor.totpEnabled ? 'An' : 'Aus'}</Pill>}>
          <p className="mb-4 text-muted">{actor.totpEnabled ? 'Beim Anmelden fragen wir zusätzlich nach einem Code aus deiner App.' : 'Schützt dein Konto auch dann, wenn jemand in dein Discord-Konto kommt. Du brauchst eine Authenticator-App.'}</p>
          {actor.totpEnabled ? <TotpOff /> : <TotpSetup />}
        </Card>
      </div>
    </div>
  );
}
