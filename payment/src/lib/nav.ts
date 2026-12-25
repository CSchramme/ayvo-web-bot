import type { AppPermission } from '@/server/permissions';
export type NavItem = { href: string; label: string; icon: string; permission?: AppPermission; group: string };
export const NAV: NavItem[] = [
  { href: '/', label: 'Übersicht', icon: 'overview', permission: 'overview.read', group: '' },
  { href: '/transactions', label: 'Transaktionen', icon: 'transactions', permission: 'payments.read', group: 'Geld' },
  { href: '/payments', label: 'Zahlungen', icon: 'payments', permission: 'payments.read', group: 'Geld' },
  { href: '/subscriptions', label: 'Abos', icon: 'subscriptions', permission: 'subscriptions.read', group: 'Geld' },
  { href: '/refunds', label: 'Rückerstattungen', icon: 'refunds', permission: 'refunds.read', group: 'Geld' },
  { href: '/customers', label: 'Kunden', icon: 'customers', permission: 'customers.read', group: 'Verkauf' },
  { href: '/products', label: 'Produkte', icon: 'products', permission: 'products.read', group: 'Verkauf' },
  { href: '/projects', label: 'Projekte', icon: 'projects', permission: 'projects.read', group: 'Verkauf' },
  { href: '/api-keys', label: 'API-Schlüssel', icon: 'apikeys', permission: 'apikeys.read', group: 'Technik' },
  { href: '/webhooks', label: 'Webhooks', icon: 'webhooks', permission: 'webhooks.read', group: 'Technik' },
  { href: '/developers', label: 'Entwickler', icon: 'developers', group: 'Technik' },
  { href: '/logs', label: 'Protokolle', icon: 'logs', permission: 'logs.read', group: 'Technik' },
  { href: '/monitoring', label: 'Monitoring', icon: 'monitoring', permission: 'monitoring.read', group: 'Technik' },
  { href: '/settings', label: 'Einstellungen', icon: 'settings', group: 'Technik' },
];
export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));
