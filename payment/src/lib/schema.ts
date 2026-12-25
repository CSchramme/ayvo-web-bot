import 'server-only';
import { z } from 'zod';
import { AppError } from '@/server';
import { parseMoney, CURRENCIES } from './money';
import { safeUrl } from './format';

export const id = z.string().min(1).max(120);
export const must = (max: number, message: string) => z.string().min(1, message).max(max, `Höchstens ${max} Zeichen.`);
export const text = (max: number) => z.string().max(max, `Höchstens ${max} Zeichen.`).optional();
export const email = z.string().toLowerCase().pipe(z.email('Gib eine gültige E-Mail-Adresse ein.'));
export const emailOpt = z.string().toLowerCase().refine((v) => !v || z.email().safeParse(v).success, 'Gib eine gültige E-Mail-Adresse ein.').optional();
export const url = (message: string) => z.string().min(1, message).max(2000).refine((v) => !!safeUrl(v), 'Die Adresse muss mit http:// oder https:// beginnen.');
export const urlOpt = z.string().max(2000).refine((v) => !v || !!safeUrl(v), 'Die Adresse muss mit http:// oder https:// beginnen.').optional();
export const currency = z.enum(CURRENCIES, 'Wähl eine Währung.');
export const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Farbe als #RRGGBB angeben.');
export const cents = (amount: string, cur: string, field = 'amount') => {
  const v = parseMoney(amount, cur);
  if (v === null) throw new AppError('invalid_amount', 'Prüf die markierten Felder.', 422, { [field]: 'Gib einen Betrag wie 4,99 ein.' });
  if (v <= 0) throw new AppError('invalid_amount', 'Prüf die markierten Felder.', 422, { [field]: 'Der Betrag muss größer als 0 sein.' });
  return v;
};
/** Leere Felder weglassen (beim Anlegen) */
export const filled = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined)) as T;
