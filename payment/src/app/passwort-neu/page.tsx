import Link from 'next/link';
import { resetPassword } from '@/app/_actions/auth';
import { AuthFrame } from '@/components/brand';
import { ActionForm, Submit, TextField } from '@/components/form';
import { readSearch, type Search } from '@/lib/query';

export const metadata = { title: 'Neues Passwort', referrer: 'no-referrer' as const };
export default async function ResetPage({ searchParams }: { searchParams: Search }) {
  const { token } = await readSearch(searchParams);
  if (!token) return <AuthFrame title="Der Link ist unvollständig" text="Öffne den Link aus der E-Mail noch einmal oder fordere einen neuen an."><Link href="/passwort-vergessen" className="btn btn-main w-full">Neuen Link anfordern</Link></AuthFrame>;
  return (
    <AuthFrame title="Neues Passwort" text="Danach wirst du auf allen Geräten abgemeldet." foot={<Link href="/passwort-vergessen" className="textlink">Neuen Link anfordern</Link>}>
      <ActionForm action={resetPassword} fields={{ token }}>
        <TextField label="Neues Passwort" name="password" type="password" autoComplete="new-password" hint="Mindestens 12 Zeichen." autoFocus />
        <TextField label="Noch einmal" name="repeat" type="password" autoComplete="new-password" />
        <Submit className="btn btn-main !min-h-[50px] w-full">Passwort speichern</Submit>
      </ActionForm>
    </AuthFrame>
  );
}
