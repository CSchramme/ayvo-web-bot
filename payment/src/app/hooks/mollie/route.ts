import { mollieHook } from '@/server/mollie-webhook';

export const POST = (req: Request) => mollieHook(req);
