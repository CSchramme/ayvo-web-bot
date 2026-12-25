import { PAYMENT_METHODS } from '@/server/methods';
import type { PaymentStatus } from '@/server/contract';
import { PAYMENT_STATUS } from './format';
export const SORTS = [{ value: 'createdAt-asc', label: 'Älteste zuerst' }, { value: 'amountMinor-desc', label: 'Höchster Betrag' }, { value: 'amountMinor-asc', label: 'Kleinster Betrag' }];
export const METHOD_OPTIONS = PAYMENT_METHODS.map((m) => ({ value: m.id, label: m.label }));
export const statusFilter = (v?: string): PaymentStatus[] | undefined => { const list = (v ?? '').split(',').filter((s): s is PaymentStatus => s in PAYMENT_STATUS); return list.length ? list : undefined; };
export const OPEN_STATUS: PaymentStatus[] = ['CREATED', 'PENDING', 'AUTHORIZED'];
