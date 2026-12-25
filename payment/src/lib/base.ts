import 'server-only';
import { env } from '@/server/env';
export const apiBase = () => `${env().API_URL}/api/v1`;
