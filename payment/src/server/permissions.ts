// Rechte der Rollen. Support liest nur, Developer sieht zusätzlich Schlüssel, Webhooks und Logs, Live schaltet nur der Owner frei.
export const APP_PERMISSIONS = ['overview.read', 'payments.read', 'payments.write', 'refunds.read', 'refunds.create', 'customers.read', 'customers.write', 'subscriptions.read', 'subscriptions.write', 'products.read', 'products.write', 'projects.read', 'projects.write', 'apikeys.read', 'apikeys.write', 'webhooks.read', 'webhooks.write', 'logs.read', 'monitoring.read', 'audit.read', 'users.manage', 'provider.manage', 'provider.live', 'demo.manage'] as const;
export type AppPermission = (typeof APP_PERMISSIONS)[number];
const read = APP_PERMISSIONS.filter((p) => p.endsWith('.read') && p !== 'audit.read' && p !== 'apikeys.read' && p !== 'webhooks.read');
export const ROLE_PERMISSIONS: Record<'owner' | 'admin' | 'developer' | 'support', AppPermission[]> = {
  owner: [...APP_PERMISSIONS],
  admin: APP_PERMISSIONS.filter((p) => p !== 'provider.live'),
  developer: [...read, 'apikeys.read', 'apikeys.write', 'webhooks.read', 'webhooks.write', 'payments.write', 'products.write'],
  support: read.filter((p) => p !== 'logs.read' && p !== 'monitoring.read'),
};
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', developer: 'Developer', support: 'Support' } as const;
/** Rechte eines API-Schlüssels */
export const API_SCOPES = ['payments:read', 'payments:write', 'refunds:write', 'customers:read', 'customers:write', 'subscriptions:read', 'subscriptions:write', 'projects:read', 'webhooks:write'] as const;
export const WEBHOOK_EVENTS = ['payment.created', 'payment.pending', 'payment.paid', 'payment.failed', 'payment.canceled', 'payment.expired', 'payment.refunded', 'subscription.created', 'subscription.updated', 'subscription.canceled'] as const;
