// Vertrag zwischen Kern (src/server) und Oberfläche (src/app, src/components).
// Der Kern exportiert aus "@/server" genau diese Dienste. Die Oberfläche spricht nie direkt mit Prisma oder Mollie.
// Alle Rückgaben sind serialisierbar (ISO-Zeiten als string, Beträge in Cent als number), nie mit Geheimnissen.
import type { AppPermission } from './permissions';

export type Env = 'DEMO' | 'TEST' | 'LIVE';
export type PaymentStatus = 'CREATED' | 'PENDING' | 'AUTHORIZED' | 'PAID' | 'FAILED' | 'CANCELED' | 'EXPIRED' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'COMPLETED';
export type RoleKey = 'owner' | 'admin' | 'developer' | 'support';

/** Angemeldete Person. projectIds null = alle Projekte (Owner, Admin). */
export type Actor = { id: string; name: string; email: string; role: RoleKey; permissions: AppPermission[]; projectIds: string[] | null; totpEnabled: boolean; csrfToken: string };
/** Fehler für die Oberfläche. message ist deutsch und darf angezeigt werden. */
export type AppErrorShape = { code: string; message: string; status: number; fields?: Record<string, string> };
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type ListQuery = { page?: number; pageSize?: number; q?: string; projectId?: string; sort?: string; dir?: 'asc' | 'desc'; from?: string; to?: string };
export type Ref = { id: string; name: string };

export type PaymentRow = { id: string; environment: Env; provider: 'DEMO' | 'MOLLIE'; providerPaymentId: string | null; project: Ref; customer: { id: string; name: string | null; email: string } | null; description: string; orderId: string | null; amountMinor: number; refundedMinor: number; currency: string; method: string | null; status: PaymentStatus; isDemoData: boolean; createdAt: string; paidAt: string | null };
export type PaymentDetail = PaymentRow & { product: Ref | null; subscriptionId: string | null; failureReason: string | null; returnUrl: string | null; checkoutUrl: string | null; metadata: Record<string, unknown> | null; expiresAt: string | null; events: { id: string; type: string; status: PaymentStatus; message: string | null; createdAt: string }[]; refunds: RefundRow[]; canRefund: boolean; canCancel: boolean };
export type RefundRow = { id: string; paymentId: string; environment: Env; project: Ref; amountMinor: number; currency: string; reason: string | null; status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; createdBy: string | null; createdAt: string };
export type CustomerRow = { id: string; environment: Env; project: Ref; email: string; name: string | null; phone: string | null; company: string | null; paymentCount: number; paidMinor: number; currency: string; deleted: boolean; createdAt: string };
export type SubscriptionRow = { id: string; environment: Env; project: Ref; customer: { id: string; name: string | null; email: string }; product: Ref | null; description: string; amountMinor: number; currency: string; interval: string; status: SubscriptionStatus; failedPayments: number; nextPaymentAt: string | null; createdAt: string; canceledAt: string | null };
export type ProductRow = { id: string; project: Ref; name: string; description: string; type: 'ONE_TIME' | 'RECURRING'; amountMinor: number; currency: string; interval: string | null; active: boolean; paymentCount: number; createdAt: string };
export type ProjectRow = { id: string; slug: string; name: string; description: string; websiteUrl: string | null; supportEmail: string | null; logoUrl: string | null; primaryColor: string; accentColor: string; successUrl: string | null; cancelUrl: string | null; allowedMethods: string[]; active: boolean; isDemoData: boolean; stats: { paidMinor: number; payments: number; customers: number; apiKeys: number }; createdAt: string };
export type ApiKeyRow = { id: string; project: Ref; name: string; display: string /* ayvo_demo_a1b2…wxyz */; environment: Env; permissions: string[]; active: boolean; lastUsedAt: string | null; expiresAt: string | null; createdAt: string };
export type WebhookRow = { id: string; project: Ref; environment: Env; url: string; events: string[]; active: boolean; lastDelivery: { status: string; at: string } | null; createdAt: string };
export type DeliveryRow = { id: string; endpointId: string; url: string; project: Ref; eventId: string; eventType: string; status: 'PENDING' | 'DELIVERED' | 'RETRYING' | 'FAILED'; attempts: number; responseStatus: number | null; responseMs: number | null; error: string | null; nextAttemptAt: string | null; createdAt: string; payload: unknown };
export type RequestLogRow = { id: string; project: Ref | null; keyDisplay: string | null; environment: Env | null; method: string; path: string; status: number; durationMs: number; errorCode: string | null; createdAt: string };
export type AuditRow = { id: string; user: string | null; action: string; target: string | null; details: unknown; createdAt: string };
export type UserRow = { id: string; name: string; email: string; role: RoleKey; active: boolean; totpEnabled: boolean; projectIds: string[]; lastLoginAt: string | null; createdAt: string };
export type NotificationRow = { id: string; kind: 'info' | 'success' | 'warning' | 'error'; title: string; body: string; href: string | null; read: boolean; createdAt: string };

