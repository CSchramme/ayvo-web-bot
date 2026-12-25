import { redirect } from 'next/navigation';
import { auth } from '@/server';
import { AuthFrame, DocsLink } from '@/components/brand';
import { LoginForm } from '@/components/login-form';

export const metadata = { title: 'Anmelden' };
export default async function LoginPage() {
  if (!(await auth.isSetUp())) redirect('/setup');
  if (await auth.current()) redirect('/');
  return <AuthFrame title="Anmelden" foot={<>Du bindest Ayvo Payment in ein Projekt ein? Zur <DocsLink />.</>}><LoginForm /></AuthFrame>;
}
