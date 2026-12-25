import { auth } from '@/server';
import { SettingsTabs } from '@/components/settings-tabs';
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const actor = await auth.require();
  const can = (p: (typeof actor.permissions)[number]) => actor.permissions.includes(p);
  const tabs = [
    can('provider.manage') && { href: '/settings', label: 'Zahlungsanbieter' },
    can('users.manage') && { href: '/settings/people', label: 'Personen und Rollen' },
    { href: '/settings/account', label: 'Mein Konto' },
    can('demo.manage') && { href: '/settings/demo', label: 'Demo-Daten' },
  ].filter((t) => t !== false);
  return <div className="grid gap-4">{tabs.length > 1 && <SettingsTabs items={tabs} />}{children}</div>;
}