/** Zustand des Anbieters. Schlüssel nur als letzte vier Zeichen. */
export type ProviderState = { mode: Env; healthy: boolean; error: string | null; test: { configured: boolean; last4: string | null; checkedAt: string | null; error: string | null }; live: { configured: boolean; last4: string | null; checkedAt: string | null; error: string | null; approvedAt: string | null }; canActivateLive: boolean; source: 'env' | 'dashboard' | 'none' };
export type Overview = { environment: Env; range: { from: string; to: string }; currency: string; revenueMinor: number; previousRevenueMinor: number; refundedMinor: number; payments: number; paid: number; failed: number; open: number; successRate: number | null; averageMinor: number; activeSubscriptions: number; customers: number; series: { date: string; revenueMinor: number; count: number }[]; byProject: { project: Ref; revenueMinor: number; count: number }[]; byMethod: { method: string; revenueMinor: number; count: number }[]; latest: PaymentRow[] };
export type HealthState = { api: Check; database: Check; provider: Check & { mode: Env }; webhooks: Check & { pending: number; failed24h: number }; jobs: Check & { lastRunAt: string | null }; latencyMs: { p50: number; p95: number } | null; requests24h: number; errors24h: number; events: { at: string; level: 'info' | 'warn' | 'error'; text: string }[] };
export type Check = { state: 'ok' | 'warn' | 'down' | 'off'; detail: string };

export type CheckoutSession = { token: string; paymentId: string; environment: Env; provider: 'DEMO' | 'MOLLIE'; status: PaymentStatus; description: string; amountMinor: number; refundedMinor: number; currency: string; methods: { id: string; label: string }[]; customer: { name: string | null; email: string } | null; project: { name: string; description: string; logoUrl: string | null; primaryColor: string; accentColor: string; supportEmail: string | null; websiteUrl: string | null }; returnUrl: string | null; cancelUrl: string | null; providerCheckoutUrl: string | null; expiresAt: string | null };
export type DemoOutcome = 'paid' | 'failed' | 'canceled' | 'pending' | 'paid_later' | 'expired';

