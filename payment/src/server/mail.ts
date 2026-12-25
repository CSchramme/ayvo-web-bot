import nodemailer from 'nodemailer';
import { env } from './env';

export const mailReady = () => !!env().SMTP_HOST;
export async function sendMail(to: string, subject: string, text: string) {
  const e = env();
  if (!e.SMTP_HOST) return;
  const t = nodemailer.createTransport({ host: e.SMTP_HOST, port: e.SMTP_PORT, secure: e.SMTP_PORT === 465, requireTLS: e.SMTP_PORT !== 465 && e.NODE_ENV === 'production', auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD ?? '' } : undefined, connectionTimeout: 10_000, socketTimeout: 15_000 });
  await t.sendMail({ from: e.SMTP_FROM, to, subject, text });
}
