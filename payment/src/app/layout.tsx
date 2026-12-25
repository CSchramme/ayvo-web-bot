import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { ToastProvider } from '@/components/toast';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Ayvo Payment', template: '%s | Ayvo Payment' },
  description: 'Zahlungen, Abos und Rückerstattungen für alle Ayvo-Projekte.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0d0e12' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get('ayvo_theme')?.value === 'light' ? 'light' : 'dark';
  return (
    <html lang="de" data-theme={theme}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
