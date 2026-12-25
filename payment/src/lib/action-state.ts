export type ActionState = {
  ok: boolean;
  at: number;
  message?: string;
  fields?: Record<string, string>;
  /** Ziel nach Erfolg */
  goto?: string;
  /** Geheimnis, das genau einmal angezeigt wird */
  secret?: { label: string; value: string; hint: string };
  info?: Record<string, string>;
} | null;
export type FormAction = (previous: ActionState, form: FormData) => Promise<ActionState>;
