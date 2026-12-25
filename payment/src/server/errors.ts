import type { AppErrorShape } from './contract';

/** Fehler mit deutscher Meldung, die angezeigt werden darf. Alles andere gilt als interner Fehler. */
export class AppError extends Error implements AppErrorShape {
  readonly name = 'AppError';
  constructor(readonly code: string, message: string, readonly status = 400, readonly fields?: Record<string, string>) { super(message); }
}
export const notFound = (what = 'Eintrag') => new AppError('not_found', `${what} nicht gefunden.`, 404);
export const forbidden = (m = 'Dafür fehlt dir das Recht.') => new AppError('forbidden', m, 403);
export const conflict = (code: string, m: string) => new AppError(code, m, 409);

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError || (typeof e === 'object' && e !== null && (e as { name?: string }).name === 'AppError' && 'status' in e);
}
/** Macht aus jedem Fehler etwas Anzeigbares, ohne Internes zu verraten. */
export function toAppError(e: unknown): AppErrorShape {
  if (isAppError(e)) return { code: e.code, message: e.message, status: e.status, ...(e.fields ? { fields: e.fields } : {}) };
  return { code: 'internal_error', message: 'Da ist etwas schiefgelaufen. Bitte versuche es noch einmal.', status: 500 };
}
