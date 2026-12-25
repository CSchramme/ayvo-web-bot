'use client';
import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CircleAlert, Eye, EyeOff, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { ActionState, FormAction } from '@/lib/action-state';
import { cx } from '@/lib/cx';
import { CopyButton } from './copy';
import { useModal } from './modal';
import { useToast } from './toast';

const Csrf = createContext('');
export const CsrfProvider = ({ token, children }: { token: string; children: React.ReactNode }) => <Csrf.Provider value={token}>{children}</Csrf.Provider>;
export const useCsrf = () => useContext(Csrf);

const FormCtx = createContext<{ pending: boolean; fields: Record<string, string> }>({ pending: false, fields: {} });
export const useFormState = () => useContext(FormCtx);

/**
 * Meldung und Weiterleitung laufen in der Aktion selbst, nicht in einem Effekt:
 * Nach dem Neuladen gibt es das auslösende Formular oft nicht mehr (Abo gekündigt, Projekt gelöscht).
 */
function useServerAction(action: FormAction, quiet: 'all' | 'errors' | 'none' = 'none') {
  const toast = useToast();
  const router = useRouter();
  return useActionState(async (previous: ActionState, form: FormData) => {
    const next = await action(previous, form);
    if (next?.message && !next.secret && quiet !== 'all' && (next.ok || quiet === 'none')) toast(next.message, !next.ok);
    if (next?.ok && next.goto) router.push(next.goto);
    return next;
  }, null);
}

type FormProps = { action: FormAction; fields?: Record<string, string>; children: React.ReactNode; className?: string; keepOpen?: boolean; onDone?: (state: NonNullable<ActionState>) => void; inlineSuccess?: boolean; resetOnDone?: boolean };

/** Formular für Server Actions: zeigt Fehler am Feld, meldet Erfolg, schließt den Dialog. Eingaben bleiben bei Fehlern stehen. */
export function ActionForm({ action, fields, children, className = 'grid gap-4', keepOpen, onDone, inlineSuccess, resetOnDone }: FormProps) {
  const [state, dispatch, pending] = useServerAction(action, inlineSuccess ? 'all' : 'errors');
  const csrf = useCsrf();
  const modal = useModal();
  const form = useRef<HTMLFormElement>(null);
  const seen = useRef(0);
  useEffect(() => {
    if (!state || state.at === seen.current) return;
    seen.current = state.at;
    if (!state.ok) {
      const first = Object.keys(state.fields ?? {})[0];
      const el = first ? form.current?.elements.namedItem(first) ?? form.current?.elements.namedItem(`${first}[]`) : null;
      if (el instanceof HTMLElement) el.focus();
      return;
    }
    if (state.secret) { modal?.setLocked(true); return; }
    if (resetOnDone) form.current?.reset();
    onDone?.(state);
    if (modal && !keepOpen) modal.close();
  }, [state, modal, keepOpen, onDone, resetOnDone]);

  if (state?.ok && state.secret) return <SecretOnce {...state.secret} onClose={() => { modal?.setLocked(false); modal?.close(); }} />;
  return (
    <form
      ref={form}
      action={dispatch}
      className={className}
      noValidate
      onSubmit={(e) => {
        // Ohne automatisches Leeren, damit Eingaben bei einem Fehler stehen bleiben.
        e.preventDefault();
        if (pending) return;
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => dispatch(data));
      }}
    >
      <input type="hidden" name="csrf" value={csrf} />
      {Object.entries(fields ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <FormCtx.Provider value={{ pending, fields: (!state?.ok && state?.fields) || {} }}>
        {children}
        {state && !state.ok && state.message && <p role="alert" className="note bad"><CircleAlert aria-hidden /><span>{state.message}</span></p>}
        {state?.ok && inlineSuccess && state.message && <p role="status" className="note good"><span>{state.message}</span></p>}
      </FormCtx.Provider>
    </form>
  );
}

function SecretOnce({ label, value, hint, onClose }: { label: string; value: string; hint: string; onClose: () => void }) {
  return (
    <div className="grid gap-4">
      <p className="note warn"><TriangleAlert aria-hidden /><span>{hint}</span></p>
      <div className="grid gap-2">
        <span className="font-semibold">{label}</span>
        <code className="codeline">{value}</code>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>Ich habe ihn gesichert</button>
        <CopyButton value={value} className="btn btn-main" />
      </div>
    </div>
  );
}

export function Submit({ children, className = 'btn btn-main', name, value, disabled, label }: { children: React.ReactNode; className?: string; name?: string; value?: string; disabled?: boolean; label?: string }) {
  const { pending } = useFormState();
  return (
    <button type="submit" className={className} name={name} value={value} disabled={pending || disabled} aria-label={label} title={label}>
      {pending && <LoaderCircle className="ic spin" aria-hidden />}
      {!(pending && label) && children}
    </button>
  );
}
/** Fußzeile eines Dialogs */
export function FormEnd({ submit, danger, cancel = 'Abbrechen' }: { submit: string; danger?: boolean; cancel?: string }) {
  const modal = useModal();
  return (
    <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      {modal && <button type="button" className="btn" onClick={modal.close}>{cancel}</button>}
      <Submit className={cx('btn', danger ? 'btn-danger' : 'btn-main')}>{submit}</Submit>
    </div>
  );
}

function Shell({ id, label, hint, error, children, optional }: { id: string; label: string; hint?: React.ReactNode; error?: string; children: React.ReactNode; optional?: boolean }) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={id} className="text-[14.5px] font-semibold">{label}{optional && <span className="font-normal text-muted"> (optional)</span>}</label>
      {children}
      {error ? <p id={`${id}-e`} className="text-[13.5px] font-medium text-danger-text">{error}</p> : hint ? <p id={`${id}-h`} className="text-[13.5px] text-muted">{hint}</p> : null}
    </div>
  );
}
const describe = (id: string, error?: string, hint?: React.ReactNode) => (error ? `${id}-e` : hint ? `${id}-h` : undefined);

