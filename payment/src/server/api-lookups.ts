import type { ApiContext } from './api';
import { db } from './db';
import { notFound } from './errors';

// Suche immer mit Projekt UND Umgebung des Schlüssels. Fremdes sieht aus wie nicht vorhanden.
const at = (c: ApiContext) => ({ id: c.params.id!, projectId: c.project.id, environment: c.environment });
export async function ownPayment(c: ApiContext) { const p = await db.payment.findFirst({ where: at(c) }); if (!p) throw notFound('Zahlung'); return p; }
export async function ownCustomer(c: ApiContext) { const p = await db.customer.findFirst({ where: { ...at(c), deletedAt: null } }); if (!p) throw notFound('Kunde'); return p; }
export async function ownSubscription(c: ApiContext) { const p = await db.subscription.findFirst({ where: at(c) }); if (!p) throw notFound('Abo'); return p; }
