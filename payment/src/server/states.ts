import type { PaymentStatus } from './contract';

// Zustandsmaschine der Zahlungen. Bezahlt bleibt bezahlt. Aus einem beendeten Zustand geht es nur dann weiter, wenn doch noch Geld ankommt.
const NEXT: Record<PaymentStatus, PaymentStatus[]> = {
  CREATED: ['PENDING', 'AUTHORIZED', 'PAID', 'FAILED', 'CANCELED', 'EXPIRED'],
  PENDING: ['AUTHORIZED', 'PAID', 'FAILED', 'CANCELED', 'EXPIRED'],
  AUTHORIZED: ['PAID', 'FAILED', 'CANCELED', 'EXPIRED'],
  FAILED: ['PAID'],
  CANCELED: ['PAID'],
  EXPIRED: ['PAID'],
  PAID: [],
  PARTIALLY_REFUNDED: [],
  REFUNDED: [],
};
export const canMove = (from: PaymentStatus, to: PaymentStatus) => NEXT[from].includes(to);
export const OPEN: PaymentStatus[] = ['CREATED', 'PENDING', 'AUTHORIZED'];
export const SETTLED: PaymentStatus[] = ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'];
export const isOpen = (s: PaymentStatus) => OPEN.includes(s);
export const isSettled = (s: PaymentStatus) => SETTLED.includes(s);
/** Zustand einer bezahlten Zahlung nach ihren Rückerstattungen */
export const settledStatus = (amount: number, refunded: number): PaymentStatus => (refunded <= 0 ? 'PAID' : refunded < amount ? 'PARTIALLY_REFUNDED' : 'REFUNDED');
