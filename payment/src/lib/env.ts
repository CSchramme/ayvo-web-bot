import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { provider } from '@/server';
import type { Env } from '@/server/contract';
import { ENVS } from './format';

export const VIEW_COOKIE = 'ayvo_view_env';
export const providerState = cache(() => provider.state());
/** Angesehene Umgebung: eigene Wahl (Cookie), sonst der aktive Modus. Daten werden nie gemischt. */
export const viewEnv = cache(async (): Promise<Env> => {
  const chosen = (await cookies()).get(VIEW_COOKIE)?.value as Env | undefined;
  return chosen && ENVS.includes(chosen) ? chosen : (await providerState()).mode;
});
