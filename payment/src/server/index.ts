// Eingang für die Oberfläche. Nur auf dem Server benutzen.
import type { Services } from './contract';
import { auth, users } from './services/auth';
import { apiKeys, products, projects, webhooks } from './services/catalog';
import { checkout } from './services/checkout';
import { customers, subscriptions } from './services/customers';
import { demo } from './services/demo';
import { payments, refunds } from './services/payments';
import { provider } from './services/provider';
import { logs, monitoring, notifications, overview, search } from './services/system';

export { auth, users, overview, payments, refunds, customers, subscriptions, products, projects, apiKeys, webhooks, provider, logs, monitoring, notifications, search, demo, checkout };
/** Prüft beim Bauen, dass kein Dienst aus dem Vertrag fehlt */
export const services: Services = { auth, users, overview, payments, refunds, customers, subscriptions, products, projects, apiKeys, webhooks, provider, logs, monitoring, notifications, search, demo, checkout };
export { AppError, isAppError, toAppError } from './errors';
export { PAYMENT_METHODS, methodLabel } from './methods';
export { CURRENCIES } from './money';
export type * from './contract';