export interface AuthService {
  /** false, solange es noch keinen Benutzer gibt (dann /setup zeigen) */
  isSetUp(): Promise<boolean>;
  /** legt den ersten Owner an; nur solange isSetUp() false ist; setupToken aus SETUP_TOKEN */
  setup(input: { setupToken: string; name: string; email: string; password: string; demoData: boolean }): Promise<void>;
  /** setzt das Sitzungs-Cookie. needsTotp: noch einmal mit totp aufrufen */
  login(input: { email: string; password: string; totp?: string }): Promise<{ ok: true } | { ok: false; needsTotp: true }>;
  logout(): Promise<void>;
  /** aktuelle Person oder null (liest das Cookie) */
  current(): Promise<Actor | null>;
  /** wirft bzw. leitet nach /login, prüft das Recht */
  require(permission?: AppPermission): Promise<Actor>;
  /** in jeder Server Action: Sitzung, Origin, CSRF-Token (Feld "csrf") und Recht */
  requireAction(csrf: string, permission?: AppPermission): Promise<Actor>;
  requestPasswordReset(email: string): Promise<void>; // verrät nie, ob es das Konto gibt
  resetPassword(input: { token: string; password: string }): Promise<void>;
  changePassword(a: Actor, input: { current: string; next: string }): Promise<void>;
  startTotp(a: Actor): Promise<{ secret: string; uri: string }>;
  enableTotp(a: Actor, code: string): Promise<void>;
  disableTotp(a: Actor, password: string): Promise<void>;
}
export interface Services {
  auth: AuthService;
  users: { list(a: Actor): Promise<UserRow[]>; create(a: Actor, i: { name: string; email: string; role: RoleKey; password: string; projectIds: string[] }): Promise<UserRow>; update(a: Actor, id: string, i: { name?: string; role?: RoleKey; active?: boolean; projectIds?: string[] }): Promise<UserRow>; remove(a: Actor, id: string): Promise<void> };
  /** env der Ansicht: ohne Angabe der aktive Modus. Daten verschiedener Umgebungen werden nie gemischt. */
  overview: { get(a: Actor, i: { env: Env; from: string; to: string; projectId?: string }): Promise<Overview> };
  payments: {
    list(a: Actor, env: Env, q: ListQuery & { status?: PaymentStatus[]; method?: string; customerId?: string }): Promise<Page<PaymentRow>>;
    get(a: Actor, id: string): Promise<PaymentDetail>;
    create(a: Actor, i: { projectId: string; productId?: string; amountMinor?: number; currency?: string; description?: string; orderId?: string; customer?: { email: string; name?: string }; returnUrl?: string }): Promise<PaymentDetail>;
    cancel(a: Actor, id: string): Promise<PaymentDetail>;
    refresh(a: Actor, id: string): Promise<PaymentDetail>; // Status beim Anbieter nachfragen
    csv(a: Actor, env: Env, q: ListQuery & { status?: PaymentStatus[] }): Promise<string>;
  };
  refunds: { list(a: Actor, env: Env, q: ListQuery): Promise<Page<RefundRow>>; create(a: Actor, i: { paymentId: string; amountMinor?: number; reason?: string; idempotencyKey: string }): Promise<RefundRow> };
  customers: { list(a: Actor, env: Env, q: ListQuery): Promise<Page<CustomerRow>>; get(a: Actor, id: string): Promise<CustomerRow & { payments: PaymentRow[]; subscriptions: SubscriptionRow[] }>; create(a: Actor, i: { projectId: string; email: string; name?: string; phone?: string; company?: string }): Promise<CustomerRow>; update(a: Actor, id: string, i: { email?: string; name?: string; phone?: string; company?: string }): Promise<CustomerRow>; erase(a: Actor, id: string): Promise<void> };
  subscriptions: { list(a: Actor, env: Env, q: ListQuery & { status?: SubscriptionStatus }): Promise<Page<SubscriptionRow>>; get(a: Actor, id: string): Promise<SubscriptionRow & { payments: PaymentRow[] }>; create(a: Actor, i: { projectId: string; customerId: string; productId?: string; amountMinor?: number; currency?: string; description?: string; interval?: string }): Promise<{ subscription: SubscriptionRow; checkoutUrl: string | null }>; cancel(a: Actor, id: string): Promise<SubscriptionRow>; /** nur DEMO */ simulateRenewal(a: Actor, id: string, outcome: 'paid' | 'failed'): Promise<SubscriptionRow> };
  products: { list(a: Actor, q: ListQuery): Promise<Page<ProductRow>>; create(a: Actor, i: ProductInput): Promise<ProductRow>; update(a: Actor, id: string, i: Partial<ProductInput> & { active?: boolean }): Promise<ProductRow>; remove(a: Actor, id: string): Promise<void> };
  projects: { list(a: Actor, env: Env): Promise<ProjectRow[]>; get(a: Actor, id: string, env: Env): Promise<ProjectRow>; create(a: Actor, i: ProjectInput): Promise<ProjectRow>; update(a: Actor, id: string, i: Partial<ProjectInput> & { active?: boolean }): Promise<ProjectRow>; remove(a: Actor, id: string): Promise<void> };
  apiKeys: { list(a: Actor, projectId?: string): Promise<ApiKeyRow[]>; /** secret wird genau einmal zurückgegeben */ create(a: Actor, i: { projectId: string; name: string; environment: Env; permissions: string[]; expiresAt?: string }): Promise<{ key: ApiKeyRow; secret: string }>; rotate(a: Actor, id: string): Promise<{ key: ApiKeyRow; secret: string }>; setActive(a: Actor, id: string, active: boolean): Promise<ApiKeyRow>; remove(a: Actor, id: string): Promise<void> };
  webhooks: { list(a: Actor, env: Env): Promise<WebhookRow[]>; create(a: Actor, i: { projectId: string; environment: Env; url: string; events: string[] }): Promise<{ webhook: WebhookRow; secret: string }>; update(a: Actor, id: string, i: { url?: string; events?: string[]; active?: boolean }): Promise<WebhookRow>; rotateSecret(a: Actor, id: string): Promise<{ secret: string }>; remove(a: Actor, id: string): Promise<void>; sendTest(a: Actor, id: string): Promise<DeliveryRow>; deliveries(a: Actor, env: Env, q: ListQuery & { status?: string; endpointId?: string }): Promise<Page<DeliveryRow>>; retry(a: Actor, deliveryId: string): Promise<DeliveryRow> };
  provider: { state(): Promise<ProviderState>; saveKey(a: Actor, key: string): Promise<ProviderState> /* erkennt test_/live_, prüft Verbindung */; removeKey(a: Actor, which: 'TEST' | 'LIVE'): Promise<ProviderState>; check(a: Actor): Promise<ProviderState>; /** LIVE braucht Owner, Passwort und confirm "LIVE" */ setMode(a: Actor, i: { mode: Env; password?: string; confirm?: string }): Promise<ProviderState> };
  logs: { requests(a: Actor, q: ListQuery & { env?: Env; status?: 'ok' | 'error' }): Promise<Page<RequestLogRow>>; audit(a: Actor, q: ListQuery): Promise<Page<AuditRow>> };
  monitoring: { state(): Promise<HealthState> };
  notifications: { list(a: Actor): Promise<{ unread: number; items: NotificationRow[] }>; markRead(a: Actor, id?: string): Promise<void> };
  search: { all(a: Actor, env: Env, q: string): Promise<{ type: 'payment' | 'customer' | 'project' | 'subscription' | 'product'; id: string; title: string; subtitle: string; href: string }[]> };
  demo: { seeded(): Promise<boolean>; seed(a: Actor): Promise<void>; reset(a: Actor): Promise<void> };
  checkout: { get(token: string): Promise<CheckoutSession | null>; /** nur Provider DEMO, serverseitig geprüft */ simulate(token: string, i: { method: string; outcome: DemoOutcome; customer?: { name?: string; email?: string } }): Promise<CheckoutSession>; /** Provider MOLLIE: Zahlung beim Anbieter anlegen bzw. Adresse holen */ start(token: string, i: { method?: string }): Promise<{ redirectUrl: string }>; cancel(token: string): Promise<CheckoutSession> };
}
export type ProductInput = { projectId: string; name: string; description?: string; type: 'ONE_TIME' | 'RECURRING'; amountMinor: number; currency: string; interval?: string };
export type ProjectInput = { name: string; description?: string; websiteUrl?: string; supportEmail?: string; logoUrl?: string; primaryColor?: string; accentColor?: string; successUrl?: string; cancelUrl?: string; allowedMethods?: string[] };
