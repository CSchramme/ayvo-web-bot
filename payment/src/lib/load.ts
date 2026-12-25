import 'server-only';
import { notFound } from 'next/navigation';
import { isAppError } from '@/server';
/** Fehlende oder fremde Einträge werden zur „Nicht gefunden“-Seite */
export async function load<T>(work: Promise<T>): Promise<T> {
  try { return await work; } catch (e) {
    if (isAppError(e) && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
}
