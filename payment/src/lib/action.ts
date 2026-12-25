import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { z } from 'zod';
import { auth, isAppError } from '@/server';
import type { Actor } from '@/server/contract';
import type { AppPermission } from '@/server/permissions';
import { parseMoney } from './money';
import type { ActionState } from './action-state';

type Done = { message?: string; goto?: string; secret?: { label: string; value: string; hint: string }; info?: Record<string, string> } | void;

/** Fehler der Dienste tragen code + message (deutsch). Alles andere bleibt im Serverprotokoll. */
export function failure(error: unknown): NonNullable<ActionState> {
  unstable_rethrow(error);
  if (isAppError(error)) return { ok: false, message: error.message, fields: error.fields, at: Date.now() };
  console.error('[ui] Unerwarteter Fehler', error);
  return { ok: false, message: 'Das hat nicht geklappt. Versuch es gleich noch einmal.', at: Date.now() };
}
/** FormData → Objekt. Namen mit [] werden immer zu Listen. */
export function formObject(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith('$ACTION') || key === 'csrf') continue;
    if (key.endsWith('[]')) out[key.slice(0, -2)] = form.getAll(key).map(String);
    else out[key] = String(form.get(key) ?? '').trim();
  }
  return out;
}
export function parse<S extends z.ZodType>(schema: S, form: FormData): { ok: true; data: z.output<S> } | { ok: false; state: NonNullable<ActionState> } {
  const raw = formObject(form);
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[String(issue.path[0] ?? '')] ??= issue.message;
  // Der Betrag wird erst später umgerechnet, soll aber zusammen mit den anderen Feldern auffallen.
  if (typeof raw.amount === 'string' && parseMoney(raw.amount, String(raw.currency ?? 'EUR')) === null) fields.amount ??= 'Gib einen Betrag wie 4,99 ein.';
  return { ok: false, state: { ok: false, message: 'Prüf die markierten Felder.', fields, at: Date.now() } };
}
/** Gemeinsamer Weg jeder schreibenden Aktion: Sitzung, CSRF und Recht, dann Prüfung, dann Dienst. */
export async function run<S extends z.ZodType>(form: FormData, permission: AppPermission | undefined, schema: S, fn: (actor: Actor, data: z.output<S>) => Promise<Done>): Promise<ActionState> {
  let allowed = false;
  try {
    const actor = await auth.requireAction(String(form.get('csrf') ?? ''), permission);
    allowed = true;
    const parsed = parse(schema, form);
    if (!parsed.ok) return parsed.state;
    const done = await fn(actor, parsed.data);
    // Wer weitergeleitet wird, lädt ohnehin frisch. Sonst blitzt nach dem Löschen kurz „Nicht gefunden“ auf.
    if (!done?.goto) revalidatePath('/', 'layout');
    return { ok: true, at: Date.now(), ...(done ?? {}) };
  } catch (error) {
    // Auch nach einem Fehler neu laden: der Dienst kann etwas festgehalten haben (z.B. eine gescheiterte Prüfung).
    if (allowed && isAppError(error)) revalidatePath('/', 'layout');
    return failure(error);
  }
}