type Base = { label: string; name: string; hint?: React.ReactNode; optional?: boolean };
export function TextField({ label, name, hint, optional, className, ...rest }: Base & Omit<React.ComponentProps<'input'>, 'name'>) {
  const id = useId();
  const error = useFormState().fields[name];
  const [shown, setShown] = useState(false);
  const secret = rest.type === 'password';
  const input = <input {...rest} type={secret && shown ? 'text' : rest.type} id={id} name={name} className={cx('input', secret && 'pr-14', className)} aria-invalid={error ? true : undefined} aria-describedby={describe(id, error, hint)} aria-required={optional ? undefined : true} />;
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional}>
      {secret ? (
        <div className="relative">
          {input}
          <button type="button" className="absolute top-0.5 right-1 grid size-11 place-items-center rounded-full text-muted hover:text-text" aria-label={shown ? 'Eingabe verbergen' : 'Eingabe zeigen'} aria-pressed={shown} onClick={() => setShown(!shown)}>
            {shown ? <EyeOff className="ic" /> : <Eye className="ic" />}
          </button>
        </div>
      ) : input}
    </Shell>
  );
}
export function AreaField({ label, name, hint, optional, ...rest }: Base & Omit<React.ComponentProps<'textarea'>, 'name'>) {
  const id = useId();
  const error = useFormState().fields[name];
  return <Shell id={id} label={label} hint={hint} error={error} optional={optional}><textarea {...rest} id={id} name={name} className="input" aria-invalid={error ? true : undefined} aria-describedby={describe(id, error, hint)} /></Shell>;
}
export type Option = { value: string; label: string };
export function SelectField({ label, name, hint, optional, options, placeholder, ...rest }: Base & { options: Option[]; placeholder?: string } & Omit<React.ComponentProps<'select'>, 'name'>) {
  const id = useId();
  const error = useFormState().fields[name];
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional}>
      <select {...rest} id={id} name={name} className="input" aria-invalid={error ? true : undefined} aria-describedby={describe(id, error, hint)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Shell>
  );
}
/** Mehrfach- oder Einfachauswahl als Pillen */
export function Choices({ label, name, options, value, single, hint, onChange }: { label: string; name: string; options: Option[]; value?: string[]; single?: boolean; hint?: string; onChange?: (value: string) => void }) {
  const key = name.replace('[]', '');
  const error = useFormState().fields[key];
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-2 text-[14.5px] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="choice">
            <input type={single ? 'radio' : 'checkbox'} name={name} value={o.value} defaultChecked={value?.includes(o.value)} onChange={(e) => onChange?.(e.target.value)} />
            {o.label}
          </label>
        ))}
      </div>
      {error ? <p className="text-[13.5px] font-medium text-danger-text">{error}</p> : hint ? <p className="text-[13.5px] text-muted">{hint}</p> : null}
    </fieldset>
  );
}

/** Ein Knopf, eine Aktion */
export function ActionButton({ action, fields, children, className = 'btn', label }: { action: FormAction; fields?: Record<string, string>; children: React.ReactNode; className?: string; label?: string }) {
  const [, dispatch, pending] = useServerAction(action);
  const csrf = useCsrf();
  return (
    <form action={dispatch} className="contents">
      <input type="hidden" name="csrf" value={csrf} />
      {Object.entries(fields ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button type="submit" className={className} disabled={pending} aria-label={label} title={label}>
        {pending && <LoaderCircle className="ic spin" aria-hidden />}
        {!(pending && label) && children}
      </button>
    </form>
  );
}
/** Grüner Schalter, der sofort speichert (Feld "active") */
export function ActionSwitch({ action, fields, on, label }: { action: FormAction; fields: Record<string, string>; on: boolean; label: string }) {
  const [state, dispatch, pending] = useActionState(action, null);
  const csrf = useCsrf();
  const toast = useToast();
  const seen = useRef(0);
  useEffect(() => {
    if (!state || state.at === seen.current) return;
    seen.current = state.at;
    if (state.message) toast(state.message, !state.ok);
  }, [state, toast]);
  return (
    <form action={dispatch} className="grid min-h-11 place-items-center">
      <input type="hidden" name="csrf" value={csrf} />
      <input type="hidden" name="active" value={on ? 'false' : 'true'} />
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button type="submit" role="switch" aria-checked={pending ? !on : on} aria-label={label} title={label} className="switch" disabled={pending} />
    </form>
  );
}
/** Für Formulare mit eigener Ablaufsteuerung (Anmeldung, Bezahlseite) */
export const StateBridge = ({ pending, fields, children }: { pending: boolean; fields?: Record<string, string>; children: React.ReactNode }) => <FormCtx.Provider value={{ pending, fields: fields ?? {} }}>{children}</FormCtx.Provider>;
